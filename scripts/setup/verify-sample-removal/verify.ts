// サンプル破棄の「過不足なし」を判定する規則。入口（./index.ts）はスナップショットの読み込み・
// git / make / grep の起動・終了コードだけを担う。
//
// このモジュールは検証成功後、入口と一緒に消える（理由は selfDestructTargets）。

/** サンプル破棄を起動する make ターゲット。`.mk` のマーカー除去で消えるべきもの。 */
const SAMPLE_MAKE_TARGET = "setup-remove-sample";

export const DELETION_STATUS_ARGS = [
  "status",
  "--porcelain=v1",
  "-z",
  "--no-renames",
  "--untracked-files=no",
];

/**
 * 残留サンプル参照を洗い出す shell コマンド。ヒット無しでも非 0 で落ちないようにする。
 *
 * @remarks
 * 語彙を import ではなく引数で受け取る理由は `sample-manifest.ts` の `DANGLING_PATTERN` が
 * 持ちます —— 検証が走る時点で、そのモジュール自体が消えています。
 *
 * @param danglingPattern - manifest が宣言した題材の語彙
 * @returns 実行する shell コマンド
 */
export function buildDanglingCommand(danglingPattern: string): string {
  return `grep -rniE '${danglingPattern}' src/ mocks/ --include='*.ts' --include='*.tsx' || true`;
}

/**
 * remove-sample が書き出したスナップショットから、削除と置き直しの登録を取り出す。
 *
 * @param json - スナップショットの中身
 * @returns 削除の登録・置き直しの登録・開始前の削除パス・残留を探す語彙
 * @throws JSON として読めない場合は `SyntaxError`。`registeredPaths` が配列でない・空、または
 * `danglingPattern` が文字列でない・空の場合は `Error`。`restoredPaths` が配列として読めない
 * 場合、または `preexistingDeletedPaths` が文字列配列でない場合は `TypeError`。
 */
export function parseSnapshot(json: string): {
  registeredPaths: string[];
  restoredPaths: string[];
  preexistingDeletedPaths: string[];
  danglingPattern: string;
} {
  const parsed = JSON.parse(json) as {
    registeredPaths?: unknown;
    restoredPaths?: unknown;
    preexistingDeletedPaths?: unknown;
    danglingPattern?: unknown;
  };

  if (!Array.isArray(parsed.registeredPaths) || parsed.registeredPaths.length === 0) {
    throw new Error("スナップショットの registeredPaths が空です");
  }

  // 空を許すのは registeredPaths と違い、置き直しが 0 件でも破棄そのものは成立するためである。
  // 配列でないものは書き出しの欠落なので落とす。
  if (!Array.isArray(parsed.restoredPaths)) {
    throw new TypeError("スナップショットの restoredPaths が配列として読めません");
  }

  const preexistingDeletedPaths = parsed.preexistingDeletedPaths;
  if (
    !Array.isArray(preexistingDeletedPaths) ||
    !preexistingDeletedPaths.every((path) => typeof path === "string")
  ) {
    throw new TypeError("スナップショットの preexistingDeletedPaths がパスの配列として読めません");
  }

  if (typeof parsed.danglingPattern !== "string" || parsed.danglingPattern === "") {
    throw new Error("スナップショットの danglingPattern が空です");
  }

  return {
    registeredPaths: parsed.registeredPaths as string[],
    restoredPaths: parsed.restoredPaths as string[],
    preexistingDeletedPaths,
    danglingPattern: parsed.danglingPattern,
  };
}

/**
 * `git status --porcelain=v1 -z --no-renames --untracked-files=no` の出力から削除エントリの相対パスを取り出す。
 *
 * @param porcelain - `git status --porcelain=v1 -z --no-renames --untracked-files=no` の出力
 * @returns 削除されたパス
 */
export function parseDeletedPaths(porcelain: string): string[] {
  return porcelain
    .split("\0")
    .filter((line) => line.length > 3 && (line.startsWith("D") || line[1] === "D"))
    .map((line) => line.slice(3));
}

/**
 * 不足検出: 登録パスがまだ残っていれば「消えていない」。
 *
 * @param registeredPaths - 削除を登録したパス
 * @param pathExists - リポジトリルート相対のパスに実体があるか
 * @returns 残っている登録パスごとの失敗メッセージ
 */
export function findUnremovedPaths(
  registeredPaths: readonly string[],
  pathExists: (relativePath: string) => boolean,
): string[] {
  return registeredPaths
    .filter((relativePath) => pathExists(relativePath))
    .map((relativePath) => `未削除の登録パス: ${relativePath}`);
}

