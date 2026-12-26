import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAppError } from "@/errors/app-error";
import { getDefaultErrorMeta } from "@/errors/error-catalog";
import { ErrorKind } from "@/errors/error-kind";
import { withErrorDetails } from "@/errors/error-meta";
import { failedActionState, idleActionState } from "@/model/action-state";

const {
  createPurchase,
  getMyCart,
  redirect,
  removeMyCartItem,
  revalidatePath,
  setMyCartItem,
  warn,
} = vi.hoisted(() => ({
  createPurchase: vi.fn(),
  getMyCart: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  removeMyCartItem: vi.fn(),
  revalidatePath: vi.fn(),
  setMyCartItem: vi.fn(),
  warn: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({
  RedirectType: { push: "push", replace: "replace" },
  redirect,
}));
vi.mock("@/adapters/server/api/cart", () => ({ getMyCart, removeMyCartItem, setMyCartItem }));
vi.mock("@/adapters/server/api/purchases", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/adapters/server/api/purchases")>()),
  createPurchase,
}));
vi.mock("@/logging/logging.server", () => ({
  getLogger: () => ({ warn }),
  reportQuietly: (task: () => void) => task(),
}));

import { PURCHASE_COUPON_FIELD } from "@/adapters/server/api/purchases";
import { IDEMPOTENCY_KEY_FIELD } from "@/model/idempotency-key";
import { placeOrderAction } from "./actions";
import {
  BLOCKED_CART,
  CART_COUPONS,
  EMPTY_CART,
  ORDERABLE_CART,
  PARTIALLY_ORDERABLE_CART,
} from "./checkout.fixture";
import { ACCEPT_PRICE_CHANGE_FIELD, COUPON_ID_FIELD } from "./form-fields";
import type { PlaceOrderFormState } from "./form-state";

const KEY = "0195f0c2-0000-7000-a000-000000000001";
const PURCHASE_ID = "0195f0c2-0000-7000-9000-000000000001";
const IDLE: PlaceOrderFormState = idleActionState();
const COUPON_ID = CART_COUPONS[0]?.id ?? "";

function formDataOf(overrides: Readonly<Record<string, string>> = {}): FormData {
  const formData = new FormData();

  formData.set(IDEMPOTENCY_KEY_FIELD, KEY);

  for (const [key, value] of Object.entries(overrides)) {
    formData.set(key, value);
  }

  return formData;
}

/** 接続先が項目を名指しして拒んだ失敗。 */
function rejectedFields(kind: ErrorKind, details: readonly string[]): Error {
  return createAppError(kind, {
    cause: withErrorDetails(new Error("接続先が拒みました"), details),
  });
}

