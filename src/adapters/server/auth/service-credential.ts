import "server-only";

import { readFile } from "node:fs/promises";
import { importPKCS8, SignJWT } from "jose";
/**
 * GBP の専用リスナーへ渡すサービス資格情報の発行口を作る。
 * @param keyFile - サーバー専用の署名鍵ファイルの絶対パス
 * @returns 呼び出すたびに短命の資格情報を発行する関数
 */
export function createServiceCredential(keyFile: string) {
  let key: ReturnType<typeof importPKCS8> | undefined;

  return async () => {
    key ??= readFile(keyFile, "utf8").then((pem) => importPKCS8(pem, "RS256"));
    const signingKey = await key;
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT()
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer("urn:gbp:local:njbp")
      .setSubject("njbp")
      .setAudience("urn:gbp:local:sign-in")
      .setIssuedAt(now)
      .setNotBefore(now)
      .setExpirationTime(now + 30)
      .sign(signingKey);
  };
}
