#!/usr/bin/env node

// `.claude/**` の指示と `AGENTS.md` を検査し、`parity.ts` で `.codex/**` の定義名との対応を調べる。
// 対訳の構造の検査だけは、追跡されている全 `*.ja.md` に及ぶ。
// markdownlint は体裁しか見ず、書いてある内容が実態と合っているかは見ない。
// スキル定義はエージェントの挙動を決める指示書であり、腐った参照はそのまま誤った手順の実行につながる。
//
// 検査は Makefile のターゲット一覧・ファイルシステム・見出し抽出から導出できる
// ものだけに限る（判断を含めない）。node の標準ライブラリのみに依存する。
// 1 件でも違反があれば非 0 で終了する。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { isMirror } from "../lib/mirror.js";
import { isOutsideRoot } from "../lib/path-containment.js";

import {
  eachLineOutsideFence,
  extractHeadings,
  parseFrontmatterKeys,
  splitFrontmatter,
} from "./document-structure.js";
import { checkParity, checkSkillEntryPoints, PARITY_EXCEPTIONS } from "./parity.js";
import {
  expandBraces,
  isTooComplex,
  placeholderToRegExp,
  scanInlineCode,
  WILDCARD_RE,
} from "./reference-pattern.js";
import {
  checkSharedBodies,
  hashSharedBody,
  isSharedBody,
  parseSharedDeclaration,
  SHARED_DECLARATION,
} from "./shared-bodies.js";
import { translationPairsOf } from "./translation-pairs.js";

type Finding = {
  file: string;
  line: number;
  rule: string;
  message: string;
};

type MakeTargets = {
  exact: Set<string>;
  patterns: RegExp[];
};

const REPO_ROOT = process.cwd();
const CLAUDE_DIR = ".claude";
const SKILLS_DIR = path.join(CLAUDE_DIR, "skills");
const AGENTS_DIR = path.join(CLAUDE_DIR, "agents");
const CODEX_SKILLS_DIR = path.join(".codex", "skills");
const CODEX_AGENTS_DIR = path.join(".codex", "agents");

// ファイル索引・参照検査から外すディレクトリ（VCS 内部 / 外部依存 / 生成物 / 実行時成果物）。
const EXCLUDE_DIRS = new Set([".git", "node_modules", ".next", "tmp", "graphify-out"]);

// 同じく外す、リポジトリ相対パスの先頭一致。worktree は別ブランチの作業ツリーなので、
// 実在しても「このブランチのソース」ではない。索引にも直接の fs 参照にも通すと、
// このブランチに無いファイルへの参照が実在すると判定され、しかもその可否が
// 作業マシンにどの worktree が生きているかで変わる。
const EXCLUDE_PREFIXES: string[] = [path.join(CLAUDE_DIR, "worktrees")];

/**
 * 索引と参照検査から外す先頭一致に当たるか。
 *
 * @param rel - リポジトリ相対パス
 * @returns {@link EXCLUDE_PREFIXES} のどれかと一致するか、その配下なら true
 */
function isExcludedPrefix(rel: string): boolean {
  return EXCLUDE_PREFIXES.some((p) => rel === p || rel.startsWith(`${p}${path.sep}`));
}

// 参照検査の対象外にする先頭セグメント。tmp/ と graphify-out/ の配下は実行時に生成されるため、
// 静的なファイルシステム検査では存在しないのが正常。生成済みの環境でだけ検査が通ることを避けるため、
// 実在するかどうかに関わらず対象外にする。`.git` は VCS の内部で、散文が指す先になり得ない。
const PATH_ROOT_DENY = new Set(["tmp", ".git", "graphify-out"]);

// 追跡していない生成物のうち、参照先として名指しされるもの。portal の成果物は `docs/` の内側にあり、
// `docs/` 自体は検査したいので PATH_ROOT_DENY（先頭セグメント）では表せない。
//
// 配下ではなく**この 2 つだけ**を完全一致で許すのは、`guides/` の中身が manifest の `dst` から一意に
// 決まる決定的な集合だからである。前方一致で配下ごと許すと、`guides/` を指す綴り違いや改名後の
// 陳腐化した参照が恒久的に検出されなくなる（`tmp/` のように中身が不定形な出力とはここが違う）。
const GENERATED_ARTIFACT_PATHS = new Set(["docs/portal/guides", "docs/portal/docs.json"]);

// 意図的に実在しない参照（仮定の例示・任意配置）を抑止するための行内ディレクティブ。
const IGNORE_DIRECTIVE = "<!-- skill-lint-ignore -->";

// 検査する 1 行の長さの上限。行の内容も書き手が自由に決められ、正規表現の照合は行長に対して
// 二次時間まで落ちる。md-lint は PR ごとに走るため（公開リポジトリなら fork からの PR でも）、
// 極端に長い 1 行は CI と pre-commit を止める手段になる。上限超過は検査を飛ばさず違反として
// 報告する（黙って通すと「長く書けば検査を外せる」抜け道になる）。
const MAX_LINE_LENGTH = 4096;

