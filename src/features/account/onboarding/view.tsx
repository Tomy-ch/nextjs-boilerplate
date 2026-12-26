"use client";

import { useActionState } from "react";
import { useWatch } from "react-hook-form";

import { FormFeedback } from "@/components/app-starter/form-feedback/form-feedback";
import { Button } from "@/components/design-system/action/button/button";
import { BUTTON_VARIANT } from "@/components/design-system/action/button/button.definition";
import type { WizardSteps } from "@/components/patterns/wizard-form/wizard-form";
import { WizardForm } from "@/components/patterns/wizard-form/wizard-form";
import { useSingleSubmission } from "@/components/use-single-submission";
import { useSubmissionKey } from "@/components/use-submission-key";
import { ErrorKind } from "@/errors/error-kind";
import { idleActionState } from "@/model/action-state";
import { IDEMPOTENCY_KEY_FIELD } from "@/model/idempotency-key";
import type { SafeReturnUrl } from "@/model/return-url";
import type { Prefecture } from "@/model/user/user";

import { registerAction } from "../actions";
import type { ProfileFormState } from "../form-state";
import { ProfileSubmitButton } from "../ui/submit-button/submit-button";
import { useAddressField } from "../use-address-field";
import { useProfileFields } from "../use-profile-fields";
import { REGISTRATION_ATTEMPT_FIELD, RETURN_URL_FIELD } from "./form-names";
import { ADDRESS_FIELDS, BASICS_FIELDS, isStepComplete, STEP_IDS } from "./steps";
import { RegistrationAddressSection } from "./ui/address-section/address-section";
import { RegistrationBasicsSection } from "./ui/basics-section/basics-section";
import { RegistrationConfirmSection } from "./ui/confirm-section/confirm-section";

const SUBMIT_LABEL = "登録する";
const PENDING_LABEL = "登録しています…";
const LOCKED_MESSAGE =
  "前回の登録の結果が分かるまで、内容は変えられません。同じ内容でもう一度登録してください。";

/** {@link OnboardingView} の props。 */
export type OnboardingViewProps = {
  /** 選べる都道府県。 */
  readonly prefectures: readonly Prefecture[];
  /** 登録を終えた利用者を戻す先。 */
  readonly returnUrl: SafeReturnUrl;
  readonly attempt?: string;
};

/**
 * 9 項目を段に分けて進め、送信は最後の段で 1 回だけ行う登録の器。
 *
 * @remarks
 * 進捗と行き来だけを `WizardForm` が持ちます。
 * **表示していない段も DOM に残る**ため、送信には全項目が載ります。
 *
 * 検証といつ誤りを見せるかは `useProfileFields`、住所の補完は住所の段が持ちます。
 *
 * **今の段が埋まるまで次へは進めません**（`blocked`。判定は `steps.ts` の `isStepComplete`）。
 *
 * 鍵は mount のときに作り、応答が送信を確定させたら作り直します（`model/idempotency-key.ts`、
 * 画面の約束は `docs/spec/route/auth/onboarding/page.function.md#submission`）。
 *
 * パンくずを置きません。この画面に着いた利用者はまだどの画面にも入れず、戻れる祖先がありません。
 */
export function OnboardingView({ prefectures, returnUrl, attempt }: OnboardingViewProps) {
  const [state, dispatch, pending] = useActionState<ProfileFormState, FormData>(
    registerAction,
    idleActionState(),
  );
  const formAction = useSingleSubmission(dispatch, pending);
  const { idempotencyKey, keyRef, outcomeOpen, startNewSubmission } = useSubmissionKey(state, {
    conflict: "in-progress",
  });
  const fields = useProfileFields(null, state);
  const address = useAddressField(fields);
  const values = useWatch({ control: fields.control });

  const steps: WizardSteps = [
    {
      id: STEP_IDS[0],
      title: "基本情報",
      content: <RegistrationBasicsSection fields={fields} />,
      blocked: !isStepComplete(values, BASICS_FIELDS),
    },
    {
      id: STEP_IDS[1],
      title: "住所",
      content: (
        <RegistrationAddressSection address={address} fields={fields} prefectures={prefectures} />
      ),
      blocked: !isStepComplete(values, ADDRESS_FIELDS),
      nextLabel: "確認へ進む",
    },
    {
      id: STEP_IDS[2],
      title: "確認",
      content: <RegistrationConfirmSection control={fields.control} />,
    },
  ];

  return (
    <form action={formAction} className="flex max-w-2xl flex-col gap-8" onSubmit={address.cancel}>
      <input name={IDEMPOTENCY_KEY_FIELD} ref={keyRef} type="hidden" value={idempotencyKey} />
      <input name={RETURN_URL_FIELD} type="hidden" value={returnUrl} />
      <input name={REGISTRATION_ATTEMPT_FIELD} type="hidden" value={attempt} />

      {state.status === "error" && state.formError !== null ? (
        <FormFeedback
          description={state.formError}
          title="登録できませんでした"
          variant="destructive"
        />
      ) : null}

      {outcomeOpen ? <p className="text-muted-foreground text-sm">{LOCKED_MESSAGE}</p> : null}
      {outcomeOpen && state.status === "error" && state.kind === ErrorKind.CONFLICT ? (
        <Button type="button" variant={BUTTON_VARIANT.OUTLINE} onClick={startNewSubmission}>
          入力を修正してやり直す
        </Button>
      ) : null}

      <WizardForm
        label="登録"
        locked={outcomeOpen}
        steps={steps}
        submit={<ProfileSubmitButton label={SUBMIT_LABEL} pendingLabel={PENDING_LABEL} />}
      />
    </form>
  );
}
