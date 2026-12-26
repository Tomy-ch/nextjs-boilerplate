// @vitest-environment jsdom

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { ErrorKind } from "@/errors/error-kind";
import { failedActionState, idleActionState } from "@/model/action-state";
import { IDEMPOTENCY_KEY_FIELD } from "@/model/idempotency-key";
import { toSafeReturnUrl } from "@/model/return-url";

const { fetchAddresses, registerAction } = vi.hoisted(() => ({
  fetchAddresses: vi.fn(),
  registerAction: Object.assign(vi.fn(), {
    bind() {
      return this;
    },
    $$FORM_ACTION: () => ({
      action: "",
      data: null,
      encType: "multipart/form-data",
      method: "POST",
      name: "action",
    }),
  }),
}));

vi.mock("@/adapters/client/api/addresses", () => ({ fetchAddresses }));
vi.mock("../actions", () => ({ registerAction }));

import { ADDRESS_LOOKUP, PREFECTURES, PROFILE } from "../account.fixture";
import { REGISTRATION_ATTEMPT_FIELD, RETURN_URL_FIELD } from "./form-names";
import { OnboardingView } from "./view";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LOCKED_MESSAGE =
  "前回の登録の結果が分かるまで、内容は変えられません。同じ内容でもう一度登録してください。";

function renderView() {
  return render(
    <OnboardingView
      attempt="test-attempt"
      prefectures={PREFECTURES}
      returnUrl={toSafeReturnUrl("/mypage")}
    />,
  );
}

type User = ReturnType<typeof userEvent.setup>;

/** 基本情報の段を埋める。 */
async function fillBasics(user: User): Promise<void> {
  await user.type(screen.getByLabelText("名字"), PROFILE.lastName);
  await user.type(screen.getByLabelText("名前"), PROFILE.firstName);
  await user.type(screen.getByLabelText("メールアドレス"), PROFILE.email);
  await user.type(screen.getByLabelText("電話番号"), PROFILE.phone);
}

/**
 * 住所の段を埋める。
 *
 * @remarks
 * 郵便番号から focus が外れた時点で補完が走り、都道府県と市区町村には値が入ります。**利用者が
 * 実際に打つのと同じ順で触るため、補完が埋めた欄はいったん空にしてから入れ直します。** 追記に
 * すると、補完の結果と入力が二重になります。
 */
async function fillAddress(user: User): Promise<void> {
  await user.type(screen.getByLabelText("郵便番号"), PROFILE.postalCode);
  await user.selectOptions(screen.getByLabelText("都道府県"), PROFILE.prefecture);

  const city = screen.getByLabelText("市区町村");

  await user.clear(city);
  await user.type(city, PROFILE.city);
  await user.type(screen.getByLabelText("丁目・番地"), PROFILE.street);
}

/** 段を進める。押せるようになるまで待ってから押す。 */
async function goNext(user: User, name: string): Promise<void> {
  const next = await screen.findByRole("button", { name });

  await waitFor(() => expect(next).toBeEnabled());
  await user.click(next);
}

/** 確認の段まで進める。 */
async function goToConfirm(user: User): Promise<void> {
  await fillBasics(user);
  await goNext(user, "次へ");
  await fillAddress(user);
  await goNext(user, "確認へ進む");
}

beforeEach(() => {
  fetchAddresses.mockReset().mockResolvedValue(ADDRESS_LOOKUP);
  registerAction.mockReset().mockResolvedValue(idleActionState());
});

/** いま画面にある欄に載っている鍵。 */
function keyIn(container: HTMLElement): string | undefined {
  return container.querySelector<HTMLInputElement>(`input[name="${IDEMPOTENCY_KEY_FIELD}"]`)?.value;
}

