// GitHub の綴りから答えを読む判定。読み取りと遣り取りは入口が持ち、ここは受け取った文字列
// だけから答えを出す —— `.git` の remote からの送出先と、`gh` が返した URL からの issue 番号。
//
// **送出先を設定で持たない。**このリポジトリが押している先そのものへ送るのが、
// 「所見は issue トラッカーへ」（[`.agents/README.md`](../../.agents/README.md#closed-loop)）
// が指す唯一の宛先である。別の設定項目で宛先を持つと、**リポジトリと無関係な先へ送れる形**が
// 生まれ、境界の議論がその項目の値に移ってしまう。

/**
 * remote の URL から `owner/repo` を導く。
 *
 * @remarks
 * git が持つ綴りは 1 つではありません —— `https://`、`ssh://`、`git@host:owner/repo` の
 * 3 つを読みます。**GitHub 以外のホストは送出先にしません**。宛先が `.git` に在ることは、
 * それが GitHub であることを意味しないためで、判断できないものを既定へ倒すと
 * 「送ったつもりで届いていない」か「知らない先へ送る」のどちらかになります。
 *
 * @param url - remote の URL
 * @returns `owner/repo`。GitHub 以外か読めない綴りなら null
 */
export function toRepoSlug(url: string): string | null {
  const trimmed = url.trim();

  if (trimmed === "") {
    return null;
  }

  const scp = /^[^@/]+@([^:]+):(.+)$/.exec(trimmed);
  const host = scp?.[1] ?? hostOf(trimmed);
  const rawPath = scp?.[2] ?? pathOf(trimmed);

  if (host === null || rawPath === null || !isGitHub(host)) {
    return null;
  }

  const segments = rawPath
    .replace(/\.git$/, "")
    .split("/")
    .filter((segment) => segment !== "");

  const [owner, repo] = segments;
  if (
    segments.length !== 2 ||
    owner === undefined ||
    repo === undefined ||
    !/^[a-zA-Z0-9-]+$/.test(owner) ||
    !/^[a-zA-Z0-9_.-]+$/.test(repo) ||
    repo === "." ||
    repo === ".."
  ) {
    return null;
  }

  return segments.join("/");
}

/**
 * GitHub のホストか。企業向けの `github.<会社>.com` は別物なので通さない。
 *
 * @param host - ホスト名
 * @returns `github.com` なら真
 */
function isGitHub(host: string): boolean {
  return host.toLowerCase() === "github.com";
}

/**
 * URL のホスト名を取り出す。
 *
 * @param url - 読む URL
 * @returns ホスト名。URL として読めなければ null
 */
function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/**
 * URL のパスを取り出す。
 *
 * @param url - 読む URL
 * @returns パス。URL として読めなければ null
 */
function pathOf(url: string): string | null {
  try {
    return new URL(url).pathname;
  } catch {
    return null;
  }
}

/**
 * GitHub の Issue URL から番号を取り出す。
 *
 * @param url - GitHub が返した Issue の URL
 * @param slug - 照合する送出先。省略時は GitHub の Issue URL であることを確認する
 * @returns issue 番号
 * @throws URL が不正か指定した送出先と一致しないとき
 */
export function issueNumberFrom(url: string, slug?: string): number {
  const match = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/([1-9]\d*)$/i.exec(url);
  const number = Number(match?.[2]);
  if (
    !Number.isSafeInteger(number) ||
    (slug !== undefined && match?.[1]?.toLowerCase() !== slug.toLowerCase())
  ) {
    throw new TypeError("URL から issue の番号を読めない");
  }

  return number;
}