/**
 * この検査が見ていない腐り方。
 *
 * @remarks
 * **緑は「同期済み」ではない。**ここが見ているのは形（frontmatter の鍵、対訳の見出し列の 1:1、
 * Claude/Codex の定義名、参照するパスと make ターゲットの実在）であって、中身ではありません。黙って通すと、**形が
 * 揃っているだけの対訳と、通るはずの無い手順が「検査済み」として並びます**。
 *
 * 撤去条件は、その形を機械で見られるようになった時点。見られないなら、ここに残す。
 */
const UNCHECKED = [
  "対訳が canonical と同じことを言っているか（見出しの列は 1:1 でも、中身は乖離しうる）",
  "Claude と Codex の手順・意味が一致するか（名前の対応だけを検査）",
  "本文の手順が実際に通るか",
  "消えた節や見出しを指したままの参照",
];

const findings: Finding[] = [];

/**
 * 違反を 1 件記録する。
 *
 * @param file - 違反のあるリポジトリ相対パス
 * @param line - 行番号（1 始まり）
 * @param rule - 規則の名前
 * @param message - 報告の文言
 */
function report(file: string, line: number, rule: string, message: string): void {
  findings.push({ file, line, rule, message });
}

// ---------------------------------------------------------------------------
// 共通ユーティリティ
// ---------------------------------------------------------------------------

/**
 * リポジトリ相対パスのファイルを UTF-8 で読む。
 *
 * @param rel - リポジトリ相対パス
 * @returns ファイルの本文
 * @throws ファイルを読めないとき
 */
function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

/**
 * リポジトリ相対パスの直下にあるディレクトリ名を並べる。
 *
 * @param rel - リポジトリ相対パス
 * @returns ディレクトリ名の昇順の並び。パスが無ければ空
 */
function listDirs(rel: string): string[] {
  const abs = path.join(REPO_ROOT, rel);
  if (!fs.existsSync(abs)) return [];
  return fs
    .readdirSync(abs, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

/**
 * REPO_ROOT 配下の全エントリ（ファイル + ディレクトリ）をリポジトリ相対パスで索引化する。
 *
 * @remarks
 * glob / プレースホルダを含む参照は実パス解決ができないため、この索引に対する正規表現照合で判定する。
 * {@link EXCLUDE_DIRS} に当たるディレクトリは、そのディレクトリ自身は載せ、中身は辿らない。
 *
 * @returns リポジトリ相対パスの並び
 */
function buildEntryIndex(): string[] {
  const entries: string[] = [];
  /**
   * ディレクトリを辿って索引へ足す。
   *
   * @param dir - 辿る絶対パス
   */
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const rel = path.relative(REPO_ROOT, abs);
      if (isExcludedPrefix(rel)) continue;
      entries.push(rel);
      if (entry.isDirectory()) {
        if (EXCLUDE_DIRS.has(entry.name)) continue;
        walk(abs);
      }
    }
  };
  walk(REPO_ROOT);
  return entries;
}

// ---------------------------------------------------------------------------
// frontmatter
// ---------------------------------------------------------------------------

/**
 * スキルが宣言する利用の型。
 *
 * @remarks
 * 判定は呼出回数ではなく型に対して行います。
 * 型を持たないスキルは「呼ばれなかった」を根拠に退役させられる側へ落ちるため、宣言を必須にします。
 * 宣言はスキル自身が持ちます —— 別ファイルの台帳に置くと、スキルが増えた日に台帳だけが古くなります。
 */
const USAGE_CLASSES = new Set(["frequent", "situational", "lifecycle", "automatic", "safety"]);

/**
 * `description` に許す文字数の上限。
 *
 * @remarks
 * **本文と違い、`description` は起動していないスキルのぶんまで毎ターン読み込まれます。**
 * 全スキルと全エージェント定義のぶんが常に前置きとして載るため、1 件の冗長さが
 * リポジトリ全体の固定費になります。
 * 上限は「いつ呼ぶか / いつ呼ばないか / 何で引くか」を書ける量として置いたもので、
 * 手順・判断基準・設計論は本文が持ちます —— そちらは起動したときだけ読まれます。
 */
const DESCRIPTION_MAX_CHARS = 800;

/**
 * frontmatter を検査する。
 *
 * @remarks
 * `name` / `description` の必須、`description` の文字数上限（{@link DESCRIPTION_MAX_CHARS}）、
 * `name` と配置名（ディレクトリ名 / ファイル名）の一致、`requireUsageClass` のときは `usage-class` の宣言と
 * その値を見る。`requireUsageClass` はスキルにだけ立てる（エージェント定義は利用の型を持たない）。
 *
 * @param rel - 検査するファイルのリポジトリ相対パス
 * @param content - ファイルの本文
 * @param expectedName - 配置から決まる名前
 */
