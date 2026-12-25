/**
 * クラスタのスキルの共通の本文を、宣言したハッシュと照らす判定。
 *
 * @remarks
 * ファイルの読み取りと報告は入口が担います。
 */

import { createHash } from "node:crypto";

import { isMirror } from "../lib/mirror.js";

import { splitFrontmatter } from "./document-structure.js";

/** 共通の本文の検査で見つけた違反 1 件。 */
export type SharedBodyFinding = {
  file: string;
  message: string;
};

/** 共通の本文のパスとハッシュを宣言するファイル（リポジトリ相対パス）。 */
export const SHARED_DECLARATION = ".agents/cluster/core.toml";

const SHARED_PATH = /^\.claude\/skills\/cluster-(?:bootstrap|lead|worker)\/(?:.+\/)?([^/]+\.md)$/;
const SKILL_ENTRY = /^\.claude\/skills\/[^/]+\/SKILL\.md$/;
const DECLARATION_LINE = /^"([^"\\]+)"\s*=\s*"([0-9a-f]{64})"$/;

/**
 * ファイルが、クラスタのスキルの共通の本文かを判定する。
 *
 * @remarks
 * `local.md` と `local-` で始まる名前は、このリポジトリに固有の文書なので数えません。
 *
 * @param file - リポジトリ相対パス
 * @returns 共通の本文なら true。ミラーは false
 */
export function isSharedBody(file: string): boolean {
  const name = SHARED_PATH.exec(file)?.[1];
  return name !== undefined && !isMirror(file) && name !== "local.md" && !name.startsWith("local-");
}

/**
 * 共通の本文の SHA-256 を求める。
 *
 * @remarks
 * 同じ本文を持つほかのリポジトリも同じ求め方をします。ここだけ変えると一致しなくなります。
 * 改行は LF に揃え、`SKILL.md` だけは frontmatter を除きます。
 *
 * @param file - リポジトリ相対パス
 * @param content - ファイルの内容
 * @returns 小文字の 16 進 64 桁
 */
export function hashSharedBody(file: string, content: string): string {
  const text = content.replaceAll("\r\n", "\n");
  const frontmatter = SKILL_ENTRY.test(file) ? splitFrontmatter(text) : null;
  const body = frontmatter === null ? text : text.split("\n").slice(frontmatter.endLine).join("\n");
  return createHash("sha256").update(body, "utf8").digest("hex");
}

/**
 * 宣言ファイルから、パスとハッシュの対応を読み取る。
 *
 * @param content - 宣言ファイルの内容
 * @returns パスからハッシュへの対応。必ず 1 件以上を持つ
 * @throws 決めた形でない行、同じパスの 2 回目の宣言、宣言が 0 件のとき
 */
export function parseSharedDeclaration(content: string): Map<string, string> {
  const declared = new Map<string, string>();
  for (const [i, raw] of content.split("\n").entries()) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const [, file, hash] = DECLARATION_LINE.exec(line) ?? [];
    if (file === undefined || hash === undefined) {
      throw new Error(
        `${i + 1} 行目が "パス" = "SHA-256（小文字の 16 進 64 桁）" の形ではありません`,
      );
    }
    if (declared.has(file)) throw new Error(`${i + 1} 行目の ${file} は 2 回目の宣言です`);
    declared.set(file, hash);
  }
  if (declared.size === 0) throw new Error("共通の本文の宣言が 1 件もありません");
  return declared;
}

/**
 * 共通の本文と宣言を両側から突き合わせる。
 *
 * @remarks
 * 本文が 1 件も無いときは、何も照らしていないので違反にします。
 *
 * @param hashes - 見つけた本文のパスから、いまのハッシュへの対応
 * @param declared - 宣言したパスからハッシュへの対応
 * @returns 見つけた違反。すべて一致すれば空
 */
export function checkSharedBodies(
  hashes: ReadonlyMap<string, string>,
  declared: ReadonlyMap<string, string>,
): SharedBodyFinding[] {
  if (hashes.size === 0) {
    return [{ file: SHARED_DECLARATION, message: "共通の本文が 1 件も見つかりません" }];
  }
  const findings: SharedBodyFinding[] = [];
  for (const [file, hash] of hashes) {
    const expected = declared.get(file);
    if (expected === undefined) {
      findings.push({
        file,
        message: `共通の本文なのに ${SHARED_DECLARATION} に宣言がありません。固有の文書は名前を local- で始めてください`,
      });
    } else if (expected !== hash) {
      findings.push({
        file,
        message: `共通の本文が宣言と違います（いまのハッシュ ${hash}）。ここでは直さず、元の本文に戻してください`,
      });
    }
  }
  for (const file of declared.keys()) {
    if (!hashes.has(file)) {
      findings.push({ file: SHARED_DECLARATION, message: `宣言した ${file} がありません` });
    }
  }
  return findings;
}
