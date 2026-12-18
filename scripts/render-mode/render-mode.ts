// 画面をどう描くかの宣言と、build がそう扱ったかの突合。

/**
 * build がその route の殻をどこまで配れるか。
 *
 * @remarks
 * `prerender-manifest.json` の `compute` をそのまま採らず 3 つへ畳むのは、ゲートが見たいのが
 * **殻を配れるかどうか**だからです。`static` と `resuming` はどちらも配れる側で、区別は報告の
 * ためだけに残します。
 */
export type RenderMode = "static" | "partial" | "blocking";

/** 宣言と実態が食い違った route。 */
export type RenderModeDrift = {
  /** 食い違っている route。 */
  readonly route: string;
  /** どちらへ食い違っているか。 */
  readonly reason: "undeclared-blocking" | "declared-but-prerendered";
};

/** `prerender-manifest.json` のうち、扱いを知るのに要る形だけ。 */
export type PrerenderManifest = {
  readonly routes?: Readonly<Record<string, { readonly compute?: string }>>;
  readonly dynamicRoutes?: Readonly<Record<string, { readonly compute?: string }>>;
};

/**
 * `compute` を扱いへ畳む。
 *
 * @remarks
 * 知らない綴りは `blocking` へ倒します。**黙って通す側へ倒すと、Next.js が値を増やした日に
 * ゲートが何も言わなくなります。**
 *
 * @param compute - `prerender-manifest.json` の `compute` の値
 * @returns 畳んだ扱い
 */
function toRenderMode(compute: string | undefined): RenderMode {
  if (compute === "static") {
    return "static";
  }

  return compute === "resuming" ? "partial" : "blocking";
}

/**
 * route ごとに、build が実際に採った扱いを引く。
 *
 * @param manifest - `prerender-manifest.json` の中身
 * @returns route から扱いへの対応
 */
export function renderModes(manifest: PrerenderManifest): Map<string, RenderMode> {
  const found = new Map<string, RenderMode>();

  for (const [route, entry] of [
    ...Object.entries(manifest.routes ?? {}),
    ...Object.entries(manifest.dynamicRoutes ?? {}),
  ]) {
    found.set(route, toRenderMode(entry.compute));
  }

  return found;
}

/**
 * 「殻を配らずにブロックしてよい」の宣言。
 *
 * @remarks
 * Cache Components を有効にすると segment config（`export const dynamic`）は併存しません。
 * 描くモードの宣言はこの 1 つだけになり、置ける場所は page / layout / 並行 slot です。
 */
const ALLOW_BLOCKING = /^[ \t]*export[ \t]+const[ \t]+instant[ \t]*=[ \t]*false/m;

/**
 * その内容が、ブロッキングを許す宣言を持つか。
 *
 * @param content - segment のファイルの中身
 * @returns `export const instant = false` を持てば true
 */
export function allowsBlocking(content: string): boolean {
  return ALLOW_BLOCKING.test(content);
}

/**
 * 宣言と実態を突き合わせる。
 *
 * @remarks
 * 見るのは 2 方向です。**宣言なしにブロックしている**route は、誰かが殻を黙って捨てた跡で、
 * その画面はバックエンドの往復を待ってから 1 バイト目を返すようになっています。逆に**宣言した
 * のにプリレンダーされている**route は、宣言のほうが古く、外せる印が残ったままです。
 *
 * 片方だけを見ると、宣言が実態から離れていく方向にだけ緩みます。
 *
 * @param observed - build が採った扱い
 * @param declared - route ごとの、ブロッキングを許す宣言の有無
 * @param exempt - 突合しない route
 * @returns 食い違った route。route の順
 */
export function findRenderModeDrift(
  observed: ReadonlyMap<string, RenderMode>,
  declared: ReadonlyMap<string, boolean>,
  exempt: readonly string[],
): RenderModeDrift[] {
  const drift: RenderModeDrift[] = [];

  for (const [route, mode] of observed) {
    if (exempt.includes(route)) {
      continue;
    }

    const allowed = declared.get(route);

    if (allowed === undefined) {
      continue;
    }

    if (mode === "blocking" && !allowed) {
      drift.push({ route, reason: "undeclared-blocking" });
    }

    if (mode !== "blocking" && allowed) {
      drift.push({ route, reason: "declared-but-prerendered" });
    }
  }

  return drift.sort((left, right) => left.route.localeCompare(right.route));
}

/**
 * 検出結果を、直せる形の文言へ整える。
 *
 * @param drift - 食い違った route
 * @returns route ごとの直し方の行。違反が無ければ空文字
 */
export function formatRenderModeDrift(drift: readonly RenderModeDrift[]): string {
  return drift
    .map(({ route, reason }) =>
      reason === "undeclared-blocking"
        ? `${route}: 殻を配れていません。取得を \`Suspense\` の内側へ落とすか、ブロックしてよい理由を添えて \`export const instant = false\` を宣言してください`
        : `${route}: \`export const instant = false\` が余っています。殻は配れているので宣言を外してください`,
    )
    .join("\n");
}

/** 扱いごとの綴り。RenderMode を鍵にするので、扱いを足すと網羅が型で要求される。 */
const MODE_LABELS: Record<RenderMode, string> = {
  static: "○ 静的",
  partial: "◐ 部分",
  blocking: "ƒ 動的",
};

/**
 * 扱いを、報告に使う綴りへ直す。
 *
 * @param mode - 扱い
 * @returns 報告に使う綴り
 */
function labelOf(mode: RenderMode): string {
  return MODE_LABELS[mode];
}

/**
 * 違反が無かったときの内訳を、扱いごとの枚数として整える。
 *
 * @remarks
 * 突合の対象外にした route は内訳から外れますが、冒頭の枚数には数えます。内訳の合計が枚数に
 * 満たないのはそのためです。
 *
 * @param routes - 突合した route
 * @param observed - build が採った扱い
 * @param exempt - 突合しない route
 * @returns 枚数と扱いごとの内訳の 1 行
 */
export function formatRenderModeSummary(
  routes: readonly string[],
  observed: ReadonlyMap<string, RenderMode>,
  exempt: readonly string[],
): string {
  const counts = new Map<string, number>();

  for (const route of routes) {
    const mode = exempt.includes(route) ? undefined : observed.get(route);

    if (mode !== undefined) {
      counts.set(labelOf(mode), (counts.get(labelOf(mode)) ?? 0) + 1);
    }
  }

  const breakdown = [...counts].map(([label, count]) => `${label} ${count}`).join(" / ");

  return `✅ ${routes.length} 枚の描画モードは宣言どおりです（${breakdown}）。`;
}
