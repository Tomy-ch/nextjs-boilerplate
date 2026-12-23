import { parseObservation } from "./observation.js";
import { issueNumberFrom } from "./remote.js";

export const FAILURE_STAGES = [
  "dependency",
  "launch",
  "location",
  "lock",
  "index-read",
  "index-corrupt",
  "lookup",
  "prepare",
  "attempt-write",
  "create",
  "create-rejected",
  "index-write",
] as const;

export type FailureStage = (typeof FAILURE_STAGES)[number];

export type DeliveryFailure = {
  readonly stage: FailureStage;
  readonly at: number;
};

export type IssueMatches = {
  readonly numbers: ReadonlyMap<string, ReadonlySet<number>>;
  readonly conflicts: ReadonlySet<string>;
};

export type DeliveryAction =
  | { readonly kind: "recover"; readonly issue: number }
  | { readonly kind: "hold" }
  | { readonly kind: "create" };

const WINDOW_ID = /^w\d+(?:-[a-z0-9]+)?$/;

/**
 * 照合キーとファイル名に使える打刻の窓 ID か調べる。
 * @param value - 窓の識別子
 * @returns 有効な ID なら真
 */
export function isWindowId(value: string): boolean {
  return WINDOW_ID.test(value);
}

type IssueScan = {
  readonly numbers: Map<string, Set<number>>;
  readonly conflicts: Set<string>;
  readonly observed: Map<number, string>;
};

/**
 * Issue 1 件の窓 ID を照合し、番号の取り違えや矛盾を保留対象に記録する。
 * @param row - Issues API の一覧行
 * @param scan - ページ間で引き継ぐ照合結果
 * @throws Issue の行を検証できない場合
 */
function recordIssueMatch(row: unknown, scan: IssueScan): void {
  if (typeof row !== "object" || row === null) {
    throw new SyntaxError("Issue 一覧の行が不正です");
  }
  if ("pull_request" in row) return;

  const number: unknown = Reflect.get(row, "number");
  const title: unknown = Reflect.get(row, "title");
  const body: unknown = Reflect.get(row, "body");
  if (
    typeof number !== "number" ||
    !Number.isSafeInteger(number) ||
    number < 1 ||
    typeof title !== "string" ||
    (body !== null && typeof body !== "string")
  ) {
    throw new SyntaxError("Issue 一覧の行が不正です");
  }

  const titleId = /^\[feedback\] 開発の窓 (w\d+(?:-[a-z0-9]+)?)(?:（\d{4}-\d{2}-\d{2}）)?$/.exec(
    title,
  )?.[1];
  const bodyId = typeof body === "string" ? parseObservation(body)?.windowId : undefined;
  const { numbers, conflicts, observed } = scan;
  if (titleId !== undefined && bodyId !== undefined && titleId !== bodyId) {
    conflicts.add(titleId);
    conflicts.add(bodyId);
    return;
  }

  const id = bodyId ?? titleId;
  if (id === undefined || !isWindowId(id)) return;
  const previous = observed.get(number);
  if (previous !== undefined && previous !== id) {
    conflicts.add(previous);
    conflicts.add(id);
  }
  observed.set(number, id);
  const issues = numbers.get(id) ?? new Set<number>();
  issues.add(number);
  numbers.set(id, issues);
}

/**
 * GitHub の全ページ応答を、窓 ID と Issue 番号の対応へ変換する。
 * @param pages - ページ単位の GitHub Issues API 応答
 * @returns 完全一致する Issue 番号と、対応が矛盾する窓 ID
 * @throws 一覧の形式が不正で、未送出かどうかを判定できないとき
 */
export function parseIssuePages(pages: Iterable<unknown>): IssueMatches {
  const scan: IssueScan = { numbers: new Map(), conflicts: new Set(), observed: new Map() };
  let fetched = false;

  for (const page of pages) {
    fetched = true;
    if (!Array.isArray(page)) throw new SyntaxError("Issue のページが不正です");
    for (const row of page) recordIssueMatch(row, scan);
  }

  if (!fetched) throw new SyntaxError("Issue 一覧が不正です");
  return { numbers: scan.numbers, conflicts: scan.conflicts };
}

/**
 * 送出を復元、保留、作成のいずれかに振り分ける。
 * @param id - 対象の窓 ID
 * @param matches - 窓 ID で照合した既存 Issue
 * @param requiresConfirmation - 既存 Issue が見つからない場合に確認が必要か
 * @returns 窓ごとの送出判断
 */
export function deliveryAction(
  id: string,
  matches: IssueMatches,
  requiresConfirmation: boolean,
): DeliveryAction {
  const numbers = matches.numbers.get(id);
  if (matches.conflicts.has(id) || (numbers !== undefined && numbers.size > 1)) {
    return { kind: "hold" };
  }
  const issue = numbers?.values().next().value;
  if (issue !== undefined) return { kind: "recover", issue };
  return { kind: requiresConfirmation ? "hold" : "create" };
}

/**
 * 診断へ表示できる時刻と固定分類だけを読む。
 * @param raw - ローカルに記録された失敗
 * @returns 妥当な失敗情報。未知の形式なら undefined
 */
export function parseFailure(raw: string): DeliveryFailure | undefined {
  const [epoch, label, extra] = raw.trim().split(" ");
  const at = Number(epoch);
  const stage = FAILURE_STAGES.find((candidate) => candidate === label);
  if (stage === undefined || extra !== undefined || !Number.isSafeInteger(at) || at < 1) {
    return undefined;
  }
  return { stage, at };
}

/**
 * GitHub の HTTP 応答から作成結果を確定できるか調べる。
 * @param response - ヘッダー付きの Issue 作成応答
 * @param slug - 作成先のオーナーとリポジトリ
 * @returns 作成済み、確定した拒否、または結果不明
 */
export function parseCreateResponse(
  response: string,
  slug: string,
):
  | { readonly kind: "created"; readonly issue: number }
  | { readonly kind: "rejected" | "unknown" } {
  const header = /^(?:HTTP\/\d(?:\.\d)? )(\d{3})[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n/.exec(
    response,
  );
  if (header === null) return { kind: "unknown" };
  const status = Number(header[1]);
  if ([400, 401, 403, 404, 410, 422, 429].includes(status)) return { kind: "rejected" };
  if (status !== 201) return { kind: "unknown" };
  try {
    const body: { html_url?: unknown } | null = JSON.parse(response.slice(header[0].length));
    if (typeof body?.html_url !== "string") return { kind: "unknown" };
    return { kind: "created", issue: issueNumberFrom(body.html_url, slug) };
  } catch {
    return { kind: "unknown" };
  }
}
