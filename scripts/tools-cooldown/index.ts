#!/usr/bin/env node

// mise.toml の pin の検査と更新候補の報告。判定は rules.ts と outdated.ts、使い方は
// [README](./README.md) が持つ。
//
//   pnpm exec tsx scripts/tools-cooldown check --release-days N --registry-days N
//       TOOLS_COOLDOWN_BASE の時点から動いた pin だけを見る（PR のゲート）
//   pnpm exec tsx scripts/tools-cooldown audit --release-days N --registry-days N
//       全 pin を見る（週次の棚卸し）
//   pnpm exec tsx scripts/tools-cooldown outdated --release-days N --registry-days N
//       上流の更新候補を Markdown で報告する
//
// base は引数ではなく環境 TOOLS_COOLDOWN_BASE から受ける。ブランチ名はシェルのメタ文字を含みうる
// ので、呼ぶ側の make が recipe 行へ展開しない（.makefiles/README.md）。
//
// 終了コード: 検査が成立しなければ 2、成立した検査に違反があれば 1。
// 窓の対象外の pin も棚卸しに載せ、不要な免除が付いていれば違反として数える。
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";

import { parseOptions } from "../lib/cli-options.js";
import { errorMessage } from "../lib/error-message.js";
import { formatOutputLines } from "../lib/github-output.js";
import { MISE_FILE, type MisePin, pinId, readPins } from "../lib/mise-pins.js";
import { inspectPin, outdatedReport } from "./outdated.js";
import { type FetchJson, publishedAt, type Route, routeOf } from "./published.js";
import { addedPins, type Judgement, judgePin, type Lookup, parseWindows } from "./rules.js";

const USAGE = "usage: tools-cooldown <check|audit|outdated> --release-days N --registry-days N";

/** 検査が成立していない状態。違反（1）と分けるのは、0 件を「違反なし」へ寄せないため。 */
const BROKEN = 2;

const FETCH_TIMEOUT_MS = 30_000;

/** 同時に公開日時を確認する pin の上限。 */
const FETCH_CONCURRENCY = 4;

const MARK: Record<Judgement["verdict"], string> = {
  clear: "✅",
  exempt: "⚠️",
  excluded: "➖",
  violation: "❌",
  unresolved: "❌",
};

/** 判定する pin と、その backend の扱い。 */
type Subject = {
  readonly pin: MisePin;
  readonly route: Route;
};

/**
 * JSON を返す HTTP GET。GitHub API に限り、設定済みの token を添える。
 *
 * @param url - 取得する URL
 * @returns 状態コードと、成功したときの本文（失敗なら null）
 */
