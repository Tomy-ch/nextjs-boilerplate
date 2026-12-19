import type { ReactNode } from "react";

import { AppShell } from "@/components/shell/app-shell/app-shell";
import { SiteFooter } from "@/features/site-info/ui/site-footer/site-footer";

import { GLOBAL_NAV_ITEMS } from "../global-nav";
import { SITE_NAME } from "../site";

/**
 * サイトの案内の外枠。
 *
 * @remarks
 * **何も取得しない器です。** cookie や session を読む穴を足すと、配下 3 枚を build 時の姿だけで
 * 配れなくなります。理由は `docs/spec/route/site-info/layout.function.md#fetches-nothing`。
 *
 * global nav は `(shop)` と同じもの（`../global-nav.ts`）で、カートと管理の導線は出しません
 * （同 `#destinations`）。
 */
export default function SiteInfoLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell siteName={SITE_NAME} navItems={GLOBAL_NAV_ITEMS} footer={<SiteFooter />}>
      {children}
    </AppShell>
  );
}
