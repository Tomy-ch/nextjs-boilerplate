import { constants } from "node:os";

/**
 * 取得先の URL から、待ち受けるポートを読む。既定のポートは URL に現れないので補う。
 *
 * @param baseUrl - 取得先の URL
 * @returns ポート番号。省略されていれば https は 443、それ以外は 80
 * @throws URL として読めないとき
 */
export function portOf(baseUrl: string): number {
  const parsed = new URL(baseUrl);

  if (parsed.port !== "") {
    return Number(parsed.port);
  }

  return parsed.protocol === "https:" ? 443 : 80;
}

/**
 * この build が取得先を自分で立てるべきか。
 *
 * @remarks
 * 立てるのは mock のときだけです。live は実物の取得先を指しているので、そこへ割り込むと、
 * 実物へ繋がっているつもりの build が生成ハンドラの応答で固まります。
 *
 * @param mode - 取得先の切り替えの値
 * @returns `mock` なら true
 */
export function servesMockApi(mode: string | undefined): boolean {
  return mode === "mock";
}

/**
 * 子プロセスの終わり方から、このラッパーが返す終了コードを決める。
 *
 * @remarks
 * シグナルで止まった build は完了していないので、成功として返してはならない。シグナル番号が
 * 分かるときはシェルの慣習（128 + 番号）に揃え、OOM などで殺されたことを呼び出し側が読めるようにする。
 *
 * @param code - 子プロセスの終了コード。シグナルで止まったときは `null`。
 * @param signal - 子プロセスを止めたシグナル。自分で終わったときは `null`。
 * @returns ラッパーが返す終了コード。
 */
export function exitCodeOf(code: number | null, signal: NodeJS.Signals | null): number {
  if (code !== null) {
    return code;
  }

  const signalNumber = signal === null ? undefined : constants.signals[signal];
  return signalNumber === undefined ? 1 : 128 + signalNumber;
}