function checkFrontmatter(
  rel: string,
  content: string,
  expectedName: string,
  { requireUsageClass = false }: { requireUsageClass?: boolean } = {},
): void {
  const fm = splitFrontmatter(content);
  if (!fm) {
    report(rel, 1, "frontmatter", "frontmatter (`---` で囲まれたブロック) がありません");
    return;
  }
  const keys = parseFrontmatterKeys(fm.lines);
  for (const required of ["name", "description"]) {
    if (!keys.has(required) || keys.get(required) === "") {
      report(rel, 1, "frontmatter", `frontmatter に \`${required}\` がありません（または空です）`);
    }
  }
  const description = keys.get("description");
  if (description !== undefined && description.length > DESCRIPTION_MAX_CHARS) {
    report(
      rel,
      1,
      "description-length",
      `\`description\` が ${description.length} 文字で上限 ${DESCRIPTION_MAX_CHARS} を超えています（手順・判断基準・設計論は本文へ移す）`,
    );
  }
  const name = keys.get("name");
  if (name !== undefined && name !== "" && name !== expectedName) {
    report(
      rel,
      1,
      "frontmatter",
      `frontmatter の \`name: ${name}\` が配置名 \`${expectedName}\` と一致しません`,
    );
  }
  if (requireUsageClass) {
    const usageClass = keys.get("usage-class");
    if (usageClass === undefined || usageClass === "") {
      report(
        rel,
        1,
        "frontmatter",
        `frontmatter に \`usage-class\` がありません（${[...USAGE_CLASSES].join(" / ")} のいずれか）`,
      );
    } else if (!USAGE_CLASSES.has(usageClass)) {
      report(
        rel,
        1,
        "frontmatter",
        `\`usage-class: ${usageClass}\` は宣言できる型ではありません（${[...USAGE_CLASSES].join(" / ")}）`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 対訳ペア
// ---------------------------------------------------------------------------

/**
 * 対訳（`<name>.ja.md`）が canonical（`<name>.md`）と 1:1 であることを検査する。
 *
 * @remarks
 * ファイルの有無だけでは節の欠落・ずれを検出できないため、見出しレベル列の一致まで見る。
 *
 * @param canonicalRel - canonical のリポジトリ相対パス
 * @param translationRel - 対訳のリポジトリ相対パス
 * @param frontmatterOwner - frontmatter を canonical 側だけが持つ理由（報告の文言に載る）
 */
function checkTranslationPair(
  canonicalRel: string,
  translationRel: string,
  frontmatterOwner = "スキルとして読み込まれるのは canonical 側だけです",
): void {
  if (!fs.existsSync(path.join(REPO_ROOT, translationRel))) {
    report(
      canonicalRel,
      1,
      "translation",
      `対訳 \`${path.basename(translationRel)}\` がありません`,
    );
    return;
  }
  const translation = readFile(translationRel);

  if (splitFrontmatter(translation)) {
    report(
      translationRel,
      1,
      "translation",
      `対訳に frontmatter があります（${frontmatterOwner}）`,
    );
  }

  const firstLine = translation.split("\n").find((l) => l.trim() !== "") ?? "";
  if (!firstLine.startsWith(">") || !firstLine.includes(path.basename(canonicalRel))) {
    report(
      translationRel,
      1,
      "translation",
      `冒頭に canonical (\`${path.basename(canonicalRel)}\`) を指す翻訳注記（引用行）がありません`,
    );
  }

  const canonicalHeadings = extractHeadings(readFile(canonicalRel));
  const translationHeadings = extractHeadings(translation);
  const max = Math.max(canonicalHeadings.length, translationHeadings.length);
  for (let i = 0; i < max; i++) {
    const en = canonicalHeadings[i];
    const ja = translationHeadings[i];
    if (en && ja && en.level === ja.level) continue;
    const enDesc = en ? `L${en.lineNo} ${"#".repeat(en.level)} ${en.text}` : "（無し）";
    const jaDesc = ja ? `L${ja.lineNo} ${"#".repeat(ja.level)} ${ja.text}` : "（無し）";
    report(
      translationRel,
      ja ? ja.lineNo : 1,
      "translation",
      `見出し構造が canonical とずれています（${i + 1} 番目 / canonical ${canonicalHeadings.length} 見出し・対訳 ${translationHeadings.length} 見出し）\n` +
        `      canonical: ${enDesc}\n` +
        `      対訳:      ${jaDesc}`,
    );
    return;
  }
}

// ---------------------------------------------------------------------------
// 参照: make ターゲット
// ---------------------------------------------------------------------------

// ルートの makefile として通る綴り。処理系依存（`makefile` / `Makefile`）で、macOS は大文字小文字を
// 区別しないため、Linux の CI で初めて読み落とすことがないよう実エントリ名で拾う。
const ROOT_MAKEFILE_NAMES = new Set(["makefile", "Makefile", "GNUmakefile"]);

/**
 * ディレクトリ配下（再帰）にある `.mk` ファイルを集める。
 *
 * @param dir - 辿る絶対パス
 * @returns `.mk` ファイルの絶対パス
 */
function mkFilesUnder(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...mkFilesUnder(abs));
    else if (entry.name.endsWith(".mk")) files.push(abs);
  }
  return files;
}

/**
 * make のターゲットを定義しうるファイル（`.makefiles` 配下の `.mk` とルートの makefile）を集める。
 *
 * @returns 絶対パスの並び
 */
function listMakefiles(): string[] {
  const makefilesDir = path.join(REPO_ROOT, ".makefiles");
  const files = fs.existsSync(makefilesDir) ? mkFilesUnder(makefilesDir) : [];
  for (const name of fs.readdirSync(REPO_ROOT)) {
    if (ROOT_MAKEFILE_NAMES.has(name)) files.push(path.join(REPO_ROOT, name));
  }
  return files;
}

/**
 * Makefile の 1 行が定義するターゲット名を取り出す。
 *
 * @remarks
 * `.PHONY:` は `##` 以降の説明コメントを落とし、ルール行は `:` の左辺を取る（`:=` の代入は除く）。
 *
 * @param line - Makefile の 1 行
 * @returns ターゲット名。レシピ行（タブ始まり）と定義でない行は空
 */
function targetNamesIn(line: string): string[] {
  if (line.startsWith("\t")) return [];
  const phony = /^\.PHONY:(.*)$/.exec(line)?.[1]?.trim();
  if (phony) {
    const commentAt = phony.indexOf("##");
    const names = commentAt < 0 ? phony : phony.slice(0, commentAt);
    return names.trim().split(/\s+/);
  }
  const rule = /^([A-Za-z0-9_%.+/ -]+):(?!=)/.exec(line)?.[1];
  return rule === undefined ? [] : rule.trim().split(/\s+/);
}

/**
 * `%` を含むパターンルールに当てはまるターゲット名の正規表現を作る。
 *
 * @param name - パターンルールの名前
 * @returns 名前全体に一致する正規表現
 */
function patternRuleToRegExp(name: string): RegExp {
  return new RegExp(
    `^${name
      .split("%")
      .map((p) => p.replace(/[.*+^${}()|[\]\\?]/g, "\\$&"))
      .join(".+")}$`,
  );
}

/**
 * ターゲット名を完全一致かパターンとして登録する。
 *
 * @remarks
 * 空名と `.` 始まりの特殊ターゲットは登録しない。
 *
 * @param targets - 登録先
 * @param name - ターゲット名
 */
function addMakeTarget(targets: MakeTargets, name: string): void {
  if (name === "" || name.startsWith(".")) return;
  if (name.includes("%")) {
    targets.patterns.push(patternRuleToRegExp(name));
    return;
  }
  targets.exact.add(name);
}

/**
 * Makefile と `.makefiles` 配下の `.mk` からターゲット名を集める。
 *
 * @returns 完全一致の名前とパターンの組
 */
function collectMakeTargets(): MakeTargets {
  const targets: MakeTargets = { exact: new Set(), patterns: [] };
  for (const file of listMakefiles()) {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      for (const name of targetNamesIn(line)) addMakeTarget(targets, name);
    }
  }
  return targets;
}

const makeTargets = collectMakeTargets();

/**
 * make ターゲットの参照が実在するか。
 *
 * @remarks
 * ブレースで展開した候補はすべて実在する必要がある（実ターゲット名の列挙として読む）。
 *
 * @param target - 参照されたターゲット名
 * @returns 展開した候補がすべて実在するなら true
 */
function makeTargetExists(target: string): boolean {
  return expandBraces(target).every((candidate) => {
    if (makeTargets.exact.has(candidate)) return true;
    if (makeTargets.patterns.some((pattern) => pattern.test(candidate))) return true;
    if (!WILDCARD_RE.test(candidate)) return false;
    // 参照側がプレースホルダ（`tag-<level>` / `branch-*`）の場合は、
    // それに当てはまる実ターゲットが 1 つでもあれば実在と見なす。
    const re = placeholderToRegExp(candidate, { segmentSeparator: false });
    return (
      [...makeTargets.exact].some((t) => re.test(t)) ||
      makeTargets.patterns.some((p) => re.test(p.source.replace(/[$^\\]/g, "")))
    );
  });
}

/**
 * インラインコードの `make ...` からターゲット名を取り出す。
 *
 * @remarks
 * 変数代入（`DRY_RUN=1`）やシェル演算子（`2>&1` / `|`）以降は make の引数ではないため打ち切る。
 *
 * @param span - コードスパンの中身
 * @returns ターゲット名。`make` で始まらなければ空
 */
function extractMakeTargets(span: string): string[] {
  if (!/^make(\s|$)/.test(span)) return [];
  const targets: string[] = [];
  for (const token of span.split(/\s+/).slice(1)) {
    if (token.startsWith("-")) continue;
    if (!/^[A-Za-z0-9_%.<>{},*/-]+$/.test(token)) break;
    targets.push(token);
  }
  return targets;
}

// ---------------------------------------------------------------------------
// 参照: ファイルパス
// ---------------------------------------------------------------------------

const entryIndex = buildEntryIndex();
const rootEntries = new Set(fs.readdirSync(REPO_ROOT).filter((name) => !PATH_ROOT_DENY.has(name)));
const basenameIndex = new Set(entryIndex.map((entry) => path.basename(entry)));

/** ディレクトリを伴わない設定ファイル名（`mise.toml` / `biome.json`）の形。 */
const CONFIG_FILE_RE = /^[.\w][\w.-]*\.(ya?ml|toml|jsonc?)$/;

/**
 * ディレクトリを伴わない設定ファイル名が、リポジトリのどこかに実在するか。
 *
 * @remarks
 * 設定ファイルはリポジトリ内で名前が一意に定まるため、配置を書かずに名前だけで参照されることが多く、
 * SSOT が移動・改名しても本文だけが古い名前で残りやすい。
 *
 * @param name - 参照された設定ファイル名
 * @returns 展開した候補のどれかが索引の basename に当たれば true
 */
function configFileExists(name: string): boolean {
  return expandBraces(name).some((candidate) => {
    if (!WILDCARD_RE.test(candidate)) return basenameIndex.has(candidate);
    const re = placeholderToRegExp(candidate, { segmentSeparator: true });
    return [...basenameIndex].some((base) => re.test(base));
  });
}

/**
 * インラインコードが検査可能なパス参照なら、そのパスを返す。
 *
 * @remarks
 * 相対ファイル名（`SKILL.md` など文脈依存の記述）は解決先が一意に決まらないため対象外にし、
 * 先頭セグメントが実在するルート直下エントリであるものだけを検査する。
 * さらに、パスと同形だが実体がファイルではない記述を次の規則で除外する:
 *
 * - 末尾セグメントに `.` も末尾 `/` も無いもの — モジュール指定子（`next/image`）と区別できない
 * - `...` を含むもの — 「以下同様」を表す省略記法
 * - `<name>` プレースホルダを含むもの — `src/features/<name>/actions.ts` のような表記は
 *   規約上の配置であって、実在ファイルの参照ではない
 * - 未作成のカーネルを指すもの — {@link isUncreatedKernelPath} を参照
 *
 * @param span - コードスパンの中身
 * @returns 検査するリポジトリ相対パス。対象外なら null
 */
function asRepoPath(span: string): string | null {
  let text = span.trim();
  if (text.startsWith("./")) text = text.slice(2);
  if (!text.includes("/")) return null;
  if (/<[^>]*>/.test(text)) return null;
  if (/[\s$\\#?!"'()|`:;@]/.test(text)) return null;
  if (text.includes("...")) return null;
  const isDirRef = text.endsWith("/");
  if (isDirRef) text = text.slice(0, -1);
  if (!rootEntries.has(text.slice(0, text.indexOf("/")))) return null;
  if (!isDirRef && !path.basename(text).includes(".")) return null;
  if (isUncreatedKernelPath(text)) return null;
  return text;
}

/**
 * まだ作られていない `src/` 直下のカーネルを指すパスか。
 *
 * @remarks
 * `src/` 直下のカーネル（`config` / `features` 等）と境界エントリ（`proxy.ts` / `instrumentation.ts`）は、
 * カーネルが作られた時点で実体を持つ。
 * まだ無いものへの参照は「これから置く場所」であって実在ファイルの主張ではないため検査しない。
 * 実体化した時点で配下のパスは自動的に検査対象へ入り、以後は rename / 削除が検出される
 * （= 骨組みの現状を恒久ルールとして焼き込まない）。
 *
 * @param text - リポジトリ相対パス
 * @returns `src/<kernel>` がまだ無いなら true
 */
function isUncreatedKernelPath(text: string): boolean {
  const [top, kernel] = text.split("/");
  if (top !== "src" || kernel === undefined) return false;
  return !fs.existsSync(path.join(REPO_ROOT, top, kernel));
}

/**
 * パス参照が実在するか。
 *
 * @remarks
 * スキルは自身が同梱するファイル（`prompts/verify-arch.md` など）も同じ表記で参照するため、
 * リポジトリルート相対に加えて参照元ファイルのディレクトリ相対でも解決する。
 *
 * @param candidate - 参照されたパス
 * @param fromDir - 参照元ファイルのディレクトリ（リポジトリ相対）
 * @returns 展開した候補のどれかが実在するなら true
 */
function repoPathExists(candidate: string, fromDir: string): boolean {
  const bases = [REPO_ROOT, path.join(REPO_ROOT, fromDir)];
  return expandBraces(candidate).some((text) => {
    if (GENERATED_ARTIFACT_PATHS.has(text)) return true;
    if (!WILDCARD_RE.test(text))
      return bases.some((base) => {
        const abs = path.join(base, text);
        if (isExcludedPrefix(path.relative(REPO_ROOT, abs))) return false;
        return fs.existsSync(abs);
      });
    const re = placeholderToRegExp(text, { segmentSeparator: true });
    return entryIndex.some((entry) => re.test(entry));
  });
}

// ---------------------------------------------------------------------------
// 参照: Markdown リンク
// ---------------------------------------------------------------------------

// 末尾の任意タイトル（`[a](b "title")`）まで含めて 1 つのリンクとして取る。タイトル付きを
// 取りこぼすと、その行のリンクだけ実在検査を素通りする。
const MD_LINK_RE = /\[[^\]]*\]\(\s*([^()\s]+)(?:\s+"[^"]*")?\s*\)/g;

/**
 * リンクターゲットのうち、リポジトリ内のファイルとして解決できるものだけを取り出す。
 *
 * @remarks
 * ページ内アンカー・スキーム付き URL・プロトコル相対 URL・プレースホルダ入りは実パスに解決できない。
 *
 * @param target - リンクの宛先
 * @returns フラグメントを除いたパス。解決できない宛先なら null
 */
function asLinkPath(target: string): string | null {
  if (target.startsWith("#")) return null;
  if (target.startsWith("//")) return null;
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target)) return null;
  // `<...>` で囲む書き方は CommonMark のリンク先エスケープであって、書き手が埋めるプレースホルダ
  // （`docs/<name>/x.md`）とは別物。囲みを外してから中身をプレースホルダとして判定する。
  const unwrapped = /^<[^<>]*>$/.test(target) ? target.slice(1, -1) : target;
  if (/<[^>]*>/.test(unwrapped)) return null;
  const fragmentAt = unwrapped.indexOf("#");
  const withoutFragment = fragmentAt < 0 ? unwrapped : unwrapped.slice(0, fragmentAt);
  return withoutFragment === "" ? null : withoutFragment;
}

/**
 * リンク先が実在するか。
 *
 * @remarks
 * 相対リンクの基準は参照元ファイルのディレクトリ、`/` 始まりはリポジトリルート（GitHub の解決規則）。
 * パス参照と違ってルート相対でも解決を試すことはしない ── リンクは表示時に実際に辿られるため、
 * 解決規則から外れた当たりを実在と見なすと壊れたリンクを通す。
 *
 * @param target - リンクの宛先（フラグメントを除いたもの）
 * @param fromDir - 参照元ファイルのディレクトリ（リポジトリ相対）
 * @returns 実在するなら true。解決結果がリポジトリルートの外へ出た場合は false
 */
function linkPathExists(target: string, fromDir: string): boolean {
  const abs = target.startsWith("/")
    ? path.join(REPO_ROOT, target)
    : path.resolve(REPO_ROOT, fromDir, target);
  if (isOutsideRoot(REPO_ROOT, abs)) return false;
  const rel = path.relative(REPO_ROOT, abs);
  if (isExcludedPrefix(rel)) return false;
  // 実行時の生成先（`PATH_ROOT_DENY`）は実在を問わない。
  const separatorAt = rel.indexOf(path.sep);
  if (PATH_ROOT_DENY.has(separatorAt < 0 ? rel : rel.slice(0, separatorAt))) return true;
  return fs.existsSync(abs);
}

// ---------------------------------------------------------------------------
// 実行
// ---------------------------------------------------------------------------

// 検査している行の位置。報告に使うファイルと行番号、相対参照を解決する基準ディレクトリ。
type Site = { file: string; lineNo: number; fromDir: string };

/**
 * Markdown リンクの宛先が実在するかを検査する。
 *
 * @remarks
 * コードスパンを除いた本文を見る —— コードスパンの中のリンクはリンク記法そのものの例示であり、
 * 実在するファイルを指す主張ではない。
 *
 * @param site - 検査している行の位置
 * @param withoutCode - コードスパンを除いた行
 */
function checkLinkReferences(site: Site, withoutCode: string): void {
  for (const [, href] of withoutCode.matchAll(MD_LINK_RE)) {
    if (href === undefined) continue;
    const target = asLinkPath(href);
    if (target !== null && !linkPathExists(target, site.fromDir)) {
      report(site.file, site.lineNo, "link-ref", `存在しないパスへリンクしています: \`${href}\``);
    }
  }
}

/**
 * インラインコードの `make ...` が指すターゲットが実在するかを検査する。
 *
 * @param site - 検査している行の位置
 * @param span - コードスパンの中身
 */
function checkMakeReferences(site: Site, span: string): void {
  for (const target of extractMakeTargets(span)) {
    if (isTooComplex(target)) {
      report(
        site.file,
        site.lineNo,
        "make-ref",
        `ワイルドカードが多すぎて検査できません: \`make ${target}\``,
      );
      continue;
    }
    if (!makeTargetExists(target)) {
      report(
        site.file,
        site.lineNo,
        "make-ref",
        `存在しない make ターゲットを参照しています: \`make ${target}\``,
      );
    }
  }
}

/**
 * ディレクトリを伴わない設定ファイル名（`mise.toml` など）が実在するかを検査する。
 *
 * @param site - 検査している行の位置
 * @param span - コードスパンの中身
 */
function checkConfigFileReference(site: Site, span: string): void {
  if (CONFIG_FILE_RE.test(span) && !isTooComplex(span) && !configFileExists(span)) {
    report(
      site.file,
      site.lineNo,
      "path-ref",
      `リポジトリに存在しない設定ファイルを参照しています: \`${span}\``,
    );
  }
}

/**
 * インラインコードのパス参照が実在するかを検査する。
 *
 * @remarks
 * パスとして読めないものは設定ファイル名として見る。
 *
 * @param site - 検査している行の位置
 * @param span - コードスパンの中身
 */
function checkPathReference(site: Site, span: string): void {
  const repoPath = asRepoPath(span);
  if (repoPath === null) {
    checkConfigFileReference(site, span);
    return;
  }
  if (isTooComplex(repoPath)) {
    report(
      site.file,
      site.lineNo,
      "path-ref",
      `ワイルドカードが多すぎて検査できません: \`${span}\``,
    );
    return;
  }
  if (!repoPathExists(repoPath, site.fromDir)) {
    report(site.file, site.lineNo, "path-ref", `存在しないパスを参照しています: \`${span}\``);
  }
}

/**
 * 1 行が持つ参照をすべて検査する。
 *
 * @remarks
 * 抑止ディレクティブ付きの行は見ず、上限を超えた行は検査できないこと自体を違反として報告する。
 *
 * @param site - 検査している行の位置
 * @param line - 検査する行
 */
function checkLineReferences(site: Site, line: string): void {
  if (line.includes(IGNORE_DIRECTIVE)) return;
  if (line.length > MAX_LINE_LENGTH) {
    report(
      site.file,
      site.lineNo,
      "line-length",
      `1 行が長すぎて検査できません（${line.length} 文字 / 上限 ${MAX_LINE_LENGTH} 文字）`,
    );
    return;
  }
  const { spans, withoutCode } = scanInlineCode(line);
  checkLinkReferences(site, withoutCode);
  for (const span of spans) {
    checkMakeReferences(site, span);
    checkPathReference(site, span);
  }
}

/**
 * `.claude/**` の Markdown 本文が参照する make ターゲット / ファイルパス / リンク先の実在性を検査する。
 *
 * @remarks
 * frontmatter も対象にする。`description` はスキル選択時にモデルへ渡る要約であり、本文と同じだけ腐る。
 * 抑止ディレクティブ（HTML コメント）は YAML スカラの中では機能しないため、frontmatter で誤検知が
 * 出た場合は記述側を直して回避する。
 *
 * @param rel - 検査するファイルのリポジトリ相対パス
 */
function checkReferences(rel: string): void {
  const content = readFile(rel);
  const fromDir = path.dirname(rel);
  for (const { line, lineNo } of eachLineOutsideFence(content)) {
    checkLineReferences({ file: rel, lineNo, fromDir }, line);
  }
}

/**
 * Claude の設定下にある Markdown を列挙する。
 *
 * @returns 存在する検査対象のリポジトリ相対パス。
 */
function collectClaudeMarkdown(): string[] {
  const out: string[] = [];
  /**
   * 対象ディレクトリ内の Markdown を収集する。
   *
   * @param dir - 走査するディレクトリ。
   */
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const rel = path.relative(REPO_ROOT, abs);
      if (isExcludedPrefix(rel)) continue;
      if (entry.isDirectory()) {
        if (EXCLUDE_DIRS.has(entry.name)) continue;
        walk(abs);
        continue;
      }
      if (entry.name.endsWith(".md")) out.push(rel);
    }
  };
  const abs = path.join(REPO_ROOT, CLAUDE_DIR);
  if (!fs.existsSync(abs)) return [];
  walk(abs);
  return out.sort();
}

