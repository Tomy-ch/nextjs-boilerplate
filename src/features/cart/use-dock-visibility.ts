"use client";

import { useCallback, useState } from "react";

import { useScrollDirection } from "@/capabilities/use-scroll-direction";

/** 引き出しを出すかどうかと、その切り替え。 */
export type DockVisibility = {
  shown: boolean;
  toggle: () => void;
};

/**
 * 画面の下から出す器を、出すかどうかを決める。
 *
 * @remarks
 * 下へ読み進めるあいだだけ出します（[spec](../../../docs/spec/route/shop/cart/page.screen.md#responsive-layout)）。
 *
 * **引き手で開いた状態はスクロールの向きより優先します。** 向きに任せるだけだと、下へ動かせない位置
 * （末尾や短い一覧）で到達する手段が無くなります。自分で開けたものが勝手に消えると、操作と結果が
 * 対応しません。
 *
 * @returns 出すかどうかと、その切り替え
 */
export function useDockVisibility(): DockVisibility {
  const [pinned, setPinned] = useState(false);
  const direction = useScrollDirection();
  const toggle = useCallback(() => setPinned((current) => !current), []);

  return { shown: pinned || direction === "down", toggle };
}
