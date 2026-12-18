import { type Advisory, isBlocking, isSuppressed } from "./advisories";

// 検出を PR コメントの本文へ畳む。

/** 依存経路は先頭のいくつかだけを出す。全部並べても読む人が得るものが無い。 */
const MAX_PATHS = 3;

/**
 * 経路を 1 セルへ畳む。
 *
 * @param paths - 依存の経路
 * @returns 表のセル 1 つ分の文字列
 */
function pathCell(paths: readonly string[]): string {
  if (paths.length === 0) {
    return "—";
  }

  const shown = paths.slice(0, MAX_PATHS).map((path) => `\`${path}\``);
  const rest = paths.length - shown.length;

  return rest > 0 ? `${shown.join(", ")} ほか ${rest} 件` : shown.join(", ");
}

/**
 * 検出 1 件を表の 1 行にする。
 *
 * @param advisory - 検出
 * @returns 表の 1 行
 */
function row(advisory: Advisory): string {
  const fix = advisory.patched === undefined ? "**修正版なし**" : `\`${advisory.patched}\``;

  return `| ${advisory.severity} | \`${advisory.module}\` | ${fix} | [${advisory.title}](${advisory.url}) | ${pathCell(advisory.paths)} |`;
}

/**
 * 検出を Markdown の表にする。
 *
 * @param advisories - 検出
 * @returns 表の行
 */
function table(advisories: readonly Advisory[]): string[] {
  return [
    "| severity | パッケージ | 修正版 | 内容 | 経路 |",
    "| --- | --- | --- | --- | --- |",
    ...advisories.map(row),
  ];
}

/**
 * 検出を PR コメントの本文へ畳む。
 *
 * @remarks
 * 落ちた人が最初に知りたいのは「どれが止めているか」なので、blocking を先に並べます。止めない
 * ものも別の表に残します（落とさないことと見せないことは別。{@link isBlocking}）。
 *
 * @param advisories - 検出。
 * @param suppressed - いま効いている抑止の ID。抑止したものは止めないが、別の表に残す。
 * @returns Markdown の本文。
 */
export function renderReport(
  advisories: readonly Advisory[],
  suppressed: ReadonlySet<string>,
): string {
  if (advisories.length === 0) {
    return "検出はありません。";
  }

  const blocking = advisories.filter((advisory) => isBlocking(advisory, suppressed));
  const held = advisories.filter((advisory) => isSuppressed(advisory, suppressed));
  const rest = advisories.filter(
    (advisory) => !isBlocking(advisory, suppressed) && !isSuppressed(advisory, suppressed),
  );
  const lines: string[] = [];

  if (blocking.length > 0) {
    lines.push(`### 止めているもの（${blocking.length} 件）`, "", ...table(blocking), "");
  }

  if (held.length > 0) {
    lines.push(
      `### 抑止しているもの（${held.length} 件）`,
      "",
      "`osv-scanner.toml` に理由と期限を書いて許容しているもの。",
      "",
      ...table(held),
      "",
    );
  }

  if (rest.length > 0) {
    lines.push(
      `### 止めないもの（${rest.length} 件）`,
      "",
      "severity が high 未満か、修正版がまだ無いもの。",
      "",
      ...table(rest),
      "",
    );
  }

  return lines.join("\n").trimEnd();
}
