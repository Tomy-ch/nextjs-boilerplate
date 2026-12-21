import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";

const { findRegistration, redirect } = vi.hoisted(() => ({
  findRegistration: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("@/adapters/server/api/users", () => ({ findRegistration }));
vi.mock("next/navigation", () => ({ redirect }));

import { requireRegisteredUser, requireUnregisteredUser } from "./registration-gate";

beforeEach(() => {
  findRegistration.mockReset();
  redirect.mockClear();
});

describe("requireRegisteredUser", () => {
  // ----- 正常系 -----
  it("登録済みならそのまま画面を描かせる", async () => {
    findRegistration.mockResolvedValue("registered");

    await expect(requireRegisteredUser("/mypage")).resolves.toBeUndefined();
    expect(redirect).not.toHaveBeenCalled();
  });

  // ----- 異常系 -----
  it("照会中に認証が切れたら戻り先を保ってログインへ送る", async () => {
    findRegistration.mockRejectedValue(createAppError(ErrorKind.UNAUTHENTICATED));

    await expect(requireRegisteredUser("/mypage")).rejects.toThrow(
      "NEXT_REDIRECT:/login?returnUrl=%2Fmypage",
    );
  });

  it("照会先が利用できないときは画面を移さず元の例外を返す", async () => {
    const error = createAppError(ErrorKind.UNAVAILABLE);
    findRegistration.mockRejectedValue(error);

    await expect(requireRegisteredUser("/mypage")).rejects.toBe(error);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("未認証なら、戻り先を持たせてログインへ送る", async () => {
    findRegistration.mockResolvedValue("unauthenticated");

    await expect(requireRegisteredUser("/mypage")).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("/login?returnUrl=%2Fmypage");
  });

  it("未登録なら、戻り先を持たせて登録へ送る", async () => {
    findRegistration.mockResolvedValue("unregistered");

    await expect(requireRegisteredUser("/checkout")).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("/onboarding?returnUrl=%2Fcheckout");
  });

  it("登録済みでもロール未確定なら登録画面のログイン継続へ送る", async () => {
    findRegistration.mockResolvedValue("ready");

    await expect(requireRegisteredUser("/checkout")).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("/onboarding?returnUrl=%2Fcheckout");
  });

  it("外部の URL を戻り先に渡されても、送り先の中では自サイトへ倒す", async () => {
    findRegistration.mockResolvedValue("unregistered");

    await expect(requireRegisteredUser("https://evil.test")).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("/onboarding?returnUrl=%2F");
  });
});

describe("requireUnregisteredUser", () => {
  // ----- 正常系 -----
  it("未登録ならそのまま登録画面を描かせる", async () => {
    findRegistration.mockResolvedValue("unregistered");

    await expect(requireUnregisteredUser("/mypage")).resolves.toBe("unregistered");
    expect(redirect).not.toHaveBeenCalled();
  });

  // ----- 異常系 -----
  it("ロール未確定なら登録画面でログイン継続を表示できるようにする", async () => {
    findRegistration.mockResolvedValue("ready");

    await expect(requireUnregisteredUser("/checkout")).resolves.toBe("ready");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("登録済みなら戻り先へ送り返す", async () => {
    findRegistration.mockResolvedValue("registered");

    await expect(requireUnregisteredUser("/checkout")).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("/checkout");
  });

  it("照会中に認証が切れたら戻り先を保ってログインへ送る", async () => {
    findRegistration.mockRejectedValue(createAppError(ErrorKind.UNAUTHENTICATED));

    await expect(requireUnregisteredUser("/mypage")).rejects.toThrow(
      "NEXT_REDIRECT:/login?returnUrl=%2Fmypage",
    );
  });

  it("照会先が利用できないときは画面を移さず元の例外を返す", async () => {
    const error = createAppError(ErrorKind.UNAVAILABLE);
    findRegistration.mockRejectedValue(error);

    await expect(requireUnregisteredUser("/mypage")).rejects.toBe(error);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("未認証なら、登録画面ごと戻り先を持たせてログインへ送る", async () => {
    findRegistration.mockResolvedValue("unauthenticated");

    await expect(requireUnregisteredUser("/checkout")).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("/login?returnUrl=%2Fcheckout");
  });
});