/**
 * 共通の本文を読み、宣言と照らした違反を報告する。
 *
 * @remarks
 * 宣言が無い、または読み取れないときも、違反として報告します。
 *
 * @param files - 共通の本文のリポジトリ相対パス
 */
function checkSharedSkillBodies(files: readonly string[]): void {
  const hashes = new Map(files.map((file) => [file, hashSharedBody(file, readFile(file))]));
  try {
    const declared = parseSharedDeclaration(readFile(SHARED_DECLARATION));
    for (const { file, message } of checkSharedBodies(hashes, declared)) {
      report(file, 1, "shared-body", message);
    }
  } catch (error) {
    report(
      SHARED_DECLARATION,
      1,
      "shared-body",
      error instanceof Error ? error.message : `${error}`,
    );
  }
}

const skillDirs = listDirs(SKILLS_DIR);
const inspectAgentAssets = fs.existsSync(path.join(REPO_ROOT, CLAUDE_DIR));
const codexSkillDirs = inspectAgentAssets ? listDirs(CODEX_SKILLS_DIR) : [];
if (inspectAgentAssets) {
  for (const finding of checkParity("skill", skillDirs, codexSkillDirs, PARITY_EXCEPTIONS)) {
    const directory = finding.side === "claude" ? SKILLS_DIR : CODEX_SKILLS_DIR;
    report(path.join(directory, finding.name), 1, "parity", finding.message);
  }
  for (const finding of checkSkillEntryPoints(
    "codex",
    codexSkillDirs,
    (name) =>
      fs
        .statSync(path.join(REPO_ROOT, CODEX_SKILLS_DIR, name, "SKILL.md"), {
          throwIfNoEntry: false,
        })
        ?.isFile() === true,
  )) {
    report(path.join(CODEX_SKILLS_DIR, finding.name), 1, "structure", finding.message);
  }
}
for (const name of skillDirs) {
  const canonicalRel = path.join(SKILLS_DIR, name, "SKILL.md");
  if (!fs.existsSync(path.join(REPO_ROOT, canonicalRel))) {
    report(path.join(SKILLS_DIR, name), 1, "structure", "`SKILL.md` がありません");
    continue;
  }
  checkFrontmatter(canonicalRel, readFile(canonicalRel), name, { requireUsageClass: true });
  checkTranslationPair(canonicalRel, path.join(SKILLS_DIR, name, "SKILL.ja.md"));
}

