/**
 * 横取りされなかった要求を、警告として報せるか。
 *
 * @param url - 横取りされなかった要求の URL
 */
export function shouldWarnUnhandled(url: string): boolean {
  return new URL(url).pathname.startsWith("/api/");
}
