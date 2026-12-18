import type { ReactNode } from "react";

import { AppShell } from "@/components/shell/app-shell/app-shell";

import { SITE_NAME } from "../site";

/**
 * 認証まわりの画面の外枠。
 *
 * @remarks
 * 他の画面を包む shell とは分けて置きます。出す要素と理由は
 * `docs/spec/route/auth/layout.screen.md#what-it-shows`。
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell siteName={SITE_NAME} navItems={[]}>
      {children}
    </AppShell>
  );
}