/**
 * 不足検出: 置き直すはずのファイルが無ければ「置き直していない」。
 *
 * @remarks
 * 削除と違い、置き直しの失敗は**残る木に穴が開く**形で現れます。穴は build では見えず
 * （route が 1 つ減るだけ）、開いてはじめて 404 として出るので、ここで見ます。
 *
 * @param restoredPaths - 置き直しを登録したパス
 * @param pathExists - リポジトリルート相対のパスに実体があるか
 * @returns 置き直されていないパスごとの失敗メッセージ
 */
export function findMissingRestorations(
  restoredPaths: readonly string[],
  pathExists: (relativePath: string) => boolean,
): string[] {
  return restoredPaths
    .filter((relativePath) => !pathExists(relativePath))
    .map((relativePath) => `置き直されていないパス: ${relativePath}`);
}

/**
 * 過剰検出: 登録パスに含まれない削除は想定外（サンプル以外を巻き込んでいる）。
 *
 * @param registeredPaths - 削除を登録したパス
 * @param deletedPaths - git が削除として報告したパス
 * @returns 登録外の削除ごとの失敗メッセージ
 */
export function findUnregisteredDeletions(
  registeredPaths: readonly string[],
  deletedPaths: readonly string[],
): string[] {
  const isRegistered = (deletedPath: string): boolean =>
    registeredPaths.some(
      (registered) => deletedPath === registered || deletedPath.startsWith(`${registered}/`),
    );

  return deletedPaths
    .filter((deletedPath) => !isRegistered(deletedPath))
    .map((deletedPath) => `登録外の削除を検出: ${deletedPath}`);
}

/**
 * 破棄の道具自身の make ターゲットが `.mk` のマーカー除去で消えていることを確認する。
 *
 * @param makeHelpOutput - `make help` の出力
 * @returns ターゲットが残っていれば失敗メッセージ 1 件、無ければ空
 */
export function findLeftoverMakeTarget(makeHelpOutput: string): string[] {
  return makeHelpOutput.includes(SAMPLE_MAKE_TARGET)
    ? [`make ターゲット ${SAMPLE_MAKE_TARGET} が残っています`]
    : [];
}

/**
 * 残留サンプル参照の grep 結果を失敗メッセージへ変換する。
 *
 * @param danglingHits - grep の出力
 * @returns ヒットがあれば失敗メッセージ 1 件、無ければ空
 */
export function findDanglingReferences(danglingHits: string): string[] {
  const hits = danglingHits.trim();

  return hits === "" ? [] : [`残留サンプル参照:\n${hits}`];
}

/** 検証に要る入力一式。すべて入口が集めて渡す。 */
export type VerificationInput = {
  registeredPaths: readonly string[];
  restoredPaths: readonly string[];
  pathExists: (relativePath: string) => boolean;
  gitStatusPorcelain: string;
  preexistingDeletedPaths: readonly string[];
  makeHelpOutput: string;
  danglingHits: string;
};

/**
 * 5 種の検査をすべて走らせ、失敗メッセージを 1 本の配列にまとめる。
 *
 * @param input - 入口が集めた検証の入力
 * @returns すべての失敗メッセージ。成功なら空
 */
export function collectFailures(input: VerificationInput): string[] {
  const preexisting = new Set(input.preexistingDeletedPaths);
  return [
    ...findUnremovedPaths(input.registeredPaths, input.pathExists),
    ...findMissingRestorations(input.restoredPaths, input.pathExists),
    ...findUnregisteredDeletions(
      input.registeredPaths,
      parseDeletedPaths(input.gitStatusPorcelain).filter((path) => !preexisting.has(path)),
    ),
    ...findLeftoverMakeTarget(input.makeHelpOutput),
    ...findDanglingReferences(input.danglingHits),
  ];
}

/**
 * 検証成功後に消す対象を返す。
 *
 * @remarks
 * このツールは破棄の最終地点なので、自身のディレクトリごと消えます。ファイルを 1 本ずつ挙げて
 * いると、判定モジュールやそのテストを足したときに列挙から漏れ、消えたはずの検証ツールの一部
 * だけが利用者のリポジトリへ居座ります。スナップショットは別の場所にあるため別に挙げます。
 *
 * @param selfDir - 検証ツールのディレクトリ
 * @param snapshotPath - スナップショットのパス
 * @returns 消す対象
 */
export function selfDestructTargets(selfDir: string, snapshotPath: string): string[] {
  return [snapshotPath, selfDir];
}
