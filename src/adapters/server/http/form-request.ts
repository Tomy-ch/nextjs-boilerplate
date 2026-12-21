import "server-only";

const FORM_LIMIT = 8_192;
/**
 * 宣言上の長さと実際に受けた長さを検査してフォームを読む。
 * @param request - ブラウザからの認証操作
 * @returns 重複項目のない値、または中継前に拒否する HTTP 状態
 */
export async function readSignInForm(request: Request): Promise<URLSearchParams | 400 | 413 | 415> {
  if (
    request.headers.get("content-type")?.split(";")[0]?.trim() !==
    "application/x-www-form-urlencoded"
  ) {
    return 415;
  }
  if (Number(request.headers.get("content-length") ?? 0) > FORM_LIMIT) return 413;
  const reader = request.body?.getReader();
  if (reader === undefined) return 400;
  let size = 0;
  let form = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > FORM_LIMIT) {
        await reader.cancel();
        return 413;
      }
      form += decoder.decode(value, { stream: true });
    }
    const parameters = new URLSearchParams(form + decoder.decode());
    return parameters.size === new Set(parameters.keys()).size ? parameters : 400;
  } catch {
    return 400;
  } finally {
    reader.releaseLock();
  }
}