const agentFiles = fs.existsSync(path.join(REPO_ROOT, AGENTS_DIR))
  ? fs
      .readdirSync(path.join(REPO_ROOT, AGENTS_DIR))
      .filter((name) => name.endsWith(".md") && !isMirror(name))
      .sort()
  : [];
const codexAgentFiles =
  inspectAgentAssets && fs.existsSync(path.join(REPO_ROOT, CODEX_AGENTS_DIR))
    ? fs
        .readdirSync(path.join(REPO_ROOT, CODEX_AGENTS_DIR))
        .filter(
          (name) =>
            name.endsWith(".toml") &&
            fs
              .statSync(path.join(REPO_ROOT, CODEX_AGENTS_DIR, name), { throwIfNoEntry: false })
              ?.isFile() === true,
        )
        .sort()
    : [];
if (inspectAgentAssets) {
  for (const finding of checkParity(
    "agent",
    agentFiles.map((file) => file.replace(/\.md$/, "")),
    codexAgentFiles.map((file) => file.replace(/\.toml$/, "")),
    PARITY_EXCEPTIONS,
  )) {
    const directory = finding.side === "claude" ? AGENTS_DIR : CODEX_AGENTS_DIR;
    report(path.join(directory, finding.name), 1, "parity", finding.message);
  }
}
for (const file of agentFiles) {
  const rel = path.join(AGENTS_DIR, file);
  checkFrontmatter(rel, readFile(rel), file.replace(/\.md$/, ""));
}

