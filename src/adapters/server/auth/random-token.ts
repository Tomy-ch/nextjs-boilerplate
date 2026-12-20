import "server-only";

import { base64url } from "jose";

/**
 * 生成する乱数のバイト数。
 *
 * @remarks
 * 32 バイトは base64url で 43 文字になり、PKCE 検証子の許容長（43〜128 文字、RFC 7636 §4.1）の
 * 下限をちょうど満たします。
 */
const TOKEN_BYTES = 32;

/**
 * Web Crypto の乱数から、認証の往復ごとに使う値を作る。
 *
 * @remarks
 * PKCE の検証子、`state`、`nonce` は用途ごとに新しい値を生成します。生成方法を共有し、
 * どの用途にも Web Crypto の乱数を使います。
 *
 * @returns base64url エンコードした乱数値
 */
export function createRandomToken(): string {
  const bytes = new Uint8Array(TOKEN_BYTES);
  crypto.getRandomValues(bytes);

  return base64url.encode(bytes);
}
