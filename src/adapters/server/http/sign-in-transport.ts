import "server-only";

import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import { request } from "node:https";
import type { LocalSignInConfig } from "@/config/auth/auth.schema";
import { createServiceCredential } from "../auth/service-credential";

const RESPONSE_LIMIT = 64 * 1024;
/**
 * 専用の信頼先で、認証開始と追加入力だけを中継する。
 * @param config - ローカル専用接続の設定
 * @returns 共通クライアントに渡す TLS 接続。応答から別の宛先へ追従しない
 */
export function createSignInTransport(config: LocalSignInConfig): typeof fetch {
  const serviceCredential = createServiceCredential(config.keyFile);
  let certificate: Promise<Buffer> | undefined;

  return async (input, init) => {
    if (typeof input !== "string" || init?.method !== "POST" || typeof init.body !== "string") {
      throw new Error("認証要求の形式が不正です");
    }
    const url = new URL(input);
    if (
      url.origin !== config.origin ||
      url.search !== "" ||
      url.hash !== "" ||
      url.username !== "" ||
      url.password !== "" ||
      (url.pathname !== "/v1/sign-ins" && url.pathname !== "/v1/sign-ins/challenges")
    ) {
      throw new Error("認証の接続先が不正です");
    }
    const payload = init.body;
    certificate ??= readFile(config.caFile);
    const [ca, credential] = await Promise.all([certificate, serviceCredential()]);

    return new Promise<Response>((resolve, reject) => {
      const upstream = request(
        url,
        {
          method: "POST",
          signal: init.signal ?? undefined,
          ca,
          // 古いプロトコルでの接続を防ぐ最低バージョン。下限の指定方法を変えるときに除外を外す。
          minVersion: "TLSv1.2", // DevSkim: ignore DS440001
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(payload),
            "X-Bff-Credential": credential,
          },
        },
        (incoming) => {
          const status = incoming.statusCode ?? 502;
          const chunks: Buffer[] = [];
          let size = 0;
          incoming.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > RESPONSE_LIMIT) {
              incoming.destroy(new Error("認証の応答が上限を超えました"));
              return;
            }
            chunks.push(chunk);
          });
          incoming.on("error", reject);
          incoming.on("end", () => {
            const headers = new Headers();
            for (const [name, value] of Object.entries(incoming.headers)) {
              if (typeof value === "string") headers.set(name, value);
            }
            const body =
              status === 204 || status === 205 || status === 304
                ? null
                : new Uint8Array(Buffer.concat(chunks));
            resolve(new Response(body, { status, headers }));
          });
        },
      );
      upstream.on("error", reject);
      upstream.end(payload);
    });
  };
}
