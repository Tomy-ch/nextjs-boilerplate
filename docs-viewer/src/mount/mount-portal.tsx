import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { parseDocsJson } from "../docs-json/docs-json";
import { PortalApp } from "../portal-app/portal-app";

/** 生成物が届かない・形が違う場合に画面へ残す文言。 */
export const PORTAL_LOAD_ERROR_MESSAGE = "Could not load the documentation.";

/**
 * 投げられた値を画面へ出す文字列にする。
 *
 * @param error - catch した値（`Error` とは限らない）
 * @returns `Error` なら message、それ以外は文字列化した値
 */
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 生成物 `docs.json` を取得してビューアーをマウントする。
 *
 * @remarks
 * 取得と検証の失敗は配信事故であり、利用者が操作で回復できる状態ではありません。原因は画面へ
 * 出します（理由は [README](../../README.md#startup-and-how-failures-are-shown)）。
 *
 * @param container - ビューアーを描画する要素
 */
export async function mountPortal(container: HTMLElement): Promise<void> {
  try {
    const response = await fetch("./docs.json");

    if (!response.ok) {
      throw new Error(`Could not fetch docs.json: ${response.status}`);
    }

    const docs = parseDocsJson(await response.json());

    createRoot(container).render(
      <StrictMode>
        <PortalApp docs={docs} />
      </StrictMode>,
    );
  } catch (error) {
    container.textContent = `${PORTAL_LOAD_ERROR_MESSAGE} ${describe(error)}`;
  }
}
