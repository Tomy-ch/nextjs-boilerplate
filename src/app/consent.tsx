"use client";

import type { ReactNode } from "react";

import { ConsentBanner } from "@/components/shell/consent-banner/consent-banner";
import { allowsCategory, CONSENT_CATEGORY, shouldAskConsent } from "@/model/consent";
import { decideConsent, useConsentState } from "@/stores/consent-store";

// sample:replace-begin
const POLICY_HREF: string | undefined = "/privacy";
// sample:replace-with
// = const POLICY_HREF: string | undefined = undefined;
// sample:replace-end

/**
 * 同意を尋ね、同意を要する資材をその裏に置く島。
 *
 * @remarks
 * バナーと読み込みの可否を、同じ同意状態のスナップショットから決めます。
 *
 * `children` には、同意を得るまで DOM に置けない資材を渡します。
 */
export function Consent({ children }: Readonly<{ children?: ReactNode }>) {
  const state = useConsentState();

  return (
    <>
      <ConsentBanner
        onDecide={decideConsent}
        open={shouldAskConsent(state)}
        policyHref={POLICY_HREF}
      />
      {allowsCategory(state, CONSENT_CATEGORY.optional) ? children : null}
    </>
  );
}
