// 集まった所見を束ね、順位を付け、着地した改善を測り直す判定。issue の取得は
// 入口([weekly/index.ts](weekly/index.ts))が持ち、ここは受け取った issue だけから答えを出す。
//
// **ここは何も決めない。**順位は検討の入口であって結論ではなく、測り直しは再発の件数と
// 判定の時期が来たかを並べるだけである。保持・簡素化・撤回を決めるのは人である。

import type { Observation } from "./observation.js";
import { type Period, withinPeriod } from "./period.js";
import { FINDING_KINDS, type FindingKind, KIND_LABEL_PREFIX } from "./summarize.js";

/** 分類が付いていない issue をまとめる鍵。 */
export const UNCLASSIFIED = "unclassified";

/** 週次が読む issue 1 件。 */
export type FeedbackIssue = {
  readonly number: number;
  readonly labels: readonly string[];
  readonly observation: Observation;
  readonly sections: Readonly<Record<string, string>>;
  /** 立った時刻（epoch 秒）。読めなければ undefined */
  readonly createdAt?: number;
  /** 閉じられた時刻（epoch 秒）。開いていれば undefined */
  readonly resolvedAt?: number;
  /** 「完了」として閉じられたか。畳み込みで閉じたものと区別する */
  readonly completed?: boolean;
};

/**
 * ラベル名から分類を取り出す。
 *
 * @remarks
 * 知らない分類は捨てます。ラベルは人も付けるので、綴り違いや将来増えた名前が混ざりえます。
 * ただし**捨てた結果が空になっても消えはしません** —— `UNCLASSIFIED` として数えられます。
 *
 * @param labels - issue に付いたラベル名
 * @returns 知っている分類だけの並び
 */
export function labelsToKinds(labels: readonly string[]): readonly FindingKind[] {
  const known = new Set<string>(FINDING_KINDS);

  return labels
    .filter((name) => name.startsWith(KIND_LABEL_PREFIX))
    .map((name) => name.slice(KIND_LABEL_PREFIX.length))
    .filter((name): name is FindingKind => known.has(name));
}

export type Weights = {
  readonly frequency: number;
  readonly impact: number;
  readonly humanIntervention: number;
  readonly recurrence: number;
};

/**
 * 重みの既定値。
 *
 * @remarks
 * **人の介入と再発を高く置きます。**件数は「何回起きたか」しか語りませんが、人が割り込んだ
 * ことと同じものが戻ってきたことは、**環境が直っていない**ことを直接に語るからです。
 * 運用のデータで動かす前提で定数に置いてあります。
 */
export const DEFAULT_WEIGHTS: Weights = {
  frequency: 1,
  impact: 2,
  humanIntervention: 3,
  recurrence: 4,
};

/** 同じ種類の所見をまとめた 1 件。 */
export type Cluster = {
  readonly key: string;
  readonly issues: readonly number[];
  readonly frequency: number;
  /** 影響。道具の失敗の合計を代理指標とする */
  readonly impact: number;
  /** 人の介入。中断の合計 */
  readonly humanIntervention: number;
  /** 再発。2 件以上に跨って現れたかの 0/1 */
  readonly recurrence: number;
  readonly score: number;
  readonly isRecurring: boolean;
};

/**
 * 道具の失敗率。呼び出しが観測できていなければ `undefined`。
 *
 * @remarks
 * 率を出すのは、**規模の違う窓を並べても比較できる**ようにするためです。失敗 100 件でも
 * 呼び出し 10,000 件なら 1% であり、失敗 20 件で呼び出し 200 件の窓のほうが苦しんでいます。
 *
 * @param observation - 呼び出しと失敗の数を持つ観測
 * @returns 失敗の割合。呼び出しが無いか観測できていなければ `undefined`
 */
export function failureRate(observation: Observation): number | undefined {
  const calls = observation.toolCalls;
  const failures = observation.toolFailures;

  if (calls === undefined || failures === undefined || calls === 0) {
    return undefined;
  }

  return failures / calls;
}

/**
 * PR 公開からマージまでの経過時間を取り出す。
 *
 * @param observation - PR 公開、マージ、その間のレビュー開始を区間として持つ観測。
 * @returns PR 公開からマージまでの経過秒数。区間が揃わないか負の区間を含むときは `undefined`
 * @remarks
 * 旧形式（`prOpenedAt → mergedAt` を直接持つ観測）も同じ経過時間として読みます。
 */
export function mergeWaitSec(observation: Observation): number | undefined {
  const { phases } = observation;
  const direct = phases.find((phase) => phase.from === "prOpenedAt" && phase.to === "mergedAt");

  if (direct !== undefined) {
    return direct.sec;
  }

  const index = phases.findIndex(
    (phase) => phase.from === "prOpenedAt" && phase.to === "reviewStartedAt",
  );
  const beforeReview = phases[index];
  const afterReview = phases[index + 1];

  if (
    beforeReview === undefined ||
    afterReview?.from !== "reviewStartedAt" ||
    afterReview.to !== "mergedAt" ||
    Math.min(beforeReview.sec, afterReview.sec) < 0
  ) {
    return undefined;
  }

  return beforeReview.sec + afterReview.sec;
}