/** サーバーが描いた HTML から始める。アプリの React に揃え、hydration のあいだ鍵の欄を書かせない。 */
function hydrateServed() {
  const tree = (
    <OnboardingView
      attempt="test-attempt"
      prefectures={PREFECTURES}
      returnUrl={toSafeReturnUrl("/mypage")}
    />
  );
  const container = document.createElement("div");
  const markup = renderToString(tree);
  container.append(...new DOMParser().parseFromString(markup, "text/html").body.childNodes);
  document.body.append(container);
  const field = container.querySelector<HTMLInputElement>(`input[name="${IDEMPOTENCY_KEY_FIELD}"]`);

  if (field === null) {
    throw new Error("鍵の欄がありません。");
  }

  const served = field.value;
  Object.defineProperty(field, "defaultValue", { configurable: true, set: () => undefined });
  render(tree, { container, hydrate: true });
  Reflect.deleteProperty(field, "defaultValue");

  return { container, served };
}

describe("OnboardingView", () => {
  it("サーバーが描いた HTML では、form の送信先をページごとの POST にしない", () => {
    const markup = renderToString(
      <OnboardingView
        attempt="test-attempt"
        prefectures={PREFECTURES}
        returnUrl={toSafeReturnUrl("/mypage")}
      />,
    );

    expect(markup).toContain("<form");
    expect(markup).not.toContain('method="POST"');
  });

  it("サーバーが描いた画面では、入力しても HTML に載った鍵を保つ", async () => {
    const { container, served } = hydrateServed();

    await userEvent.setup().type(screen.getByLabelText("名字"), PROFILE.lastName);

    expect(served).toMatch(UUID);
    expect(keyIn(container)).toBe(served);
  });

  it("開いた直後は最初の段だけを見せる", () => {
    renderView();

    expect(screen.getByLabelText("名字")).toBeVisible();
    expect(screen.queryByLabelText("郵便番号")).not.toBeInTheDocument();
  });

  it("段を埋めると次へ進める", async () => {
    const user = userEvent.setup();

    renderView();
    await fillBasics(user);
    await goNext(user, "次へ");

    expect(await screen.findByLabelText("郵便番号")).toBeVisible();
  });

  it("最後の段では、進む操作が送信の操作に替わる", async () => {
    const user = userEvent.setup();

    renderView();
    await goToConfirm(user);

    expect(await screen.findByRole("button", { name: "登録する" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "確認へ進む" })).not.toBeInTheDocument();
  });

  it("見えていない段の入力も含めて 1 度で送る", async () => {
    const user = userEvent.setup();

    renderView();
    await goToConfirm(user);
    await user.click(await screen.findByRole("button", { name: "登録する" }));

    await waitFor(() => expect(registerAction).toHaveBeenCalledOnce());

    const formData = registerAction.mock.calls[0]?.[1];

    expect(formData.get("lastName")).toBe(PROFILE.lastName);
    expect(formData.get("city")).toBe(PROFILE.city);
  });

  it("登録の試行と冪等キーと戻り先を送信に載せる", async () => {
    const user = userEvent.setup();

    renderView();
    await goToConfirm(user);
    await user.click(await screen.findByRole("button", { name: "登録する" }));

    await waitFor(() => expect(registerAction).toHaveBeenCalledOnce());

    const formData = registerAction.mock.calls[0]?.[1];

    expect(formData.get(IDEMPOTENCY_KEY_FIELD)).toMatch(UUID);
    expect(formData.get(RETURN_URL_FIELD)).toBe("/mypage");
    expect(formData.get(REGISTRATION_ATTEMPT_FIELD)).toBe("test-attempt");
  });

  it("画面を取り直しても、送信に載る鍵を変えない", () => {
    const { container, rerender } = renderView();
    const first = container.querySelector<HTMLInputElement>(
      `[name="${IDEMPOTENCY_KEY_FIELD}"]`,
    )?.value;

    rerender(<OnboardingView prefectures={PREFECTURES} returnUrl={toSafeReturnUrl("/mypage")} />);

    expect(first).toMatch(UUID);
    expect(container.querySelector(`[name="${IDEMPOTENCY_KEY_FIELD}"]`)).toHaveValue(first);
  });

  it("競合後に入力の修正を選んだら、別の鍵で送る", async () => {
    const user = userEvent.setup();

    registerAction.mockResolvedValueOnce(
      failedActionState({
        formError: "すでに登録が済んでいます。",
        kind: ErrorKind.CONFLICT,
      }),
    );
    renderView();
    await goToConfirm(user);
    await user.click(await screen.findByRole("button", { name: "登録する" }));
    await screen.findByText("すでに登録が済んでいます。");
    await user.click(screen.getByRole("button", { name: "入力を修正してやり直す" }));
    await user.click(screen.getByRole("button", { name: "登録する" }));

    await waitFor(() => expect(registerAction).toHaveBeenCalledTimes(2));

    const first = registerAction.mock.calls[0]?.[1];
    const second = registerAction.mock.calls[1]?.[1];

    expect(second.get(IDEMPOTENCY_KEY_FIELD)).toMatch(UUID);
    expect(second.get(IDEMPOTENCY_KEY_FIELD)).not.toBe(first.get(IDEMPOTENCY_KEY_FIELD));
  });

  it("結果が定まらない失敗のあとは、段を動けなくして同じ鍵で送り直させる", async () => {
    const user = userEvent.setup();

    registerAction.mockResolvedValueOnce(
      failedActionState({
        formError: "しばらくしてからお試しください。",
        kind: ErrorKind.UNAVAILABLE,
      }),
    );
    renderView();
    await goToConfirm(user);
    await user.click(await screen.findByRole("button", { name: "登録する" }));

    expect(
      await screen.findByText(
        "前回の登録の結果が分かるまで、内容は変えられません。同じ内容でもう一度登録してください。",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "戻る" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "基本情報" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "登録する" }));

    await waitFor(() => expect(registerAction).toHaveBeenCalledTimes(2));

    const first = registerAction.mock.calls[0]?.[1];
    const second = registerAction.mock.calls[1]?.[1];

    expect(first.get(IDEMPOTENCY_KEY_FIELD)).toMatch(UUID);
    expect(second.get(IDEMPOTENCY_KEY_FIELD)).toBe(first.get(IDEMPOTENCY_KEY_FIELD));
  });

  it("項目の誤りで拒まれたあとは、段を戻って直せる", async () => {
    const user = userEvent.setup();

    registerAction.mockResolvedValueOnce(
      failedActionState({
        formError: "入力内容を確認してください。",
        fieldErrors: { postalCode: ["郵便番号は受け付けられませんでした。入力し直してください。"] },
        kind: ErrorKind.VALIDATION,
      }),
    );
    renderView();
    await goToConfirm(user);
    await user.click(await screen.findByRole("button", { name: "登録する" }));
    await screen.findByText("入力内容を確認してください。");
    await user.click(screen.getByRole("button", { name: "戻る" }));

    const postalCode = screen.getByLabelText("郵便番号");

    expect(postalCode).toBeVisible();

    await user.clear(postalCode);
    await user.type(postalCode, "220-0012");

    expect(postalCode).toHaveValue("220-0012");
  });

  it("結果が定まらなかった登録の送り直しが拒まれたら、段を動けるように戻し、案内を下げる", async () => {
    const user = userEvent.setup();

    registerAction
      .mockResolvedValueOnce(
        failedActionState({
          formError: "しばらくしてからお試しください。",
          kind: ErrorKind.UNAVAILABLE,
        }),
      )
      .mockResolvedValueOnce(
        failedActionState({
          formError: "入力内容を確認してください。",
          kind: ErrorKind.VALIDATION,
        }),
      );
    renderView();
    await goToConfirm(user);
    await user.click(await screen.findByRole("button", { name: "登録する" }));
    await screen.findByText(LOCKED_MESSAGE);
    await user.click(screen.getByRole("button", { name: "登録する" }));
    await screen.findByText("入力内容を確認してください。");

    expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "戻る" })).toBeEnabled();
  });

  it("続けて登録を送っても、1 回目だけを送る", async () => {
    const user = userEvent.setup();
    const { container } = renderView();
    await goToConfirm(user);

    await act(async () => {
      container.querySelector("form")?.requestSubmit();
      container.querySelector("form")?.requestSubmit();
    });

    expect(registerAction).toHaveBeenCalledOnce();
  });

  it("住所の補完を待っているうちに登録を送ったら、遅れて返った補完で送った住所を書き換えない", async () => {
    const user = userEvent.setup();
    let release: ((lookup: typeof ADDRESS_LOOKUP) => void) | undefined;
    let settle: (() => void) | undefined;

    registerAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          settle = () => resolve(idleActionState());
        }),
    );
    renderView();
    await goToConfirm(user);
    await user.click(screen.getByRole("button", { name: "戻る" }));
    fetchAddresses.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    const postalCode = screen.getByLabelText("郵便番号");

    await user.clear(postalCode);
    await user.type(postalCode, "105-0014");
    await goNext(user, "確認へ進む");
    await user.click(await screen.findByRole("button", { name: "登録する" }));

    try {
      await act(async () => {
        release?.({
          candidates: [{ prefecture: PROFILE.prefecture, city: "港区", town: "芝" }],
          isFallback: false,
        });
      });

      expect(screen.getByLabelText("市区町村")).toHaveValue(PROFILE.city);
    } finally {
      await act(async () => {
        settle?.();
      });
    }
  });

  it("拒まれたあとも、打った内容を欄に残す", async () => {
    const user = userEvent.setup();

    registerAction.mockResolvedValueOnce(
      failedActionState({ formError: "入力内容を確認してください。", kind: ErrorKind.VALIDATION }),
    );
    renderView();
    await goToConfirm(user);
    await user.click(await screen.findByRole("button", { name: "登録する" }));
    await screen.findByText("入力内容を確認してください。");

    expect(screen.getByLabelText("名字")).toHaveValue(PROFILE.lastName);
    expect(screen.getByLabelText("市区町村")).toHaveValue(PROFILE.city);
  });

  it("埋まっていない段からは進めない", () => {
    renderView();

    expect(screen.getByRole("button", { name: "次へ" })).toBeDisabled();
  });

  it("必須が 1 つ欠けているだけでも進めない", async () => {
    const user = userEvent.setup();

    renderView();
    await user.type(screen.getByLabelText("名字"), PROFILE.lastName);
    await user.type(screen.getByLabelText("名前"), PROFILE.firstName);
    await user.type(screen.getByLabelText("メールアドレス"), PROFILE.email);

    expect(screen.getByRole("button", { name: "次へ" })).toBeDisabled();
  });

  it("登録できなかった理由をフォームの先頭に出す", async () => {
    const user = userEvent.setup();

    registerAction.mockResolvedValue(
      failedActionState({ formError: "すでに登録が済んでいます。" }),
    );
    renderView();
    await goToConfirm(user);
    await user.click(await screen.findByRole("button", { name: "登録する" }));

    expect(await screen.findByText("すでに登録が済んでいます。")).toBeVisible();
  });

  it("項目ごとの誤りだけの失敗では、フォームの先頭にバナーを出さない", async () => {
    const user = userEvent.setup();

    registerAction.mockResolvedValue(
      failedActionState({ fieldErrors: { email: ["メールアドレスの形式が正しくありません。"] } }),
    );
    renderView();
    await goToConfirm(user);
    await user.click(await screen.findByRole("button", { name: "登録する" }));

    await waitFor(() => expect(registerAction).toHaveBeenCalledOnce());

    expect(screen.queryByText("登録できませんでした")).not.toBeInTheDocument();
  });

  it("a11y 自動検査に違反しない", async () => {
    const { container } = renderView();

    expect((await axe(container)).violations).toEqual([]);
  });
});
