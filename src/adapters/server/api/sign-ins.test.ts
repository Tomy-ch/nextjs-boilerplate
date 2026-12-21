import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { PARSED_ENVIRONMENT } from "@/config/environment.fixture";
import { findAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { serveWrite } from "../../../../vitest.setup.msw";
import { continueSignIn, startSignIn } from "./sign-ins";

const origin = "https://localhost:8443";
const startUrl = `${origin}/v1/sign-ins`;
const continueUrl = `${startUrl}/challenges`;
const attemptId = "sign-in-attempt-id";
const continuation = "first-continuation";
const expiresAt = "2030-01-01T00:00:00Z";
const authenticated = {
  status: "authenticated",
  accessToken: "access-token",
  issuer: "https://issuer.example.test",
  subject: "subject",
  expiresAt,
};
const challenge = {
  status: "challenge",
  challenge: "totp",
  continuation: "next-continuation",
  expiresAt,
};

vi.mock("@/config/environment", () => ({
  getEnvironment: () => ({
    ...PARSED_ENVIRONMENT,
    AUTH_LOCAL_SIGN_IN_ORIGIN: origin,
    AUTH_LOCAL_SIGN_IN_CA_FILE: "/fixture/ca.pem",
    AUTH_LOCAL_SIGN_IN_KEY_FILE: "/fixture/key.pem",
  }),
}));
vi.mock("../http/sign-in-transport", () => ({ createSignInTransport: () => fetch }));

describe("startSignIn", () => {
  it.each([authenticated, challenge])(
    "入力を一度だけ送信し $status の応答を返す",
    async (response) => {
      const requests = serveWrite("post", startUrl, response);

      await expect(startSignIn(attemptId, "user", "pass")).resolves.toEqual(response);
      expect(requests).toHaveLength(1);
      await expect(requests[0]?.json()).resolves.toEqual({
        attemptId,
        loginId: "user",
        password: "pass",
      });
    },
  );

  it("ログイン識別子が空なら送信前に拒否する", () => {
    const requests = serveWrite("post", startUrl, authenticated);
    expect(() => startSignIn(attemptId, "", "pass")).toThrow(ZodError);
    expect(requests).toHaveLength(0);
  });

  it("トークンのない認証完了応答を拒否する", async () => {
    serveWrite("post", startUrl, { ...authenticated, accessToken: "" });
    await expect(startSignIn(attemptId, "user", "pass")).rejects.toSatisfy(
      (error: unknown) => findAppError(error)?.kind === ErrorKind.INTERNAL,
    );
  });
});

describe("continueSignIn", () => {
  it.each([authenticated, challenge])(
    "先頭のゼロを保って一度だけ送信し $status の応答を返す",
    async (response) => {
      const requests = serveWrite("post", continueUrl, response);

      await expect(continueSignIn(attemptId, continuation, "012345")).resolves.toEqual(response);
      expect(requests).toHaveLength(1);
      await expect(requests[0]?.json()).resolves.toEqual({
        attemptId,
        continuation,
        challenge: "totp",
        code: "012345",
      });
    },
  );

  it("コードが六桁に満たなければ送信前に拒否する", () => {
    const requests = serveWrite("post", continueUrl, authenticated);
    expect(() => continueSignIn(attemptId, continuation, "12345")).toThrow(ZodError);
    expect(requests).toHaveLength(0);
  });

  it("継続値のない追加入力応答を拒否する", async () => {
    serveWrite("post", continueUrl, { ...challenge, continuation: "" });
    await expect(continueSignIn(attemptId, continuation, "012345")).rejects.toSatisfy(
      (error: unknown) => findAppError(error)?.kind === ErrorKind.INTERNAL,
    );
  });
});