// `AGENTS.md` も対訳を持つ。スキル定義と同じく、対訳の欠けもここで落とす。
checkTranslationPair(
  "AGENTS.md",
  "AGENTS.ja.md",
  "エージェントが読み込むのは canonical 側だけです",
);

// それ以外の対訳は、追跡されている `*.ja.md` のうち兄弟の canonical を持つものすべて。ここは
// **在る組**の構造だけを見て、canonical が対訳を持つかどうかは見ない（対訳を必須にするのはスキル定義と
// `AGENTS.md` だけ）。
const pairedTranslations = new Set([
  ...skillDirs.map((name) => path.join(SKILLS_DIR, name, "SKILL.ja.md")),
  "AGENTS.ja.md",
]);
// 追跡されていても作業ツリーから消えたファイルは組に入れない。サンプルの破棄は `git rm` を経ずに
// ディレクトリごと消すので、索引だけを見ると消えた canonical の組を「対訳が無い」と報告する。
const trackedFiles = execFileSync("git", ["ls-files", "-z"], { cwd: REPO_ROOT, encoding: "utf8" })
  .split("\0")
  .filter((file) => file !== "" && fs.existsSync(path.join(REPO_ROOT, file)));
const documentPairs = translationPairsOf(trackedFiles).filter(
  ({ translation }) => !pairedTranslations.has(translation),
);
for (const { canonical, translation } of documentPairs) {
  checkTranslationPair(
    canonical,
    translation,
    "frontmatter を読み書きするのは canonical 側だけです",
  );
}

