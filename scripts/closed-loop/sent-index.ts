// どの窓を送出済みかを覚える索引の判定。読み書きは入口([send/index.ts](send/index.ts))が持つ。
//
// `.agents/private/` に置く索引は再構築できる。送出済みか再確認する際は GitHub の窓 ID を使う。

import type { Observation } from "./observation.js";
import { isSubstantive, markAt, type WindowMarks } from "./phases.js";

export type SentEntry = {
  readonly windowId: string;
  readonly issue: number;
  readonly sentAt: number;
};

/** 索引全体。窓 id を鍵にする。 */
export type SentIndex = {
  readonly entries: readonly SentEntry[];
};

/**
 * 送出済み索引の妥当性を検証する。
 *
 * @remarks
 * 一部でも失われた索引を未送信の根拠にすると重複送出につながります。
 *
 * @param raw - JSON として読んだ索引
 * @returns 妥当な索引。旧来の時刻省略は 0
 * @throws 索引の形式または窓と Issue の対応が不正なとき
 */
export function parseSent(raw: unknown): SentIndex {
  if (typeof raw !== "object" || raw === null) {
    throw new SyntaxError("送出索引が不正です");
  }

  const entries = (raw as { entries?: unknown }).entries;

  if (!Array.isArray(entries)) {
    throw new SyntaxError("送出索引が不正です");
  }

  const windows = new Set<string>();
  const issues = new Set<number>();
  return {
    entries: entries.map((entry) => {
      if (typeof entry !== "object" || entry === null) {
        throw new SyntaxError("送出索引に不正な項目があります");
      }

      const { windowId, issue, sentAt } = entry as Record<string, unknown>;

      if (
        typeof windowId !== "string" ||
        windowId === "" ||
        windows.has(windowId) ||
        typeof issue !== "number" ||
        !Number.isSafeInteger(issue) ||
        issue < 1 ||
        issues.has(issue) ||
        (sentAt !== undefined &&
          (typeof sentAt !== "number" || !Number.isSafeInteger(sentAt) || sentAt < 0))
      ) {
        throw new SyntaxError("送出索引に不正な項目があります");
      }

      windows.add(windowId);
      issues.add(issue);
      return { windowId, issue, sentAt: sentAt ?? 0 };
    }),
  };
}

/**
 * 閉じた未送出の窓を、段階打刻または窓の観測から選ぶ。
 *
 * @param windows - 作業窓の一覧。
 * @param index - 送出済みの窓の索引。
 * @param measure - 段階打刻がない窓に帰属する観測を読む。
 * @param attempted - 投稿結果が未確認の試行印が残っている窓か。
 * @returns 送出候補と、理由ごとの対象外件数。
 * @remarks
 * 段階打刻がなくても確認できた失敗・中断を拾います。両方を確認して 0 件だった場合と欠測を分けます。
 * 試行印が残る窓は観測を読み直さずに候補へ残します。記録が消えても、投稿済みかもしれない窓の照合を続けるためです。
 */
export function selectSendWindows<
  T extends WindowMarks,
  Measured extends { readonly observation: Pick<Observation, "toolFailures" | "interrupts"> },
>(
  windows: readonly T[],
  index: SentIndex,
  measure: (window: T) => Measured,
  attempted: (window: T) => boolean = () => false,
) {
  const known = new Set(index.entries.map((entry) => entry.windowId));
  const pending: { window: T; measured?: Measured }[] = [];
  const excluded = { sent: 0, open: 0, noStumble: 0, unmeasured: 0 };

  for (const window of windows) {
    if (known.has(window.id)) {
      excluded.sent += 1;
    } else if (markAt(window, "closedAt") === null) {
      excluded.open += 1;
    } else if (isSubstantive(window) || attempted(window)) {
      pending.push({ window });
    } else {
      const measured = measure(window);
      const { toolFailures, interrupts } = measured.observation;
      if (
        (toolFailures !== undefined && toolFailures > 0) ||
        (interrupts !== undefined && interrupts > 0)
      ) {
        pending.push({ window, measured });
      } else if (toolFailures === undefined || interrupts === undefined) {
        excluded.unmeasured += 1;
      } else {
        excluded.noStumble += 1;
      }
    }
  }

  return { pending, excluded };
}

/**
 * 送出済みを 1 件足す。同じ窓が既に在れば置き換える。
 *
 * @param index - 足す前の索引
 * @param entry - 足す項目
 * @returns 足した後の索引
 */
export function withSent(index: SentIndex, entry: SentEntry): SentIndex {
  if (
    index.entries.some((item) => item.issue === entry.issue && item.windowId !== entry.windowId)
  ) {
    throw new SyntaxError("送出索引に不正な項目があります");
  }
  return {
    entries: [...index.entries.filter((e) => e.windowId !== entry.windowId), entry],
  };
}
