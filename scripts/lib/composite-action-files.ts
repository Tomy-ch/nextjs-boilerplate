// composite action の定義ファイルの列挙。`.github/actions/**` を走査する検査が複数あり、
// 対象の決め方（走査するディレクトリ・定義ファイル名・入れ子の扱い）はそのすべてで同一で
// なければならないため、ここが唯一の正となる。
import fs from "node:fs";
import path from "node:path";

export const COMPOSITE_ACTION_DIR = ".github/actions";
const ACTION_FILENAMES: ReadonlySet<string> = new Set(["action.yml", "action.yaml"]);

/**
 * ディレクトリ以下の composite action の定義ファイルを集める。
 *
 * @remarks
 * composite action は `uses: ./.github/actions/<group>/<name>` のように入れ子に置けるため
 * 走査は再帰する。1 階層で打ち切ると入れ子の定義が検査されないまま通る。
 *
 * @param dir - 走査を始めるディレクトリ
 * @param out - 見つけた定義ファイルのパスを積む先
 * @throws ディレクトリが不在以外の理由で読めないとき
 */
export function collectActionDefinitions(dir: string, out: string[]): void {
  for (const entry of readDirOrEmpty(dir)) {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectActionDefinitions(target, out);
    } else if (entry.isFile() && ACTION_FILENAMES.has(entry.name)) {
      out.push(target);
    }
  }
}

/**
 * ディレクトリの中身を読む。不在なら空として扱う。
 *
 * @remarks
 * composite action を持たないリポジトリがあるため、不在は空とする。それ以外の読み取り失敗は
 * 握り潰さず呼び出し元へ投げる。
 *
 * @param dir - 読むディレクトリ
 * @returns ディレクトリの項目。不在なら空の並び
 * @throws `ENOENT` 以外の理由で読めないとき
 */
export function readDirOrEmpty(dir: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}