const fetchJson: FetchJson = async (url) => {
  const headers = new Headers({ Accept: "application/json" });
  const token = process.env["GITHUB_TOKEN"];

  if (url.startsWith("https://api.github.com/") && token !== undefined && token !== "") {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

  return { status: response.status, body: response.ok ? await response.json() : null };
};

/**
 * 失敗の文言を標準エラーへ出す。
 *
 * @param message - 出す文言
 */
function printError(message: string): void {
  console.error(`❌ ${message}`);
}

/**
 * 失敗の文言を出して終了する。
 *
 * @param message - 出す文言
 * @param code - 終了コード
 */
function abort(message: string, code: number): never {
  printError(message);
  process.exit(code);
}

/**
 * base 時点の mise.toml の pin を読む。読めなければ検査は成立しない —— 差分が空のまま通る。
 *
 * @param base - 比較する git ref
 * @param root - リポジトリのルート
 * @returns base 時点の pin
 */
function basePins(base: string, root: string): readonly MisePin[] {
  let text: string;
  try {
    text = execFileSync("git", ["show", `${base}:${MISE_FILE}`], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    abort(
      `${base} の ${MISE_FILE} を読めません（base を取得できていない可能性）: ${errorMessage(error)}`,
      BROKEN,
    );
  }

  try {
    return readPins(text);
  } catch (error) {
    abort(`${base} の ${MISE_FILE} を読めません: ${errorMessage(error)}`, BROKEN);
  }
}

/**
 * 窓を当てる経路を持つ pin だけ公開日時を引く。
 *
 * @returns 取得の結果。窓を当てる経路を持たなければ null
 */
async function lookup({ pin, route }: Subject): Promise<Lookup | null> {
  if (route.kind !== "channel") return null;

  try {
    return { kind: "published", at: await publishedAt(pin, fetchJson) };
  } catch (error) {
    return { kind: "failed", reason: errorMessage(error) };
  }
}

/**
 * 同時数を絞って全件を引く。
 *
 * @typeParam T - 調査対象の型
 * @typeParam R - 1 件の結果の型
 * @param subjects - 調査対象
 * @param resolve - 1 件の取得処理
 * @returns 取得の結果（subjects と同じ順）
 */
async function lookupAll<T, R>(
  subjects: readonly T[],
  resolve: (subject: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];

  for (let start = 0; start < subjects.length; start += FETCH_CONCURRENCY) {
    const batch = subjects.slice(start, start + FETCH_CONCURRENCY);

    results.push(...(await Promise.all(batch.map(resolve))));
  }

  return results;
}

/** pin の冷却期間を検査するか、上流の更新候補を報告する。 */
async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);

  if (command !== "check" && command !== "audit" && command !== "outdated") {
    abort(USAGE, 1);
  }

  let options: ReadonlyMap<string, string>;
  try {
    options = parseOptions(rest);
  } catch (error) {
    abort(`${errorMessage(error)}\n${USAGE}`, 1);
  }

  const windows = parseWindows(options);
  const root = process.cwd();

  let current: readonly MisePin[];
  try {
    current = readPins(readFileSync(path.join(root, MISE_FILE), "utf8"));
  } catch (error) {
    abort(
      `${MISE_FILE} を読めません（リポジトリルートで実行してください）: ${errorMessage(error)}`,
      BROKEN,
    );
  }

  if (command === "outdated") {
    const now = new Date();
    const rows = await lookupAll(current, async (pin) => ({
      pin,
      result: await inspectPin(pin, windows, now, fetchJson),
    }));
    const report = outdatedReport(rows, windows, now);
    console.log(report.body);
    const output = process.env["GITHUB_OUTPUT"];
    if (output) {
      appendFileSync(output, formatOutputLines([`state=${report.state}`]));
    }
    if (report.unresolved > 0) process.exitCode = BROKEN;
    return;
  }

  let targets: readonly MisePin[] = current;

  if (command === "check") {
    const base = process.env["TOOLS_COOLDOWN_BASE"];

    if (base === undefined || base === "") {
      abort(
        "TOOLS_COOLDOWN_BASE に比較する git ref を渡してください（無いと差分を取れません）",
        BROKEN,
      );
    }

    targets = addedPins(basePins(base, root), current);

    if (targets.length === 0) {
      console.log(`✅ ${base} から動いた pin はありません`);

      return;
    }

    console.log(`— ${base} から動いた pin ${targets.length} 件を検査します`);
  } else {
    console.log(`— ${MISE_FILE} の pin ${targets.length} 件を棚卸しします`);
  }

  console.log(
    `  窓: GitHub Releases ${windows["github-release"]} 日 / レジストリ ${windows.registry} 日`,
  );

  const subjects = targets.map((pin): Subject => ({ pin, route: routeOf(pin.key) }));
  const lookups = await lookupAll(subjects, lookup);
  const now = new Date();

  const judgements = subjects.map(({ pin, route }, index) =>
    judgePin(pin, route, lookups[index] ?? null, windows, now),
  );

  for (const { pin, verdict, message } of judgements) {
    console.log(`  ${MARK[verdict]} ${pinId(pin)}: ${message}`);
  }

  /** その判定になった pin の数を数える。 */
  const count = (verdict: Judgement["verdict"]): number =>
    judgements.filter((judgement) => judgement.verdict === verdict).length;
  const violations = count("violation");
  const unresolved = count("unresolved");
  const excluded = count("excluded");

  if (unresolved > 0) {
    abort(`${unresolved} 件の pin の公開日時を引けず、検査が成立していません`, BROKEN);
  }

  if (violations > 0) {
    abort(`${violations} 件の pin が冷却期間を満たしていません`, 1);
  }

  console.log(
    excluded > 0
      ? `✅ 窓の対象の pin が冷却期間を満たしています（言語ランタイム ${excluded} 件は対象外）`
      : "✅ 全 pin が冷却期間を満たしています",
  );
}

main().catch((error: unknown) => {
  abort(`tools-cooldown: ${errorMessage(error)}`, BROKEN);
});
