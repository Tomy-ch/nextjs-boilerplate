// どの窓を送出済みかを覚える索引の判定。読み書きは入口([send/index.ts](send/index.ts))が持つ。
//
// `.agents/private/` に置く索引は再構築できる。送出済みか再確認する際は GitHub の窓 ID を使う。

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
 * まだ送っていない、送出に値する窓。
 *
 * @remarks
 * 通すのは 3 つを満たす窓だけです —— **閉じている**（半分の窓は遅れた窓より悪い）、
 * **段の境界を越えている**（`isSubstantive`）、**索引に無い**。
 *
 * 索引に無い窓は送出候補です。送出前には既存 Issue の窓 ID と照合します。
 *
 * @param windows - 候補の窓
 * @param index - 送出済みの索引
 * @returns 送るべき窓
 */
export function unsent<T extends WindowMarks>(
  windows: readonly T[],
  index: SentIndex,
): readonly T[] {
  const known = new Set(index.entries.map((entry) => entry.windowId));

  return windows.filter(
    (window) =>
      markAt(window, "closedAt") !== null && isSubstantive(window) && !known.has(window.id),
  );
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
