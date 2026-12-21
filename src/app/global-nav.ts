import type { AppShellNavItem } from "@/components/shell/app-shell/app-shell.definition";

/**
 * 利用者向けの shell が並べる global nav。
 */
export const GLOBAL_NAV_ITEMS: readonly AppShellNavItem[] = [
  { href: "/products", label: "商品" },
  { href: "/purchases", label: "購入履歴" },
  { href: "/mypage", label: "マイページ" },
];
