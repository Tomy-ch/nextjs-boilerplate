import { errorMessage } from "../lib/error-message.js";
import { drawToolOutputInline } from "../lib/issue-body.js";
import { pinId } from "../lib/mise-pins.js";
import { calendarDay, dayAfter, daysSince } from "../lib/withdrawal-date.js";
import { normalizeVersion } from "../semver/bump.js";
import { selectLatestVersion } from "../semver/latest.js";
import { type FetchJson, type PinRef, releaseDates, routeOf } from "./published.js";
import type { Windows } from "./rules.js";

type Release = { readonly version: string; readonly at: Date };
type Result =
  | { readonly kind: "excluded" | "current" }
  | { readonly kind: "unresolved"; readonly reason: string }
  | {
      readonly kind: "update";
      readonly latest: Release;
      readonly eligible: Release | null;
      readonly days: number;
    };

/**
 * 正規化済みの安定版を比較する。
 *
 * @param current - 比較の基準となる版
 * @param candidate - 候補の版
 * @returns 候補が基準より新しければ true
 */
function newer(current: string, candidate: string): boolean {
  return (
    current !== candidate &&
    selectLatestVersion([`v${current}`, `v${candidate}`]) === `v${candidate}`
  );
}

/**
 * 固定版に対して上流の最新版と冷却期間を満たす最新の更新候補を調べる。
 *
 * @param pin - backend 付きのキーと固定版
 * @param windows - 配布経路ごとの冷却日数
 * @param now - 全 pin に共通の判定時刻
 * @param fetchJson - JSON を取得する関数
 * @returns 調査結果。上流を確認できないときは理由を含む
 */
export async function inspectPin(
  pin: PinRef,
  windows: Windows,
  now: Date,
  fetchJson: FetchJson,
): Promise<Result> {
  const route = routeOf(pin.key);
  if (route.kind === "excluded") return { kind: "excluded" };
  if (route.kind === "none") return { kind: "unresolved", reason: "未対応の backend です" };
  const current = normalizeVersion(pin.version);
  if (current === null) return { kind: "unresolved", reason: "固定版が X.Y.Z 形式ではありません" };

  const days = windows[route.channel];
  try {
    const dates = await releaseDates(pin.key, route.channel, fetchJson);
    let latest: Release | null = null;
    let eligible: Release | null = null;
    for (const [version, at] of dates) {
      if (!latest || newer(latest.version, version)) latest = { version, at };
      if (daysSince(at, now) >= days && newer(eligible?.version ?? current, version)) {
        eligible = { version, at };
      }
    }
    if (!latest) return { kind: "unresolved", reason: "安定版が見つかりません" };
    if (latest.version === current) return { kind: "current" };
    if (newer(latest.version, current)) {
      return { kind: "unresolved", reason: `上流の最新版 ${latest.version} が固定版より古いです` };
    }
    return { kind: "update", latest, eligible, days };
  } catch (error) {
    return { kind: "unresolved", reason: errorMessage(error) };
  }
}

/**
 * 更新候補があれば、未確認のツールが残っていても通知する。
 *
 * @param ready - 冷却期間を満たす更新候補の件数
 * @param unresolved - 調査できなかった件数
 * @returns 候補があれば open、候補がなければ未確認の有無に応じて keep または closed
 */
function issueState(ready: number, unresolved: number) {
  if (ready > 0) return "open";
  return unresolved > 0 ? "keep" : "closed";
}

/**
 * 更新候補のレポートと通知先の issue の状態を決める。
 *
 * @param rows - 調査した全 pin とその結果
 * @param windows - 調査に使った冷却日数
 * @param now - 調査に使った判定時刻
 * @returns Markdown 本文、issue の指定状態、未確認の件数
 * @throws 調査した pin が無いとき
 */
export function outdatedReport(
  rows: readonly { pin: PinRef; result: Result }[],
  windows: Windows,
  now: Date,
) {
  if (rows.length === 0) throw new Error("調査する pin がありません");
  const ready: string[] = [];
  const waiting: string[] = [];
  const unresolved: string[] = [];
  const current: string[] = [];
  const excluded: string[] = [];
  for (const { pin, result } of rows) {
    const label = drawToolOutputInline(pinId(pin));
    switch (result.kind) {
      case "update": {
        const { eligible, latest, days } = result;
        if (eligible) {
          ready.push(`${label} → \`${eligible.version}\` (公開 ${calendarDay(eligible.at)})`);
        }
        if (latest.version !== eligible?.version) {
          waiting.push(
            `${label} → \`${latest.version}\` (公開 ${calendarDay(latest.at)}、${dayAfter(latest.at, days)} に期間満了)`,
          );
        }
        break;
      }
      case "unresolved":
        unresolved.push(`${label} ${drawToolOutputInline(result.reason)}`);
        break;
      case "current":
        current.push(label);
        break;
      case "excluded":
        excluded.push(label);
        break;
    }
  }
  const lines = [
    `mise.toml の ${rows.length} 件を ${calendarDay(now)} に確認しました。日付は日本時間です。`,
    `冷却期間は GitHub Releases が ${windows["github-release"]} 日、レジストリが ${windows.registry} 日です。`,
    "同じツールに更新できる版と冷却期間中の最新版があれば、両方に載せています。",
    "更新前に `make tools-cooldown-outdated` で再確認し、`/tools-upgrade` で適用する版を選んでください。",
  ];
  for (const [title, items] of Object.entries({
    今すぐ上げられる: ready,
    窓待ち: waiting,
    上流を確かめられない: unresolved,
    既に最新: current,
    "対象外 (言語ランタイム)": excluded,
  })) {
    lines.push("", `## ${title} (${items.length} 件)`);
    if (items.length > 0) lines.push("", ...items.map((item) => `- ${item}`));
  }
  const state = issueState(ready.length, unresolved.length);
  return { body: lines.join("\n"), state, unresolved: unresolved.length };
}
