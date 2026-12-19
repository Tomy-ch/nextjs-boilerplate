import fs from "node:fs";
import path from "node:path";
import { ROOT_DIR } from "./runtime.js";

/**
 * リポジトリ相対のパスを絶対パスにする。
 *
 * @param relativePath - リポジトリ相対のパス
 * @returns 絶対パス
 */
export function toAbsolutePath(relativePath: string): string {
  return path.join(ROOT_DIR, relativePath);
}

/**
 * 絶対パスをリポジトリ相対のパスにする。
 *
 * @param filePath - 絶対パス
 * @returns リポジトリ相対のパス
 */
export function toRelativePath(filePath: string): string {
  return path.relative(ROOT_DIR, filePath);
}

/**
 * ファイルを UTF-8 として読む。UTF-8 として往復できないファイルは読み込みを断る。
 *
 * @remarks
 * 不正なバイトは decode で U+FFFD へ潰れ、書き戻すと元に戻せない。置換の対象から外し、
 * 標準エラーへ知らせる。
 *
 * @param filePath - 読むファイルの絶対パス
 * @returns 中身。UTF-8 として往復できなければ `null`
 * @throws ファイルを読めないとき
 */
export function readUtf8File(filePath: string): string | null {
  const buffer = fs.readFileSync(filePath);
  const content = buffer.toString("utf8");

  if (!Buffer.from(content, "utf8").equals(buffer)) {
    console.error(`⚠️  UTF-8 として読めないためスキップしました: ${toRelativePath(filePath)}`);
    return null;
  }

  return content;
}

/**
 * 読み取れたときだけ中身を返す。対象が無い場合も `null` になる。
 *
 * @param filePath - 読むファイルの絶対パス
 * @returns 中身。読めないか UTF-8 として扱えなければ `null`
 */
function readExistingUtf8File(filePath: string): string | null {
  try {
    return readUtf8File(filePath);
  } catch {
    return null;
  }
}

/**
 * リポジトリ相対のパスで指したファイルを書き換える。
 *
 * @param relativePath - リポジトリ相対のパス
 * @param transformer - 中身を受け取り、書き換え後の中身を返す。`null` なら書き換えない
 * @param dryRun - 真なら書き込まない
 * @returns 書き換えた（dry-run では書き換える）ファイルの相対パス。変化が無ければ `null`
 */
export function updateFile(
  relativePath: string,
  transformer: (content: string) => string | null,
  dryRun: boolean,
): string | null {
  return updateAbsoluteFile(toAbsolutePath(relativePath), transformer, dryRun);
}

/**
 * 絶対パスで指したファイルを書き換える。
 *
 * @param filePath - ファイルの絶対パス
 * @param transformer - 中身を受け取り、書き換え後の中身を返す。`null` なら書き換えない
 * @param dryRun - 真なら書き込まない
 * @returns 書き換えた（dry-run では書き換える）ファイルの相対パス。読めないか変化が無ければ `null`
 */
export function updateAbsoluteFile(
  filePath: string,
  transformer: (content: string) => string | null,
  dryRun: boolean,
): string | null {
  // 存在を先に確かめない。確かめてから読むまでの間に消えうるため、読めたかどうかそのものを
  // 判定にする。読めなかったことと UTF-8 として扱えないことは、どちらも「置換しない」で同じ。
  const original = readExistingUtf8File(filePath);

  if (original === null) {
    return null;
  }

  const updated = transformer(original);

  if (updated === null || updated === original) {
    return null;
  }

  if (!dryRun) {
    fs.writeFileSync(filePath, updated);
  }

  return toRelativePath(filePath);
}

/**
 * リポジトリ相対のパスで指したファイルやディレクトリを消す。
 *
 * @param relativePath - リポジトリ相対のパス
 * @param dryRun - 真なら消さない
 * @returns 消した（dry-run では消す）パス。存在しなければ `null`
 */
export function removeTarget(relativePath: string, dryRun: boolean): string | null {
  const absolutePath = toAbsolutePath(relativePath);

  if (!fs.existsSync(absolutePath)) {
    return null;
  }

  if (!dryRun) {
    fs.rmSync(absolutePath, { recursive: true, force: true });
  }

  return relativePath;
}

type ListOptions = {
  excludedDirectories?: Set<string>;
  shouldIncludeFile?: (filePath: string) => boolean;
};

/**
 * ディレクトリの下のファイルを再帰的に集める。
 *
 * @param dirPath - 起点のディレクトリの絶対パス
 * @param options - 降りないディレクトリ名と、拾うファイルの条件
 * @param files - 集めた結果を積む配列
 * @returns 集めたファイルの絶対パス（`files` そのもの）
 */
export function listFilesRecursive(
  dirPath: string,
  options: ListOptions = {},
  files: string[] = [],
): string[] {
  const excludedDirectories = options.excludedDirectories ?? new Set<string>();
  const shouldIncludeFile = options.shouldIncludeFile ?? (() => true);
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });

  for (const entry of entries) {
    const entryPath = path.join(dirPath, entry.name);

    if (entry.isDirectory()) {
      if (excludedDirectories.has(entry.name)) {
        continue;
      }

      listFilesRecursive(entryPath, options, files);
      continue;
    }

    if (entry.isFile() && shouldIncludeFile(entryPath)) {
      files.push(entryPath);
    }
  }

  return files;
}

/**
 * ディレクトリ直下のファイルを、名前順に並べて返す。
 *
 * @param relativeDir - リポジトリ相対のディレクトリ
 * @param predicate - ファイル名で拾うかを決める条件
 * @returns 拾ったファイルの絶対パス
 */
export function listChildFiles(
  relativeDir: string,
  predicate: (fileName: string) => boolean = () => true,
): string[] {
  const dirPath = toAbsolutePath(relativeDir);

  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && predicate(entry.name))
    .map((entry) => path.join(dirPath, entry.name))
    .sort((a, b) => a.localeCompare(b));
}

/**
 * 文字列の中に部分文字列が現れる回数を数える（重ならない出現のみ）。
 *
 * @param content - 数える対象の文字列
 * @param target - 数える部分文字列
 * @returns 現れた回数
 */
export function countOccurrences(content: string, target: string): number {
  return content.split(target).length - 1;
}