/** 送信の結果。redirect は例外で表れるため、その行き先も取り出す。 */
async function run(formData: FormData): Promise<{ state?: PlaceOrderFormState; to?: string }> {
  try {
    return { state: await placeOrderAction(IDLE, formData) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";

    if (message.startsWith("NEXT_REDIRECT:")) {
      return { to: message.replace("NEXT_REDIRECT:", "") };
    }

    throw error;
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  getMyCart.mockResolvedValue(ORDERABLE_CART);
  createPurchase.mockResolvedValue(PURCHASE_ID);
});

describe("placeOrderAction", () => {
  // ----- 正常系 -----
  it("送る明細を、送信の時点のカートから組み直す", async () => {
    await run(formDataOf());

    expect(getMyCart).toHaveBeenCalled();
    expect(createPurchase).toHaveBeenCalledWith(
      [
        {
          productId: ORDERABLE_CART.lines[0]?.productId,
          quantity: ORDERABLE_CART.lines[0]?.quantity,
        },
        {
          productId: ORDERABLE_CART.lines[1]?.productId,
          quantity: ORDERABLE_CART.lines[1]?.quantity,
        },
      ],
      KEY,
      null,
    );
  });

  it("成立したら完了画面へ送る", async () => {
    expect((await run(formDataOf())).to).toBe(`/checkout/complete?purchase=${PURCHASE_ID}`);
  });

  it("送るのは積み増しではなく置き換えにする", async () => {
    await run(formDataOf());

    expect(redirect).toHaveBeenLastCalledWith(expect.any(String), "replace");
  });

  it("買った明細だけをカートから取り除く", async () => {
    await run(formDataOf());

    expect(removeMyCartItem.mock.calls.map(([productId]) => productId)).toEqual([
      ORDERABLE_CART.lines[0]?.productId,
      ORDERABLE_CART.lines[1]?.productId,
    ]);
  });

  it("外枠のカートも取り直させる", async () => {
    await run(formDataOf());

    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("承知の合図があれば、値の変わった明細を置き直してから購入する", async () => {
    getMyCart.mockResolvedValueOnce(PARTIALLY_ORDERABLE_CART);
    getMyCart.mockResolvedValueOnce(ORDERABLE_CART);

    await run(formDataOf({ [ACCEPT_PRICE_CHANGE_FIELD]: "1" }));

    expect(setMyCartItem).toHaveBeenCalledWith("0195f0c2-0000-7000-8000-000000000005", 1);
    expect(createPurchase).toHaveBeenCalledWith(
      ORDERABLE_CART.lines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
      KEY,
      null,
    );
  });

  it("クーポンが載っていなければ、使わない購入として送る", async () => {
    await run(formDataOf());

    expect(createPurchase).toHaveBeenCalledWith(expect.anything(), KEY, null);
  });

  it("選んだクーポンが載っていれば、そのクーポンを購入へ渡す", async () => {
    await run(formDataOf({ [COUPON_ID_FIELD]: COUPON_ID }));

    expect(createPurchase).toHaveBeenCalledWith(expect.anything(), KEY, COUPON_ID);
  });

  it("値の変わった明細を承知して置き直しても、選んだクーポンを購入へ渡す", async () => {
    getMyCart.mockResolvedValueOnce(PARTIALLY_ORDERABLE_CART);
    getMyCart.mockResolvedValueOnce(ORDERABLE_CART);

    await run(formDataOf({ [ACCEPT_PRICE_CHANGE_FIELD]: "1", [COUPON_ID_FIELD]: COUPON_ID }));

    expect(createPurchase).toHaveBeenCalledWith(expect.anything(), KEY, COUPON_ID);
  });

  // ----- 異常系 -----
  it("鍵が無い送信は受け付けない", async () => {
    const formData = new FormData();

    const { state } = await run(formData);

    expect(state).toMatchObject({
      formError: expect.stringContaining("開き直して"),
      status: "error",
    });
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it("クーポンが識別子として読めない送信は受け付けず、カートも読まない", async () => {
    const { state } = await run(formDataOf({ [COUPON_ID_FIELD]: "not-a-uuid" }));

    expect(state).toMatchObject({
      formError: expect.stringContaining("開き直して"),
      status: "error",
    });
    expect(getMyCart).not.toHaveBeenCalled();
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it("クーポンの項目が空の文字列なら、載っていない扱いにせず受け付けない", async () => {
    const { state } = await run(formDataOf({ [COUPON_ID_FIELD]: "" }));

    expect(state).toMatchObject({
      formError: expect.stringContaining("開き直して"),
      status: "error",
    });
    expect(getMyCart).not.toHaveBeenCalled();
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it("承知の合図が無いまま、値の変わった明細を送らない", async () => {
    getMyCart.mockResolvedValue(PARTIALLY_ORDERABLE_CART);

    const { state } = await run(formDataOf());

    expect(state).toMatchObject({ status: "error", formError: expect.stringContaining("金額") });
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it("置き直しに失敗したら、購入へ進まず、分類を付けずに理由だけを返す", async () => {
    getMyCart.mockResolvedValue(PARTIALLY_ORDERABLE_CART);
    setMyCartItem.mockRejectedValue(createAppError(ErrorKind.CONFLICT));

    const { state } = await run(formDataOf({ [ACCEPT_PRICE_CHANGE_FIELD]: "1" }));

    expect(state).toStrictEqual(
      failedActionState({ formError: getDefaultErrorMeta(ErrorKind.CONFLICT).message }),
    );
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it("買える明細が 1 つも無ければ送らない", async () => {
    getMyCart.mockResolvedValue(BLOCKED_CART);

    const { state } = await run(formDataOf());

    expect(state).toMatchObject({
      formError: expect.stringContaining("購入できる商品がありません"),
      status: "error",
    });
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it("空のカートでも送らない", async () => {
    getMyCart.mockResolvedValue(EMPTY_CART);

    expect((await run(formDataOf())).state).toMatchObject({
      formError: expect.stringContaining("購入できる商品がありません"),
      status: "error",
    });
  });

  it("在庫や価格が確定の瞬間に変わったときは、確かめ直させる", async () => {
    createPurchase.mockRejectedValue(createAppError(ErrorKind.CONFLICT));

    const { state } = await run(formDataOf());

    expect(state).toMatchObject({
      status: "error",
      formError: expect.stringContaining("在庫か価格"),
      kind: ErrorKind.CONFLICT,
    });
  });

  it("在庫や価格の衝突は、クーポンを名指ししていてもクーポンの拒否として扱わない", async () => {
    createPurchase.mockRejectedValue(rejectedFields(ErrorKind.CONFLICT, [PURCHASE_COUPON_FIELD]));

    const { state } = await run(formDataOf({ [COUPON_ID_FIELD]: COUPON_ID }));

    expect(state).toMatchObject({
      status: "error",
      formError: expect.stringContaining("在庫か価格"),
    });
    expect(state).not.toHaveProperty("fieldErrors.couponId");
  });

  it("クーポンを名指しして拒まれたら、候補を取り直させる", async () => {
    createPurchase.mockRejectedValue(rejectedFields(ErrorKind.VALIDATION, [PURCHASE_COUPON_FIELD]));

    await run(formDataOf({ [COUPON_ID_FIELD]: COUPON_ID }));

    expect(revalidatePath).toHaveBeenCalledWith("/checkout");
  });

  it("クーポンを名指しして拒まれたら、クーポンの欄とフォームの両方へ理由を返す", async () => {
    createPurchase.mockRejectedValue(rejectedFields(ErrorKind.VALIDATION, [PURCHASE_COUPON_FIELD]));

    const { state } = await run(formDataOf({ [COUPON_ID_FIELD]: COUPON_ID }));

    expect(state).toMatchObject({
      status: "error",
      formError: expect.stringContaining("クーポン"),
      fieldErrors: { couponId: ["このクーポンは使えなくなりました。選び直してください。"] },
      kind: ErrorKind.VALIDATION,
    });
  });

  it("クーポンを名指しして拒まれたら、完了へ送らずカートも触らない", async () => {
    createPurchase.mockRejectedValue(rejectedFields(ErrorKind.VALIDATION, [PURCHASE_COUPON_FIELD]));

    await run(formDataOf({ [COUPON_ID_FIELD]: COUPON_ID }));

    expect(redirect).not.toHaveBeenCalled();
    expect(removeMyCartItem).not.toHaveBeenCalled();
  });

  it("名指しの無い入力の拒否は、分類ごとの文言で返し候補を取り直させない", async () => {
    createPurchase.mockRejectedValue(createAppError(ErrorKind.VALIDATION));

    const { state } = await run(formDataOf({ [COUPON_ID_FIELD]: COUPON_ID }));

    expect(state).toMatchObject({
      formError: getDefaultErrorMeta(ErrorKind.VALIDATION).message,
      status: "error",
    });
    expect(state).not.toHaveProperty("fieldErrors.couponId");
    expect(revalidatePath).not.toHaveBeenCalledWith("/checkout");
  });

  it("クーポン以外の項目を名指しした拒否は、分類ごとの文言で返し候補を取り直させない", async () => {
    createPurchase.mockRejectedValue(rejectedFields(ErrorKind.VALIDATION, ["other"]));

    const { state } = await run(formDataOf({ [COUPON_ID_FIELD]: COUPON_ID }));

    expect(state).toMatchObject({
      formError: getDefaultErrorMeta(ErrorKind.VALIDATION).message,
      status: "error",
    });
    expect(state).not.toHaveProperty("fieldErrors.couponId");
    expect(revalidatePath).not.toHaveBeenCalledWith("/checkout");
  });

  it("それ以外の失敗は分類ごとの文言で返す", async () => {
    createPurchase.mockRejectedValue(createAppError(ErrorKind.UNAVAILABLE));

    expect((await run(formDataOf())).state).toMatchObject({
      formError: getDefaultErrorMeta(ErrorKind.UNAVAILABLE).message,
      status: "error",
    });
  });

  it("確定で認証が切れていたら、確認画面へ戻る入り直しへ送る", async () => {
    createPurchase.mockRejectedValue(createAppError(ErrorKind.UNAUTHENTICATED));

    expect(await run(formDataOf())).toEqual({ to: "/login?returnUrl=%2Fcheckout" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("カートを読む時点で認証が切れていたら、確認画面へ戻る入り直しへ送る", async () => {
    getMyCart.mockRejectedValue(createAppError(ErrorKind.UNAUTHENTICATED));

    expect(await run(formDataOf())).toEqual({ to: "/login?returnUrl=%2Fcheckout" });
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it("置き直しで認証が切れていたら、確認画面へ戻る入り直しへ送る", async () => {
    getMyCart.mockResolvedValue(PARTIALLY_ORDERABLE_CART);
    setMyCartItem.mockRejectedValueOnce(createAppError(ErrorKind.UNAUTHENTICATED));

    expect(await run(formDataOf({ [ACCEPT_PRICE_CHANGE_FIELD]: "1" }))).toEqual({
      to: "/login?returnUrl=%2Fcheckout",
    });
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it("カートを読めなければ、購入を送らず、分類を付けずに理由だけを返す", async () => {
    getMyCart.mockRejectedValue(
      createAppError(ErrorKind.UNAVAILABLE, { cause: new Error("応答がありません") }),
    );

    expect((await run(formDataOf())).state).toStrictEqual(
      failedActionState({ formError: getDefaultErrorMeta(ErrorKind.UNAVAILABLE).message }),
    );
    expect(createPurchase).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), {
      cause: "Error: 応答がありません",
    });
  });

  it("分類の無いエラーでカートを読めなければ、内部エラーの文言を分類を付けずに返す", async () => {
    getMyCart.mockRejectedValue(new Error("分類なし"));

    expect((await run(formDataOf())).state).toStrictEqual(
      failedActionState({ formError: getDefaultErrorMeta(ErrorKind.INTERNAL).message }),
    );
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), { cause: "Error: 分類なし" });
  });

  it("置き直しが終わるまで、カートを読み直さない", async () => {
    const accepted = Promise.withResolvers<void>();
    getMyCart.mockResolvedValueOnce(PARTIALLY_ORDERABLE_CART);
    setMyCartItem.mockReturnValue(accepted.promise);

    const running = run(formDataOf({ [ACCEPT_PRICE_CHANGE_FIELD]: "1" }));
    await vi.waitFor(() => expect(setMyCartItem).toHaveBeenCalled());
    await new Promise((resolve) => setImmediate(resolve));

    expect(getMyCart).toHaveBeenCalledTimes(1);

    accepted.resolve();
    await running;

    expect(getMyCart).toHaveBeenCalledTimes(2);
  });

  it("置き直したあとにカートを読み直せなければ、購入を送らず、分類を付けずに理由だけを返す", async () => {
    getMyCart.mockResolvedValueOnce(PARTIALLY_ORDERABLE_CART);
    getMyCart.mockRejectedValueOnce(createAppError(ErrorKind.UNAVAILABLE));
    setMyCartItem.mockResolvedValue(undefined);

    expect((await run(formDataOf({ [ACCEPT_PRICE_CHANGE_FIELD]: "1" }))).state).toStrictEqual(
      failedActionState({ formError: getDefaultErrorMeta(ErrorKind.UNAVAILABLE).message }),
    );
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it("後始末が通らなくても完了へ送る", async () => {
    removeMyCartItem.mockRejectedValue(createAppError(ErrorKind.UNAVAILABLE));

    expect((await run(formDataOf())).to).toBe(`/checkout/complete?purchase=${PURCHASE_ID}`);
    expect(warn).toHaveBeenCalled();
  });
});
