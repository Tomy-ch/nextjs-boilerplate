// 基準画像の置き場を用意するときの判定。GitHub への照会と対話は index.ts が持ち、
// ここは受け取った値だけで決まることを担う。

/**
 * 置き場の既定名を作る接尾辞。
 *
 * @remarks
 * テンプレートから作った側の名前置換に追随するよう、親の名前から導きます。
 *
 * `images` まで含めるのは、**`.gitmodules` で置き場のパスと URL が隣り合わせに並ぶ**ためです。
 * 配線先は `baseline/images` なので、名前を揃えると 2 行が同じものを指していると読めます。
 */
const NAME_SUFFIX = "-baseline-images";

/**
 * 書き込みができる権限。
 *
 * @remarks
 * 足りない権限で進むと、置き場を作った後に push だけが失敗して原因が遠くなります。ここは
 * **許可する側を列挙**します。GitHub が権限を増やしたとき、既定で「書ける」側へ倒れないためです。
 */
export const WRITABLE_PERMISSIONS: readonly string[] = ["ADMIN", "MAINTAIN", "WRITE"];

/** 指定できる公開範囲。`internal` は組織のみ有効だが、可否は GitHub 側が判定する。 */
export const VISIBILITIES: readonly string[] = ["public", "private", "internal"];

/**
 * 公開範囲の既定。
 *
 * @remarks
 * 基準画像は画面の見た目そのものなので、公開側へ倒れる既定は取れません。親に合わせると、
 * 公開のテンプレートから作った非公開プロジェクトが黙って画面を公開します。
 *
 * 代償として、**置き場が非公開だと fork からの PR で `vrt` が落ちます**。fork の PR には
 * secrets が渡らず、App のトークンを取れないためです。公開のまま運用するリポジトリは、
 * ここで `public` を選んでください。
 */
export const DEFAULT_VISIBILITY = "private";

/**
 * `owner/repo` を owner と repo に割る。
 *
 * @param repository - `owner/repo` の形の参照
 * @returns owner と repo の名前
 * @throws `owner/repo` の形でないとき
 */
export function splitRepository(repository: string): { owner: string; name: string } {
  const [, owner, name] = /^([^/\s]+)\/([^/\s]+)$/.exec(repository) ?? [];
  if (owner === undefined || name === undefined) {
    throw new Error(`owner/repo の形ではありません: ${JSON.stringify(repository)}`);
  }
  return { owner, name };
}

/**
 * 親リポジトリから置き場の既定名を導く。
 *
 * @param parentRepository - 親リポジトリの `owner/repo`
 * @returns 置き場の既定のリポジトリ名
 * @throws 親が `owner/repo` の形でないとき
 */
export function defaultImagesName(parentRepository: string): string {
  return `${splitRepository(parentRepository).name}${NAME_SUFFIX}`;
}

/**
 * 置き場の `owner/repo` を組み立てる。置き場は親と同じ owner の下に作る。
 *
 * @param parentRepository - 親リポジトリの `owner/repo`
 * @param name - 置き場のリポジトリ名（owner は含めない）
 * @returns 置き場の `owner/repo`
 * @throws 名前が空のとき、名前に owner を含むとき、親が `owner/repo` の形でないとき
 */
export function targetRepository(parentRepository: string, name: string): string {
  const trimmed = name.trim();
  if (trimmed === "") {
    throw new Error("リポジトリ名が空です。");
  }
  if (trimmed.includes("/")) {
    throw new Error(
      `リポジトリ名に owner は含めません: ${JSON.stringify(trimmed)}（既存を使う場合は最初の問いへ入力してください）`,
    );
  }
  return `${splitRepository(parentRepository).owner}/${trimmed}`;
}

/**
 * 既存の置き場へ書き込めることを確かめる。
 *
 * @param repository - 置き場の `owner/repo`
 * @param permission - `gh` が返した、そのリポジトリへの権限
 * @throws 書き込める権限でないとき（何が足りないかを文言に載せる）
 */
export function assertWritable(repository: string, permission: string): void {
  if (!WRITABLE_PERMISSIONS.includes(permission)) {
    throw new Error(
      `${repository} への書き込み権限がありません（現在: ${permission || "不明"}）。`,
    );
  }
}

/**
 * 公開範囲を `gh repo create` へ渡せる形へ揃える。`gh` が返す大文字の形も受ける。
 *
 * @param value - 入力または `gh` が返した公開範囲
 * @returns 小文字の公開範囲
 * @throws {@link VISIBILITIES} のいずれでもないとき
 */
export function normalizeVisibility(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (!VISIBILITIES.includes(normalized)) {
    throw new Error(
      `公開範囲は ${VISIBILITIES.join(" / ")} のいずれかです（入力: ${JSON.stringify(value)}）。`,
    );
  }
  return normalized;
}