/**
 * 束ねる鍵。
 *
 * @remarks
 * 分類のラベルが付いていればそれを鍵にし、無ければ `UNCLASSIFIED` にまとめます。
 * **意味による分類はここでは行いません** —— 決定的な集計が先に立ち、モデルはその後です。
 *
 * @param issue - 束ねる issue
 * @returns 分類を名前順に `+` で繋いだ鍵。分類が無ければ `UNCLASSIFIED`
 */
export function clusterKey(issue: FeedbackIssue): string {
  const kinds = labelsToKinds(issue.labels);

  return kinds.length === 0 ? UNCLASSIFIED : kinds.toSorted((a, b) => a.localeCompare(b)).join("+");
}

/**
 * issue 群を鍵ごとに束ね、点を付けて降順に並べる。
 *
 * @param issues - 束ねる issue
 * @param weights - 指標ごとの重み
 * @returns 点の高い順の束。同点は鍵の名前順
 */
export function clusterIssues(
  issues: readonly FeedbackIssue[],
  weights: Weights = DEFAULT_WEIGHTS,
): readonly Cluster[] {
  const groups = new Map<string, FeedbackIssue[]>();

  for (const issue of issues) {
    const key = clusterKey(issue);

    groups.set(key, [...(groups.get(key) ?? []), issue]);
  }

  const clusters: Cluster[] = [];

  for (const [key, members] of groups) {
    const frequency = members.length;
    const impact = members.reduce((sum, m) => sum + (m.observation.toolFailures ?? 0), 0);
    const humanIntervention = members.reduce((sum, m) => sum + (m.observation.interrupts ?? 0), 0);
    const isRecurring = frequency > 1;
    const recurrence = isRecurring ? 1 : 0;

    clusters.push({
      key,
      issues: members.map((m) => m.number).sort((a, b) => a - b),
      frequency,
      impact,
      humanIntervention,
      recurrence,
      isRecurring,
      score:
        frequency * weights.frequency +
        impact * weights.impact +
        humanIntervention * weights.humanIntervention +
        recurrence * weights.recurrence,
    });
  }

  return clusters.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
}

/**
 * PR 公開からマージまでの経過時間が、ほかの区間の合計を上回る窓を挙げる。
 *
 * @param issues - 打刻間の区間を含むフィードバック Issue。
 * @returns 該当する窓の Issue 番号を昇順で並べた一覧。
 * @remarks
 * 比較するのは打刻間の経過時間です。公開後にレビューが始まった場合も、その区間はマージまでの時間に含めます。
 */
export function waitDominated(issues: readonly FeedbackIssue[]): readonly number[] {
  return issues
    .filter((issue) => {
      const wait = mergeWaitSec(issue.observation);

      if (wait === undefined) {
        return false;
      }

      const { phases } = issue.observation;
      const otherElapsed = phases.reduce((sum, phase, index) => {
        if (
          phase.to === "mergedAt" ||
          (phase.from === "prOpenedAt" && phase.to === "reviewStartedAt")
        ) {
          return sum;
        }

        const next = phases[index + 1];
        const legacyOverlap =
          phase.to === "reviewStartedAt" &&
          next?.from === "reviewStartedAt" &&
          next.to === "prOpenedAt"
            ? Math.min(next.sec, 0)
            : 0;

        return sum + Math.max(phase.sec + legacyOverlap, 0);
      }, 0);

      return wait > otherElapsed;
    })
    .map((issue) => issue.number)
    .sort((a, b) => a - b);
}

/**
 * 着地から測り直しまでの日数。
 *
 * @remarks
 * **短すぎれば母数が足りず、長すぎれば次の改善と混ざります。**
 */
export const REEVALUATION_DAYS = 14;

/** 着地した改善 1 件と、その後の再発。 */
type Reevaluation = {
  readonly key: string;
  /** 同じ鍵で期間末までに最後に完了した issue */
  readonly landedIssue: number;
  /** その issue が閉じられた epoch 秒 */
  readonly landedAt: number;
  /** 着地後から期間末までに同じ鍵の窓が閉じた issue */
  readonly recurred: readonly number[];
  /** 窓の終了時刻がなく、着地後から期間末までに投稿された issue */
  readonly missingClose: readonly number[];
  /** 窓の終了時刻も投稿時刻もなく、期間を特定できない issue */
  readonly undated: readonly number[];
  /** 測り直しの時期が来ているか */
  readonly due: boolean;
};

