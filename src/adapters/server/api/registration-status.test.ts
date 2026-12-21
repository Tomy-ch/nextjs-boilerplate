import { describe, expect, it, vi } from "vitest";
import { PARSED_ENVIRONMENT } from "@/config/environment.fixture";
import { findAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { serveJson } from "../../../../vitest.setup.msw";
import { getRegistrationClient } from "../http/user-scoped-client";
import { fetchInitialRegistrationStatus, readRegistrationStatus } from "./registration-status";

vi.mock("@/config/environment", () => ({ getEnvironment: () => PARSED_ENVIRONMENT }));

const URL = `${PARSED_ENVIRONMENT.APP_API_BASE_URL}/v1/users/me/registration-status`;

describe("fetchInitialRegistrationStatus", () => {
  it("呼び出しごとの Bearer で本人の登録状態を照会する", async () => {
    const requests = serveJson(URL, { status: "eligible" });

    await expect(fetchInitialRegistrationStatus("first-token")).resolves.toBe("eligible");
    await expect(fetchInitialRegistrationStatus("second-token")).resolves.toBe("eligible");
    expect(requests.map((request) => request.headers.get("authorization"))).toEqual([
      "Bearer first-token",
      "Bearer second-token",
    ]);
  });

  it("既知の登録状態へ解釈できない応答を拒否する", async () => {
    serveJson(URL, { status: "unknown" });

    await expect(fetchInitialRegistrationStatus("access-token")).rejects.toSatisfy(
      (error: unknown) => findAppError(error)?.kind === ErrorKind.INTERNAL,
    );
  });
});

vi.mock("../auth/session", () => ({
  getRegistrationAccessToken: async () => "registration-token",
}));

describe("readRegistrationStatus", () => {
  it.each(["eligible", "registered", "unavailable"])(
    "渡された接続で照会し %s を返す",
    async (status) => {
      const requests = serveJson(URL, { status });
      await expect(readRegistrationStatus(getRegistrationClient())).resolves.toBe(status);
      expect(requests).toHaveLength(1);
      expect(requests[0]?.headers.get("authorization")).toBe("Bearer registration-token");
    },
  );

  it("状態を欠く応答を拒否する", async () => {
    serveJson(URL, {});
    await expect(readRegistrationStatus(getRegistrationClient())).rejects.toSatisfy(
      (error: unknown) => findAppError(error)?.kind === ErrorKind.INTERNAL,
    );
  });
});
