import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { findAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { getSignInClient, SignInRejection } from "./sign-in-client";

const config = { origin: "https://auth.example.test", caFile: "/test/ca", keyFile: "/test/key" };
const { getAuthConfig, transport } = vi.hoisted(() => ({
  getAuthConfig: vi.fn((): { localSignIn: typeof config | null } => ({ localSignIn: config })),
  transport: vi.fn<typeof fetch>(),
}));

vi.mock("@/config/auth/auth.server", () => ({ getAuthConfig }));
vi.mock("@/config/http/http.server", () => ({ getHttpConfig: () => ({ maxUrlBytes: 8000 }) }));
vi.mock("./sign-in-transport", () => ({ createSignInTransport: () => transport }));

function send() {
  return getSignInClient().request({
    method: "POST",
    path: "/v1/sign-ins",
    body: {},
    schema: z.object({ ok: z.boolean() }),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  transport.mockReset();
});

describe("SignInRejection", () => {
  it("再試行時刻を省略したときも拒否理由を保持する", () => {
    const error = new SignInRejection("expired");
    expect(error).toBeInstanceOf(Error);
    expect(error.reason).toBe("expired");
    expect(error.retryAt).toBeUndefined();
  });

  it("再試行可能な時刻を保持する", () => {
    expect(new SignInRejection("wait", 123).retryAt).toBe(123);
  });
});

describe("getSignInClient", () => {
  it("専用クライアントを再利用し認証先へPOSTする", async () => {
    expect(getSignInClient()).toBe(getSignInClient());
    transport.mockResolvedValueOnce(Response.json({ ok: true }));
    await expect(send()).resolves.toEqual({ ok: true });
    expect(transport).toHaveBeenCalledWith(
      `${config.origin}/v1/sign-ins`,
      expect.objectContaining({ method: "POST", body: "{}" }),
    );
  });

  it("接続設定がなければ要求を送らずに失敗する", () => {
    getAuthConfig.mockReturnValueOnce({ localSignIn: null });
    expect(getSignInClient).toThrow("所有ログインは未構成です");
    expect(transport).not.toHaveBeenCalled();
  });

  it.each([
    [400, "invalid-input"],
    [413, "invalid-input"],
    [401, "rejected"],
    [410, "expired"],
  ])("%i を %s として返し再送しない", async (status, reason) => {
    transport.mockResolvedValueOnce(new Response(null, { status }));
    await expect(send()).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof SignInRejection && error.reason === reason && error.retryAt === undefined,
    );
    expect(transport).toHaveBeenCalledOnce();
  });

  it.each([
    { name: "秒数", value: "3", retryAt: 13000 },
    { name: "指定なし", value: null, retryAt: 11000 },
    { name: "非有限値", value: "9".repeat(400), retryAt: 11000 },
    { name: "安全な整数の上限超過", value: "9007199254741", retryAt: Number.MAX_SAFE_INTEGER },
  ])("429でRetry-Afterが$nameなら再試行時刻を$retryAtにする", async ({ value, retryAt }) => {
    vi.spyOn(Date, "now").mockReturnValue(10000);
    const headers = new Headers();
    if (value !== null) headers.set("Retry-After", value);
    transport.mockResolvedValueOnce(new Response(null, { status: 429, headers }));
    await expect(send()).rejects.toMatchObject({ reason: "wait", retryAt });
    expect(transport).toHaveBeenCalledOnce();
  });

  it("専用の拒否理由がない403は共通の権限エラーにする", async () => {
    transport.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(send()).rejects.toSatisfy(
      (error: unknown) => findAppError(error)?.kind === ErrorKind.PERMISSION_DENIED,
    );
  });
});
