import { exportPKCS8, generateKeyPair, jwtVerify } from "jose";
import { describe, expect, it, vi } from "vitest";
import { createServiceCredential } from "./service-credential";

const readFile = vi.hoisted(() => vi.fn());
vi.mock("node:fs/promises", () => ({ readFile }));

describe("createServiceCredential", () => {
  it("鍵を一度だけ読み、発行のたびに専用の宛先で30秒間有効な資格情報を返す", async () => {
    const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
    readFile.mockResolvedValueOnce(await exportPKCS8(privateKey));
    const issue = createServiceCredential("/test/service.pem");
    const now = 1_800_000_000;
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(now * 1000);
      const first = await jwtVerify(await issue(), publicKey);
      expect(first.protectedHeader).toEqual({ alg: "RS256", typ: "JWT" });
      expect(first.payload).toEqual({
        iss: "urn:gbp:local:njbp",
        sub: "njbp",
        aud: "urn:gbp:local:sign-in",
        iat: now,
        nbf: now,
        exp: now + 30,
      });
      vi.setSystemTime((now + 20) * 1000);
      const second = await jwtVerify(await issue(), publicKey);
      expect(second.payload).toEqual({
        ...first.payload,
        iat: now + 20,
        nbf: now + 20,
        exp: now + 50,
      });
      expect(readFile).toHaveBeenCalledExactlyOnceWith("/test/service.pem", "utf8");
    } finally {
      vi.useRealTimers();
    }
  });

  it("鍵の読み込みに失敗したときは発行元へエラーを返す", async () => {
    const error = new Error("鍵を読み込めません");
    readFile.mockRejectedValueOnce(error);
    await expect(createServiceCredential("/test/missing.pem")()).rejects.toBe(error);
  });
});
