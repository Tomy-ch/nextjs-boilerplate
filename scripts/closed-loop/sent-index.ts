// どの窓を送出済みかを覚える索引の判定。読み書きは入口([send/index.ts](send/index.ts))が持つ。
//
// 置き場は `.agents/private/`（追跡外）である —— 失っても費用は「同じ窓をもう一度立てる」
// だけで、コミットすると別のマシンでそれが正を主張する。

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

const EMPTY: SentIndex = { entries: [] };

/**
 * 索引を解析する。読めない索引は空として扱う。
 *
 * @remarks
 * 壊れた索引で落とすと、以後どの窓も送れなくなります。形の合わない項目は 1 件ずつ落とし、
 * 残りは活かします。
 *
 * @param raw - JSON として読んだ索引
 * @returns 形の合う項目だけの索引。全体が読めなければ空
 */
export function parseSent(raw: unknown): SentIndex {
  if (typeof raw !== "object" || raw === null) {
    return EMPTY;
  }

  const entries = (raw as { entries?: unknown }).entries;

  if (!Array.isArray(entries)) {
    return EMPTY;
  }

  return {
    entries: entries.flatMap((entry) => {
      if (typeof entry !== "object" || entry === null) {
        return [];
      }

      const { windowId, issue, sentAt } = entry as Record<string, unknown>;

      if (typeof windowId !== "string" || typeof issue !== "number") {
        return [];
      }

      return [{ windowId, issue, sentAt: typeof sentAt === "number" ? sentAt : 0 }];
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
 * 索引に無いことを「送っていない」と読むのは、**送出が索引の書き込みより先**だからです。
 * 逆にすると、投稿に失敗した窓が送出済みとして残ります。この向きだと最悪でも同じ窓が
 * 二度立ち、それは題の窓 id で人が気づけます。
 *
 * @param windows - 候補の窓
 * @param index - 送出済みの索引
 * @returns 送るべき窓
 */
export function unsent<T extends WindowMarks>(
  windows: readonly T[],
  index: SentIndex,
): readonly T[] {
  return selectSendWindows(windows, index, () => ({ observation: {} })).pending.map(
    ({ window }) => window,
  );
}

/**
 * 閉じた未送出の窓を、段階打刻または窓の観測から選ぶ。
 *
 * @param windows - 作業窓の一覧。
 * @param index - 送出済みの窓の索引。
 * @param measure - 段階打刻がない窓に帰属する観測を読む。
 * @returns 送出候補と、理由ごとの対象外件数。
 * @remarks
 * 段階打刻がなくても確認できた失敗・中断を拾います。両方を確認して 0 件だった場合と欠測を分けます。
 */
export function selectSendWindows<
  T extends WindowMarks,
  Measured extends { readonly observation: Pick<Observation, "toolFailures" | "interrupts"> },
>(windows: readonly T[], index: SentIndex, measure: (window: T) => Measured) {
  const known = new Set(index.entries.map((entry) => entry.windowId));
  const pending: { window: T; measured?: Measured }[] = [];
  const excluded = { sent: 0, open: 0, noStumble: 0, unmeasured: 0 };

  for (const window of windows) {
    if (known.has(window.id)) {
      excluded.sent += 1;
    } else if (markAt(window, "closedAt") === null) {
      excluded.open += 1;
    } else if (isSubstantive(window)) {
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
  return {
    entries: [...index.entries.filter((e) => e.windowId !== entry.windowId), entry],
  };
}
