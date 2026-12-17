"use client";

import { useEffect } from "react";

import { SURFACE_ATTRIBUTE, type Surface } from "./surface.definition";

/** `SurfacePortalBridge` の props。 */
export type SurfacePortalBridgeProps = {
  /**
   * 部分木が名乗っている系統。
   *
   * 属性に載る値と同じものを渡す。
   */
  surface: Surface;
};

/**
 * 部分木の系統を、Portal の出口（`body`）へ届ける。
 *
 * @remarks
 * **描画するものを持ちません。** `Dialog` / `Popover` / `DropdownMenu` / `Sheet` / `Tooltip` /
 * `ContextMenu` は Radix の Portal で `document.body` 直下へ出るため、系統の属性を本文の内側に
 * 置くだけでは overlay の中身が属性の外へ落ちます
 * （[`tokens/README.md`](../../../../../tokens/README.md#where-the-attribute-goes-must-contain-the-portal)）。
 * この component はその出口にも同じ系統を載せます。
 *
 * **本文の側の属性を置き換えるものではありません。** 受け持つのは Portal で `body` 直下へ出る
 * overlay の中身だけで、本文の系統は server が描く時点で決まります（`README.md`）。
 *
 * **外れるときに消します。** 系統を持つ部分木から出ても `body` に残ると、次に開いた overlay が
 * 前の画面の系統で描かれます。
 *
 * **消すのは自分が置いた値だけです。** `body` の属性を書くのはここだけとは限らないため
 * （Storybook の preview globals も同じ属性を置く。`README.md`）、無条件に消すと直前に別の
 * 書き手が置いた値まで落とします。
 *
 * @example
 * ```tsx
 * <div data-surface="admin">
 *   <SurfacePortalBridge surface="admin" />
 *   {children}
 * </div>
 * ```
 *
 * @see Storybook `Foundation/Surface`
 */
export function SurfacePortalBridge({ surface }: SurfacePortalBridgeProps): null {
  useEffect(() => {
    document.body.setAttribute(SURFACE_ATTRIBUTE, surface);

    return () => {
      if (document.body.getAttribute(SURFACE_ATTRIBUTE) === surface) {
        document.body.removeAttribute(SURFACE_ATTRIBUTE);
      }
    };
  }, [surface]);

  return null;
}