/**
 * サブモジュールへ書く URL。
 *
 * @remarks
 * HTTPS を使うのは、CI とテンプレートから作った側が鍵の配置なしに読めるためです。撮り直しの push は
 * GitHub App のトークンを `http.extraheader` へ載せて通します。
 *
 * @param repository - 置き場の `owner/repo`
 * @returns HTTPS の clone URL
 */
export function cloneUrl(repository: string): string {
  return `https://github.com/${repository}.git`;
}

/**
 * 置き場へ置く README を組み立てる。
 *
 * @remarks
 * 差し込み漏れがあれば投げます。埋まらないまま push すると、置き場の README に `{{...}}` が
 * 残ったまま誰も直しません。
 *
 * @param template - README のテンプレート
 * @param values - 差し込む置き場の名前と親リポジトリ
 * @returns 差し込み済みの README
 * @throws 差し込めない `{{...}}` が残るとき
 */
export function renderReadme(
  template: string,
  values: { repositoryName: string; parentRepository: string },
): string {
  const rendered = template
    .replaceAll("{{REPO_NAME}}", values.repositoryName)
    .replaceAll("{{PARENT_REPO}}", values.parentRepository);

  const leftover = /\{\{[^{}]+\}\}/.exec(rendered);
  if (leftover !== null) {
    throw new Error(`README のテンプレートに差し込めない箇所があります: ${leftover[0]}`);
  }
  return rendered;
}

/**
 * 端末へ入力された `.pem` のパスを実際のパスへ均す。
 *
 * @remarks
 * 端末へファイルをドラッグすると、空白を `\ ` で逃がした形や引用符で囲まれた形が入ります。
 * `~` も展開します（シェルではなくこのプロセスが受け取るので、そのままでは開けません）。
 *
 * @param input - 端末へ入力されたパス
 * @param homeDirectory - `~` を展開する先
 * @returns 開けるパス
 * @throws 空のとき
 */
export function normalizeKeyPath(input: string, homeDirectory: string): string {
  const unquoted = input.trim().replace(/^(['"])(.*)\1$/, "$2");
  const unescaped = unquoted.replace(/\\(.)/g, "$1").trim();

  if (unescaped === "") {
    throw new Error("秘密鍵 (.pem) のパスを入力してください。");
  }
  return unescaped === "~" || unescaped.startsWith("~/")
    ? `${homeDirectory}${unescaped.slice(1)}`
    : unescaped;
}

/**
 * 秘密鍵の中身に見えるか。
 *
 * @remarks
 * パスを取り違えたまま secret を設定すると、失敗するのは数日後の撮り直しです。中身を全部
 * 読まずに先頭だけ見るのは、鍵をこのプロセスの記憶へ載せないためです。
 *
 * @param head - ファイルの先頭部分
 * @returns PEM の秘密鍵の見出しで始まれば真
 */
export function looksLikePrivateKey(head: string): boolean {
  return /^-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(head.trimStart());
}

/**
 * 空の回答を既定値へ落とす。
 *
 * @param answer - 対話の回答
 * @param fallback - 空のときに使う既定値
 * @returns 前後の空白を除いた回答。空なら既定値
 */
export function withDefault(answer: string, fallback: string): string {
  const trimmed = answer.trim();
  return trimmed === "" ? fallback : trimmed;
}

/**
 * 確認の回答が肯定か。`y` / `yes`（大小を区別しない）だけを真とし、空欄を含む他はすべて偽。
 *
 * @param answer - 確認の回答
 * @returns 肯定なら真
 */
export function isAffirmative(answer: string): boolean {
  return ["y", "yes"].includes(answer.trim().toLowerCase());
}

/**
 * App ID を取り出す。ラベルごと貼り付けられても拾う。
 *
 * @remarks
 * slug から引かないのは、`GET /apps/{slug}` が**公開されている App しか返さない**ためです。
 * この App は installation を 2 リポジトリに絞る前提で非公開に作るので、その経路は必ず 404 に
 * なります。ID を引ける他の API はいずれも App 自身の鍵で署名した JWT を要求するため、
 * 鍵を登録する前の時点では使えません。
 *
 * 番号は App の General ページに出ているので、控える手間は URL を控えるのと変わりません。
 *
 * @param input - 入力された App ID（`App ID:` のラベル付きでもよい）
 * @returns 数字だけの App ID
 * @throws 数字の App ID として読めないとき
 */
export function parseAppId(input: string): string {
  const appId = /^(?:App ID[:：]?\s*)?(\d+)$/.exec(input.trim())?.[1];

  if (appId === undefined) {
    throw new Error(
      `App ID（General ページに出ている数字）を入力してください（受け取った値: ${JSON.stringify(input)}）`,
    );
  }
  return appId;
}