/**
 * 窓の終了時刻で再発を判定する。投稿が遅れることがあるため、投稿時刻は欠測の分類にだけ使う。
 *
 * @param group - 同じ鍵の所見
 * @param landedIssue - 改善が着地した issue の番号
 * @param period - 着地の翌秒から報告の終了秒まで
 * @returns 再発と時刻の欠測を区別した issue 番号の昇順の一覧
 */
function recurrenceEvidence(group: readonly FeedbackIssue[], landedIssue: number, period: Period) {
  const recurred: number[] = [];
  const missingClose: number[] = [];
  const undated: number[] = [];

  for (const issue of group.toSorted((a, b) => a.number - b.number)) {
    if (issue.number === landedIssue) continue;

    const observedAt = issue.observation.closedAt;
    if (observedAt !== null) {
      if (withinPeriod(observedAt, period)) recurred.push(issue.number);
    } else if (issue.createdAt === undefined) {
      undated.push(issue.number);
    } else if (withinPeriod(issue.createdAt, period)) {
      missingClose.push(issue.number);
    }
  }

  return { recurred, missingClose, undated };
}

type UnmatchedReason = "未分類" | "改善キーなし" | "改善キー不正" | "改善キー複数";

type UnmatchedFinding = {
  readonly number: number;
  readonly reason: UnmatchedReason;
  readonly timing: "窓終了" | "窓終了時刻なし" | "期間不明";
};

export type ReevaluationReport = {
  readonly reevaluated: readonly Reevaluation[];
  readonly unmatched: readonly UnmatchedFinding[];
};

/**
 * 分類済みの所見から、人が指定した改善を識別する。
 *
 * @param issue - 現在のラベルを持つ所見
 * @returns 改善を一意に示すラベル名、または照合できない理由
 */
function improvementOf(issue: FeedbackIssue): { key: string } | { reason: UnmatchedReason } {
  if (labelsToKinds(issue.labels).length === 0) return { reason: "未分類" };

  const candidates = issue.labels.filter((name) => name.startsWith("improvement/"));
  const [key] = candidates;
  if (key === undefined) return { reason: "改善キーなし" };
  if (candidates.length > 1) return { reason: "改善キー複数" };
  if (!/^improvement\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key)) return { reason: "改善キー不正" };

  return { key };
}

/**
 * 着地した改善を、その後の再発と並べる。
 *
 * @remarks
 * **「着地」の合図は issue が閉じられたことです**。畳み込みで閉じたものは着地ではないので、
 * `completed` を見ます。
 *
 * 照合不能の所見には、比較の起点となる着地を決められません。期間末までに閉じた窓を
 * 改善別の集計から分け、終了時刻が欠けた場合は投稿時刻で期間末を判定します。
 *
 * @param issues - 読む issue
 * @param periodEnd - 報告期間の終了時刻（この秒を含む）
 * @returns 再発の多い順の改善別結果と、番号順の照合不能な所見
 */
export function reevaluations(
  issues: readonly FeedbackIssue[],
  periodEnd: number,
): ReevaluationReport {
  const byKey = new Map<string, FeedbackIssue[]>();
  const unmatched: UnmatchedFinding[] = [];

  for (const issue of issues) {
    const match = improvementOf(issue);
    if ("key" in match) {
      const { key } = match;
      byKey.set(key, [...(byKey.get(key) ?? []), issue]);
      continue;
    }

    const closedAt = issue.observation.closedAt;
    const at = closedAt ?? issue.createdAt;
    if (at !== undefined && at > periodEnd) continue;

    let timing: UnmatchedFinding["timing"] = closedAt === null ? "窓終了時刻なし" : "窓終了";
    if (at === undefined) timing = "期間不明";
    unmatched.push({ number: issue.number, reason: match.reason, timing });
  }

  const found: Reevaluation[] = [];

  for (const [key, group] of byKey) {
    const landed = group
      .filter(
        (issue): issue is FeedbackIssue & { resolvedAt: number } =>
          issue.resolvedAt !== undefined &&
          issue.resolvedAt <= periodEnd &&
          issue.completed === true,
      )
      .sort((a, b) => b.resolvedAt - a.resolvedAt)[0];

    if (landed === undefined) {
      continue;
    }

    found.push({
      key,
      landedIssue: landed.number,
      landedAt: landed.resolvedAt,
      ...recurrenceEvidence(group, landed.number, { from: landed.resolvedAt + 1, to: periodEnd }),
      due: periodEnd >= landed.resolvedAt + REEVALUATION_DAYS * 86_400,
    });
  }

  return {
    reevaluated: found.toSorted(
      (a, b) => b.recurred.length - a.recurred.length || a.key.localeCompare(b.key),
    ),
    unmatched: unmatched.toSorted((a, b) => a.number - b.number),
  };
}
