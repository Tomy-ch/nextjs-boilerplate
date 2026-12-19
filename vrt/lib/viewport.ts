import type { Page } from "@playwright/test";
import { MINIMAL_VIEWPORTS, RESPONSIVE_VIEWPORT_VALUE } from "storybook/viewport";

// story の viewport を撮影寸法に直します。撮影側で寸法を合わせる理由は vrt/README.md を参照。

/** 撮影する寸法。 */
export type ViewportSize = {
  /** 幅（px）。 */
  width: number;
  /** 高さ（px）。 */
  height: number;
};

/** viewport 1 件の定義。Storybook の `styles` と同じ形。 */
type ViewportDefinition = {
  styles?: { width?: string; height?: string };
};

/** story が宣言した viewport。 */
export type ViewportDeclaration = {
  /** 選ばれている viewport の名前。 */
  value?: string;
  /** その story が持ち込む定義。 */
  options?: Record<string, ViewportDefinition>;
};

/**
 * px 表記の長さを画素数に直します。
 *
 * @param length - 寸法の文字列。
 * @returns 四捨五入した画素数。未指定か px 表記として読めない場合は undefined。
 */
function toPixels(length: string | undefined): number | undefined {
  if (length === undefined) return undefined;

  const matched = /^(\d+(?:\.\d+)?)px$/.exec(length.trim());

  return matched === null ? undefined : Math.round(Number(matched[1]));
}

/**
 * story の viewport 宣言を撮影寸法に直します。
 *
 * @param declaration - story が選んだ viewport と、その story 独自の定義。
 * @returns 撮影寸法。名前が未指定・空文字列・幅いっぱいの指定なら undefined。
 * @throws 名前の定義が見つからないか、幅または高さを px として読めない場合。
 */
export function resolveViewport(
  declaration: ViewportDeclaration | undefined,
): ViewportSize | undefined {
  const value = declaration?.value;
  if (value === undefined || value === "" || value === RESPONSIVE_VIEWPORT_VALUE) return undefined;

  const definition: ViewportDefinition | undefined =
    declaration?.options?.[value] ??
    (MINIMAL_VIEWPORTS as Record<string, ViewportDefinition | undefined>)[value];
  if (definition === undefined) {
    throw new Error(
      `viewport の定義が見つかりません: ${value}。組み込みの一覧に無い名前は、その story の ` +
        "`parameters.viewport.options` で定義してください。",
    );
  }

  const width = toPixels(definition.styles?.width);
  const height = toPixels(definition.styles?.height);
  if (width === undefined || height === undefined) {
    throw new Error(
      `viewport の寸法を px として読めません: ${value}。撮影は画素数を要求するので、` +
        "`styles` の width / height は px で書いてください。",
    );
  }

  return { width, height };
}

/**
 * 描画を終えた story から viewport の宣言を読みます。
 *
 * @param page - story を描画した preview のページ。
 * @returns viewport の名前と story 独自の定義。描画済みの story がなければ undefined。
 */
export async function readViewportDeclaration(
  page: Pick<Page, "evaluate">,
): Promise<ViewportDeclaration | undefined> {
  return page.evaluate(() => {
    const render = (
      globalThis as unknown as {
        __STORYBOOK_PREVIEW__?: {
          storyRenders?: {
            story?: {
              storyGlobals?: { viewport?: { value?: string } };
              parameters?: {
                viewport?: {
                  options?: Record<string, { styles?: { width?: string; height?: string } }>;
                };
              };
            };
          }[];
        };
      }
    ).__STORYBOOK_PREVIEW__?.storyRenders?.[0];

    const story = render?.story;
    if (story === undefined) return undefined;

    return {
      options: story.parameters?.viewport?.options,
      value: story.storyGlobals?.viewport?.value,
    };
  });
}

/**
 * 描画済みの story を、宣言された viewport の寸法で開き直します。
 *
 * @param page - viewport を反映する対象ページ。
 * @param url - 同じ story を開く URL。
 * @returns 寸法を適用して開き直した場合は true。適用する寸法がなければ false。
 * @throws viewport 名の定義を解決できないか、寸法を px として読めない場合。
 */
export async function openAtDeclaredViewport(
  page: Pick<Page, "evaluate" | "goto" | "setViewportSize">,
  url: string,
): Promise<boolean> {
  const size = resolveViewport(await readViewportDeclaration(page));
  if (size === undefined) return false;

  await page.setViewportSize(size);
  await page.goto(url);

  return true;
}
