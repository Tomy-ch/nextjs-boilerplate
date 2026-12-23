// 週次の集計を人が読む形にする判定。issue の取得は入口([weekly/index.ts](weekly/index.ts))が
// 持ち、ここは並べ方だけを持つ。
//
// **順位は検討の入口であって結論ではない。**保持・簡素化・撤回を決めるのは人である。
// だから本文にその一行を残す。

import { humanize, issueRefs, percent } from "./format.js";
import { type Period, toDay } from "./period.js";
import {
  type Cluster,
  type FeedbackIssue,
  failureRate,
  mergeWaitSec,
  REEVALUATION_DAYS,
  type ReevaluationReport,
} from "./score.js";
import { IMPROVEMENT_SECTION } from "./summarize.js";

/**
 * 期間内に所見が 1 件も無いときに出す行。
 *
 * @remarks
 * 0 件は「問題が無かった週」ではありません。**窓が開かなかった週も、送出が届かなかった週も、
 * 同じ 0 件**です。
 */
export const NO_ISSUES_MESSAGE =
  "この期間の所見は 0 件です。窓が無かったのか、送出が届いていないのかは、ここでは分かりません";

/** 測り直しの結果に添える一行。誰が決めるのかを毎回書く。 */
export const REEVALUATION_NOTE =
  "効いたかを決めるのはここではない。保持 / 簡素化 / 撤回は人が決める";

/**
 * epoch を報告に出す日付にする。
 *
 * @param epoch - 時刻（epoch 秒）
 * @returns `YYYY-MM-DD`
 */
function asDate(epoch: number): string {
  return toDay(epoch);
}

/**
 * 束ねた結果を、点の高い順に並べる。
 *
 * @param clusters - 点の高い順の束
 * @param issues - 改善案を引く issue
 * @returns 報告の行
 */
function clusterLines(
  clusters: readonly Cluster[],
  issues: readonly FeedbackIssue[],
): readonly string[] {
  const byNumber = new Map(issues.map((issue) => [issue.number, issue]));
  const lines: string[] = ["", "検討課題（点の高い順）"];

  for (const cluster of clusters) {
    lines.push(
      `  [${String(cluster.score).padStart(4)}] ${cluster.key}` +
        `  件数${cluster.frequency} 影響${cluster.impact} 介入${cluster.humanIntervention}` +
        ` ${cluster.isRecurring ? "反復" : "単発"}`,
      `         ${issueRefs(cluster.issues)}`,
    );

    // 順位だけでなく改善案そのものを並べる。GitHub を開かずに議題が読めるようにする。
    for (const number of cluster.issues) {
      const proposal = byNumber.get(number)?.sections[IMPROVEMENT_SECTION];

      if (proposal === undefined) {
        continue;
      }

      for (const line of proposal.split("\n")) {
        lines.push(`         #${number} ${line}`);
      }
    }
  }

  return lines;
}

/**
 * 測り直しの結果を並べる。
 *
 * @param report - 着地した改善ごとの測り直しと照合不能な所見
 * @returns 報告の行
 */
function reevaluationLines(report: ReevaluationReport): readonly string[] {
  const { reevaluated, unmatched } = report;
  if (reevaluated.length === 0 && unmatched.length === 0) return [];

  const lines = ["", `測り直し（着地から ${REEVALUATION_DAYS} 日後に判定する）`];

  const results = reevaluated.map((item) => {
    const findings: string[] = [];
    if (item.recurred.length > 0) findings.push(`再発 ${issueRefs(item.recurred)}`);
    if (item.missingClose.length > 0) {
      findings.push(`再発判定不能（窓終了時刻なし） ${issueRefs(item.missingClose)}`);
    }
    if (item.undated.length > 0) {
      findings.push(`期間不明（窓終了・投稿時刻なし） ${issueRefs(item.undated)}`);
    }
    const since = findings.length === 0 ? "確認できた再発なし" : findings.join("、");

    return (
      `  ${item.key}  #${item.landedIssue} を ${asDate(item.landedAt)} にクローズ → ${since}` +
      (item.due ? "（判定時期に到達）" : "（判定はまだ早い）")
    );
  });

  const unmatchedLines = unmatched.map(({ number, reason, timing }) => {
    const missing = timing === "窓終了" ? "" : `、${timing}`;
    return `  再発判定不能（${reason}${missing}） #${number}`;
  });

  return [...lines, ...results, ...unmatchedLines, `  ${REEVALUATION_NOTE}`];
}

/**
 * 窓ごとの実測を並べる。
 *
 * @param issues - 期間内の所見
 * @returns 報告の行
 */
function perWindowLines(issues: readonly FeedbackIssue[]): readonly string[] {
  return [
    "",
    "窓ごとの実測",
    ...issues.map((issue) => {
      const rate = failureRate(issue.observation);
      const wait = mergeWaitSec(issue.observation);

      return (
        `  #${issue.number} ${issue.observation.windowId}` +
        `  失敗${percent(rate)}` +
        ` 中断${issue.observation.interrupts ?? "—"}` +
        ` PR 公開からマージまで ${wait === undefined ? "—" : humanize(wait)}`
      );
    }),
  ];
}

/** 週次の報告に要る材料。 */
export type WeeklyInput = ReevaluationReport & {
  readonly period: Period;
  readonly issues: readonly FeedbackIssue[];
  readonly clusters: readonly Cluster[];
  readonly waiting: readonly number[];
  /** 観測の区画を読めなかった issue の数 */
  readonly unparsed: number;
};

/**
 * 週次の報告を組み立てる。
 *
 * @param input - 期間内の所見と集計結果。
 * @returns 週次報告の各行。
 * @remarks
 * **読めなかった issue の数を必ず出します。**人が本文を書き換えた 1 件で週次全体を落とさない
 * 代わりに、落とした量は見えている必要があります。
 */
export function reportWeekly(input: WeeklyInput): readonly string[] {
  const header = [
    `期間 ${asDate(input.period.from)} 〜 ${asDate(input.period.to)}`,
    `所見 ${input.issues.length} 件` +
      (input.unparsed > 0 ? `（観測を読めず ${input.unparsed} 件）` : ""),
  ];

  const measured = reevaluationLines(input);

  if (input.issues.length === 0) {
    return [...header, `⚠ ${NO_ISSUES_MESSAGE}`, ...measured];
  }

  return [
    ...header,
    ...(input.clusters.length > 0 ? clusterLines(input.clusters, input.issues) : []),
    ...measured,
    ...(input.waiting.length > 0
      ? [
          "",
          `PR 公開からマージまでの経過時間が、ほかの観測区間の合計を上回る窓: ${issueRefs(input.waiting)}`,
          "  レビューからマージまでの進め方を確認する目安",
        ]
      : []),
    ...perWindowLines(input.issues),
  ];
}