const markdownFiles = collectClaudeMarkdown();
for (const rel of markdownFiles) checkReferences(rel);

const sharedBodies = markdownFiles.filter(isSharedBody);
if (inspectAgentAssets) checkSharedSkillBodies(sharedBodies);

if (findings.length > 0) {
  console.error(`✘ skill-lint: ${findings.length} 件の違反\n`);
  let current: string | null = null;
  for (const finding of findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)) {
    if (finding.file !== current) {
      if (current !== null) console.error("");
      console.error(`  ${finding.file}`);
      current = finding.file;
    }
    console.error(`    :${finding.line}  [${finding.rule}] ${finding.message}`);
  }
  console.error(
    `\n検査 ${skillDirs.length} スキル / ${agentFiles.length} エージェント / ${documentPairs.length} 対訳 / ${markdownFiles.length} Markdown / ${sharedBodies.length} 共通の本文 中 ${findings.length} 件 NG`,
  );
  console.error(`  未検査: ${UNCHECKED.join(" / ")}`);
  process.exit(1);
}

console.log(
  `✓ skill-lint: ${skillDirs.length} スキル / ${agentFiles.length} エージェント / ${documentPairs.length} 対訳 / ${markdownFiles.length} Markdown / ${sharedBodies.length} 共通の本文 すべて OK`,
);
console.log(`  未検査: ${UNCHECKED.join(" / ")}`);
