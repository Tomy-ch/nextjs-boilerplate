#!/usr/bin/env node

// SAST が読むルール集合を、固定した commit から取り出して置く。
//
// `make sast` はこれを先に呼び、`--config tmp/opengrep-rules` を読む。レジストリ（semgrep.dev）
// は引かない（理由は [workflows の README](../../.github/workflows/README.md#do-not-pull-sast-rules-from-a-registry)）。
//
// 2 つの mode を持つ。既定は取得と照合で、`--resolve` は commit を上げた人がロックファイルを
// 書き直すためのもの（digest を写さない理由は manifest.ts の `RULES_LOCK_FILE`）。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { readLock, writeLock } from "../lib/pin-lockfile.js";
import { ruleSetDigest } from "./digest.js";
import { pinKey, readPin } from "./lock.js";
import { RULES_DIR, RULES_LOCK_FILE, RULES_LOCK_FORMAT, RULES_REPO } from "./manifest.js";
import { selectRuleMembers } from "./selection.js";

/** 使い方を出す。 */
function printUsage(): void {
  console.log(
    [
      "使い方: pnpm exec tsx scripts/opengrep-rules [--resolve [--commit <sha>]]",
      "",
      `  ${RULES_LOCK_FILE} が固定する commit から SAST のルールを ${RULES_DIR} へ取り出す。`,
      "  取り出した集合の digest をロックファイルと照合し、違えば何も置かずに落ちる。",
      "",
      "  --resolve         取り出した digest をロックファイルへ書き直す",
      "  --commit <sha>    --resolve と併せて、固定する commit を差し替える",
    ].join("\n"),
  );
}

/** 固定した commit からルールを取り出して照合し、置くか固定し直す。 */
function main(): void {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printUsage();
    return;
  }
  const resolving = args.includes("--resolve");

  const root = process.cwd();
  const lockFile = path.join(root, RULES_LOCK_FILE);
  const target = path.join(root, RULES_DIR);

  const commit = commitArgument(args) ?? readPin(readLock(lockFile, RULES_LOCK_FORMAT)).commit;
  const pinned = resolving ? null : readPin(readLock(lockFile, RULES_LOCK_FORMAT)).digest;

  // 既に固定どおりのものが置いてあれば何もしない。CI は毎回取りに行くが、手元で `make sast` を
  // 繰り返すときに毎回 1 MB を落とさせない。
  if (pinned !== null && fs.existsSync(target) && digestOf(target) === pinned) {
    console.log(`✅ ${RULES_DIR} は ${RULES_REPO}@${commit.slice(0, 7)} で固定済みです`);
    return;
  }

  // 追跡しない置き場なので、複製したてのツリーには存在しない。CI は毎回そこから始まる。
  const scratch = path.join(root, "tmp");
  fs.mkdirSync(scratch, { recursive: true });

  const work = fs.mkdtempSync(path.join(scratch, "opengrep-rules-"));
  try {
    const archive = path.join(work, "rules.tar.gz");
    download(archive, commit);

    const members = selectRuleMembers(listMembers(archive));
    if (members.length === 0) {
      throw new Error(
        `${RULES_REPO}@${commit} から取り出すルールが 1 件もありません（置き場の構成が変わった可能性があります）`,
      );
    }

    const staged = path.join(work, "rules");
    fs.mkdirSync(staged, { recursive: true });
    extract(archive, staged, members, work);

    const digest = digestOf(staged);
    if (pinned === null) {
      writeLock(lockFile, new Map([[pinKey(commit), digest]]), RULES_LOCK_FORMAT);
      console.log(`✅ ルール ${members.length} 件を ${RULES_LOCK_FILE} へ固定しました`);
      console.log(`   ${pinKey(commit)} = ${digest}`);
      return;
    }
    // 固定した中身と違うものを置かない。**置いてから照合すると、落ちた後のツリーに
    // 照合できなかったルールが残り、次の実行が「固定済み」と読む。**
    if (digest !== pinned) {
      throw new Error(
        [
          `取り出したルールが ${RULES_LOCK_FILE} の固定と一致しません（${RULES_REPO}@${commit}）`,
          `  宣言: ${pinned}`,
          `  実際: ${digest}`,
          "  commit を上げたなら --resolve で固定し直してください。",
        ].join("\n"),
      );
    }

    fs.rmSync(target, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.renameSync(staged, target);
    console.log(`✅ ルール ${members.length} 件を ${RULES_DIR} へ置きました`);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/**
 * `--commit <sha>` を読む。
 *
 * @param args - コマンドライン引数
 * @returns 指定された commit。指定が無ければ null
 * @throws 値が 40 桁の小文字 16 進でないとき
 */
function commitArgument(args: readonly string[]): string | null {
  const at = args.indexOf("--commit");
  if (at === -1) return null;
  const value = args[at + 1];
  if (value === undefined || !/^[0-9a-f]{40}$/.test(value)) {
    throw new Error("--commit には 40 桁の小文字 16 進を渡します");
  }
  return value;
}

/**
 * 固定した commit のアーカイブを取得する。
 *
 * @param archive - 保存先のパス
 * @param commit - 取得する commit
 */
function download(archive: string, commit: string): void {
  // --fail-with-body: 404 の本文をアーカイブとして保存しない。
  execFileSync(
    "curl",
    [
      "--fail-with-body",
      "-sSL",
      "--retry",
      "5",
      "--retry-all-errors",
      "-o",
      archive,
      `https://codeload.github.com/${RULES_REPO}/tar.gz/${commit}`,
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
}

/**
 * アーカイブのメンバー一覧を返す。
 *
 * @param archive - アーカイブのパス
 * @returns メンバーのパス
 */
function listMembers(archive: string): string[] {
  return execFileSync("tar", ["-tzf", archive], { encoding: "utf8" })
    .split("\n")
    .filter((line) => line !== "");
}

/**
 * 選んだメンバーだけを名指しで取り出す。
 *
 * @remarks
 * `--files-from` は GNU tar と bsdtar の双方が持つので、ランナー（GNU）と macOS（bsd）で
 * 書き分けずに済む。
 *
 * @param archive - アーカイブのパス
 * @param into - 展開先
 * @param members - 取り出すメンバー
 * @param work - 一覧を書く作業ディレクトリ
 */
function extract(archive: string, into: string, members: readonly string[], work: string): void {
  const list = path.join(work, "members.txt");
  fs.writeFileSync(list, `${members.join("\n")}\n`);
  execFileSync("tar", ["-xzf", archive, "-C", into, "--strip-components=1", "-T", list], {
    stdio: ["ignore", "ignore", "inherit"],
  });
}

/**
 * ディレクトリに置いたルール集合の digest を求める。
 *
 * @param dir - ルールを置いたディレクトリ
 * @returns ルール集合の digest
 */
function digestOf(dir: string): string {
  return ruleSetDigest(
    walk(dir).map((absolute) => ({
      path: path.relative(dir, absolute).split(path.sep).join("/"),
      content: fs.readFileSync(absolute, "utf8"),
    })),
  );
}

/**
 * ディレクトリ配下のファイルを再帰的に集める。
 *
 * @param dir - 起点のディレクトリ
 * @returns ファイルの絶対パス
 */
function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(absolute) : [absolute];
  });
}

try {
  main();
} catch (e) {
  console.error(`❌ ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
