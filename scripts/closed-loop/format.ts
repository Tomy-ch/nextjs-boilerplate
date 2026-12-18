// 数を人が読む形にする判定。端末の報告([report.ts](report.ts))と issue の本文
// ([issue.ts](issue.ts))が同じ数を同じ言い方で出すために、ここに 1 つだけ置く。

/**
 * 秒を、桁を見て読みやすい単位へ落とす。
 *
 * @remarks
 * **負の値も秒のまま出します。**打刻が逆順の窓では区間が負になり、そこを 0 へ丸めると
 * **順序の壊れた窓が正常な窓と同じ見た目になります**。異常として挙げるのは
 * [phases.ts](phases.ts) の仕事で、ここはその値を隠さないことだけを持ちます。
 *
 * @param seconds - 秒数
 * @returns 90 秒未満と負の値は秒、90 分未満は分、それ以上は時間の綴り
 */
export function humanize(seconds: number): string {
  if (seconds < 90) {
    return `${seconds} 秒`;
  }

  if (seconds < 5400) {
    return `${Math.round(seconds / 60)} 分`;
  }

  return `${(seconds / 3600).toFixed(1)} 時間`;
}

/**
 * issue 番号の並びを `#12 #34` の形へ。
 *
 * @remarks
 * 呼び出し側が本文の中で組むと、テンプレートの入れ子になって読む向きが 2 つに割れます。
 * 番号の綴り方は 1 箇所で持ちます。
 *
 * @param numbers - issue 番号
 * @returns `#` を付けて空白で区切った綴り
 */
export function issueRefs(numbers: readonly number[]): string {
  return numbers.map((number) => `#${number}`).join(" ");
}

/**
 * 割合を百分率の綴りへ。測っていないものは `—`。
 *
 * @remarks
 * 未計測を `0%` へ倒しません。**測っていないことと、測って 0 だったことは別の所見**です。
 *
 * @param rate - 0 から 1 の割合。測っていなければ undefined
 * @returns 小数 1 桁の百分率、または `—`
 */
export function percent(rate: number | undefined): string {
  return rate === undefined ? "—" : `${(rate * 100).toFixed(1)}%`;
}
