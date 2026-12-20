import { Alert, AlertDescription, AlertTitle } from "@/components/design-system/status/alert/alert";
import { withPartSpan } from "@/observability/render-span";
import type { WithdrawUserState } from "../../form-state";

/** `WithdrawFeedback` の props。 */
export type WithdrawFeedbackProps = {
  /** 直前の退会の結果。 */
  state: WithdrawUserState;
};

/**
 * 退会させた結果の報せ。
 *
 * @remarks
 * **一覧の上に置きます。**確認の面は結果が返ると閉じるので、その中に出した文言は一緒に消えます。
 * 退会が成立した行は「有効」で絞り込んでいれば一覧からも消えるため、何が起きたかを残せる場所が
 * 一覧の外側にしかありません。
 *
 * @see Storybook `Features/Admin/Users/List/WithdrawFeedback`
 */
export const WithdrawFeedback = withPartSpan(
  "features/admin/users/list/ui/withdraw-feedback/withdraw-feedback",
  ({ state }: WithdrawFeedbackProps) => {
    if (state.status === "success") {
      return (
        <Alert>
          <AlertTitle>{state.value.name} を退会させました</AlertTitle>
          <AlertDescription>
            関連データの処理や一覧への反映には時間がかかることがあります。
          </AlertDescription>
        </Alert>
      );
    }

    if (state.status === "error" && state.formError !== null) {
      return (
        <Alert variant="destructive">
          <AlertTitle>退会させられませんでした</AlertTitle>
          <AlertDescription>{state.formError}</AlertDescription>
        </Alert>
      );
    }

    return null;
  },
);
