import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { withErrorDetails } from "@/errors/error-meta";
import { ADMIN_BULK_ISSUE_PATH } from "@/features/admin/paths";
import { loginPath } from "@/features/auth/facade/paths";
import { idleActionState } from "@/model/action-state";
import { SESSION_ROLE, type Session } from "@/model/session";

const { bulkIssueCoupons, redirect, unstable_rethrow, verifySession } = vi.hoisted(() => ({
  bulkIssueCoupons: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  unstable_rethrow: vi.fn((error: unknown) => {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT:")) throw error;
  }),
  verifySession: vi.fn<() => Promise<Session | null>>(),
}));

vi.mock("next/navigation", () => ({ redirect, unstable_rethrow }));
vi.mock("@/adapters/server/auth/session", () => ({ verifySession }));
vi.mock("@/adapters/server/api/coupons", () => ({ bulkIssueCoupons }));

import { bulkIssueCouponsAction } from "./actions";

const result = {
  issuedAt: "2026-12-07T03:00:00Z",
  expiresAt: "2030-12-31T23:00:00Z",
  recipientCount: 1204,
  issuedCouponCount: 1204,
};

function form(overrides: Record<string, string | null> = {}) {
  const data = new FormData();
  const values = {
    discountKind: "flat",
    discountValue: "5.00",
    scopeKind: "all",
    expiresAt: "2030-12-31T23:00:00Z",
    confirmed: "bulk-issue-confirmed",
    idempotencyKey: "0195f0c2-0000-7000-9000-0000000000f1",
    ...overrides,
  };
  for (const [name, value] of Object.entries(values)) if (value !== null) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  verifySession.mockResolvedValue({
    userId: "0195f0c2-0000-7000-9000-0000000000a1",
    role: SESSION_ROLE.admin,
    expiresAt: new Date("2099-01-01T00:00:00Z"),
  });
  bulkIssueCoupons.mockResolvedValue(result);
});

describe("bulkIssueCouponsAction", () => {
  it("管理者の確認後に発行して応答の件数を返す", async () => {
    expect(await bulkIssueCouponsAction(idleActionState(), form())).toEqual({
      status: "success",
      value: result,
    });
    expect(bulkIssueCoupons).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: { kind: "all" },
        expiresAt: new Date("2030-12-31T23:00:00Z"),
      }),
      "0195f0c2-0000-7000-9000-0000000000f1",
    );
  });

  it("管理者以外なら発行しない", async () => {
    verifySession.mockResolvedValue({
      userId: "0195f0c2-0000-7000-9000-0000000000a1",
      role: SESSION_ROLE.user,
      expiresAt: new Date("2099-01-01T00:00:00Z"),
    });
    expect(await bulkIssueCouponsAction(idleActionState(), form())).toMatchObject({
      status: "error",
      kind: ErrorKind.PERMISSION_DENIED,
    });
    expect(bulkIssueCoupons).not.toHaveBeenCalled();
  });

  it("未認証ならログインへ移す", async () => {
    verifySession.mockResolvedValue(null);
    await expect(bulkIssueCouponsAction(idleActionState(), form())).rejects.toThrow(
      `NEXT_REDIRECT:${loginPath(ADMIN_BULK_ISSUE_PATH)}`,
    );
    expect(bulkIssueCoupons).not.toHaveBeenCalled();
  });

  it("発行 API が未認証を返したときもログインへ移す", async () => {
    bulkIssueCoupons.mockRejectedValue(createAppError(ErrorKind.UNAUTHENTICATED));
    await expect(bulkIssueCouponsAction(idleActionState(), form())).rejects.toThrow(
      `NEXT_REDIRECT:${loginPath(ADMIN_BULK_ISSUE_PATH)}`,
    );
  });

  it("確認信号がなければ発行しない", async () => {
    expect(
      await bulkIssueCouponsAction(idleActionState(), form({ confirmed: null })),
    ).toMatchObject({ status: "error" });
    expect(bulkIssueCoupons).not.toHaveBeenCalled();
  });

  it("409を人数上限の確定した拒否として返す", async () => {
    bulkIssueCoupons.mockRejectedValue(createAppError(ErrorKind.CONFLICT));
    expect(await bulkIssueCouponsAction(idleActionState(), form())).toMatchObject({
      status: "error",
      kind: ErrorKind.CONFLICT,
      formError: expect.stringContaining("上限"),
    });
  });

  it("404を対象喪失として返す", async () => {
    bulkIssueCoupons.mockRejectedValue(createAppError(ErrorKind.NOT_FOUND));
    expect(
      await bulkIssueCouponsAction(
        idleActionState(),
        form({ scopeKind: "category", scopeCategoryId: "0195f0c2-0000-7000-9000-0000000000c1" }),
      ),
    ).toMatchObject({
      status: "error",
      fieldErrors: { scopeCategoryId: [expect.stringContaining("見つかりません")] },
    });
  });

  it("商品の404は商品欄へ返す", async () => {
    bulkIssueCoupons.mockRejectedValue(createAppError(ErrorKind.NOT_FOUND));
    expect(
      await bulkIssueCouponsAction(
        idleActionState(),
        form({ scopeKind: "product", scopeProductId: "0195f0c2-0000-7000-9000-0000000000c2" }),
      ),
    ).toMatchObject({
      status: "error",
      fieldErrors: { scopeProductId: [expect.stringContaining("見つかりません")] },
    });
  });

  it("全商品の404は確認内の全体文言へ返す", async () => {
    bulkIssueCoupons.mockRejectedValue(createAppError(ErrorKind.NOT_FOUND));
    expect(await bulkIssueCouponsAction(idleActionState(), form())).toMatchObject({
      status: "error",
      formError: expect.stringContaining("見つかりません"),
    });
  });

  it("期限を名指しした422は期限欄へ返す", async () => {
    bulkIssueCoupons.mockRejectedValue(
      createAppError(ErrorKind.VALIDATION, {
        cause: withErrorDetails(new Error("拒否"), ["expiresAt"]),
      }),
    );
    expect(await bulkIssueCouponsAction(idleActionState(), form())).toMatchObject({
      status: "error",
      fieldErrors: { expiresAt: [expect.stringContaining("有効期限")] },
    });
  });

  it("欄を名指ししない422は確認内の全体文言へ返す", async () => {
    bulkIssueCoupons.mockRejectedValue(createAppError(ErrorKind.VALIDATION));
    expect(await bulkIssueCouponsAction(idleActionState(), form())).toMatchObject({
      status: "error",
      formError: expect.stringContaining("入力内容"),
    });
  });

  it("想定外の発行エラーを共通の送信エラーとして返す", async () => {
    bulkIssueCoupons.mockRejectedValue(createAppError(ErrorKind.UNAVAILABLE));
    expect(await bulkIssueCouponsAction(idleActionState(), form())).toMatchObject({
      status: "error",
      kind: ErrorKind.UNAVAILABLE,
    });
  });
});
