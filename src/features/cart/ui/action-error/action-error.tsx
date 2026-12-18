import { FormFeedback } from "@/components/app-starter/form-feedback/form-feedback";
import { withPartSpan } from "@/observability/render-span";
import type { CartActionState } from "../../actions";

/** `CartActionError` の props。 */
export type CartActionErrorProps = {
  /** 直前の操作の結果。 */
  state: CartActionState;
  /** 何ができなかったかを示す見出し。 */
  title: string;
};

/**
 * カートの操作が失敗したことを、その操作の隣に出す。
 *
 * @remarks
 * 成功したときは何も出しません。失敗の出し方の約束は
 * [spec](../../../../../docs/spec/route/shop/cart/page.screen.md#how-operations-look)。
 *
 * @see Storybook `Features/Cart/ActionError`
 */
export const CartActionError = withPartSpan(
  "features/cart/ui/action-error/action-error",
  ({ state, title }: CartActionErrorProps) => {
    if (state.status !== "error" || state.formError === null) {
      return null;
    }

    return <FormFeedback description={state.formError} title={title} variant="destructive" />;
  },
);
