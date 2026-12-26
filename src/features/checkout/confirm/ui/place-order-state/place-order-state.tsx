"use client";

import {
  createContext,
  type ReactNode,
  type RefCallback,
  useActionState,
  useContext,
  useMemo,
  useState,
} from "react";
import { useSingleSubmission } from "@/components/use-single-submission";
import { useSubmissionKey } from "@/components/use-submission-key";
import { idleActionState } from "@/model/action-state";
import type { CartCoupon, CouponId } from "@/model/coupon/coupon";
import type { ConflictMeaning } from "@/model/idempotency-key";
import { placeOrderAction } from "../../../actions";
import { COUPON_ID_FIELD } from "../../../form-fields";
import { PLACE_ORDER_RESEND_CONFLICT_MESSAGE, type PlaceOrderFormState } from "../../../form-state";

const PLACE_ORDER_CONFLICT = "in-progress-on-resend" satisfies ConflictMeaning;

/** 確定の送信 1 つぶん。この画面のどの姿から送っても同じものを指す。 */
export type PlaceOrderState = {
  /** form へ渡す送信先。 */
  readonly formAction: (payload: FormData) => void;
  /** 送信の応答を待っているか。 */
  readonly isPending: boolean;
  /** この画面の確定 1 回ぶんを表す鍵。 */
  readonly idempotencyKey: string;
  /** 冪等キーを載せる隠し項目に付ける ref。 */
  readonly keyRef: RefCallback<HTMLInputElement>;
  /** 確定に載せるクーポンの、候補にある実体。使わないか、候補に無ければ null。 */
  readonly coupon: CartCoupon | null;
  /** 確定に載せるクーポンの識別子。使わなければ null。選び直せないあいだは候補に無くても載せる。 */
  readonly couponId: CouponId | null;
  /** 利用者がクーポンの欄で選んだもの。「使わない」は null、まだ選んでいなければ undefined。 */
  readonly couponSelection: CouponId | null | undefined;
  /** 確定に載せるクーポンを選び直す。選び直せないあいだは何もしない。 */
  readonly selectCoupon: (couponId: CouponId | null) => void;
  /** いまクーポンを選び直せないか。送信中と、結果の定まらない送信が残っているあいだ。 */
  readonly couponLocked: boolean;
  /** いまの鍵で送った確定に、結果の定まらないものが残っているか。 */
  readonly outcomeOpen: boolean;
  /** 直近の送信についてフォーム全体に出す文言。結果が定まらないあいだの送り直しが衝突したときは、返った文言の代わりに、どちらとも読める文言を出す。クーポンを名指しした拒否のものは、選び直した後に消える。 */
  readonly formError: string | null;
  /** 直近の送信がクーポンについて返した文言。選び直した後に消える。 */
  readonly couponErrors: readonly string[] | undefined;
};

const PlaceOrderStateContext = createContext<PlaceOrderState | null>(null);

/** {@link PlaceOrderStateProvider} の props。 */
export type PlaceOrderStateProviderProps = {
  /** いまのカートに使えるクーポン。読めなかったときは null。 */
  coupons: readonly CartCoupon[] | null;
  /** 内側に描く木。 */
  children: ReactNode;
};

/**
 * 確定の送信状態を、画面に 1 つだけ置く。
 *
 * @remarks
 * **同じ集計を 2 か所に描くため**です（脇に貼り付く姿と、下端に固定する帯）。器の出し分けは CSS で
 * 行うので **DOM には両方が居ます**。それぞれが自分の送信状態を持つと、狭い幅で送って
 * 待っている最中に `lg` の境界を跨いだとき、表に出る側は何も送っていない姿になり、**送信中の表示も
 * 失敗の文言も消えます**。
 *
 * 待っているかを `useFormStatus` ではなく `useActionState` から採るのはこのためです。`useFormStatus`
 * は自分が属する `form` しか見ないので、共有できるのは送信の状態そのものを持つ側だけです。
 *
 * 鍵は mount のときに作り、応答が送信を確定させたときだけ新しくします（`useSubmissionKey`）。
 *
 * **選んだクーポンも同じ理由でここに置きます。** 確定は脇・下端の帯・金額の確かめの dialog の
 * どこからでも送られ、どこから送っても同じ選択が載らなければなりません。
 *
 * **候補から消えたクーポンは選んでいないものとして扱います。** 確定が拒まれると候補は取り直され、
 * 拒まれたクーポンはそこに並びません。選んだ値を持ち続けると、見えない選択が次の送信に載ります。
 * 候補に戻っても選択は戻りません。ただし選び直せないあいだは手放しません。
 *
 * **送信中と、結果が定まらないあいだは選び直しを受け付けません。** 結果が定まらないあいだ中身を
 * 変えてはならない理由は `model/idempotency-key.ts` の `leavesOutcomeOpen`、送信中に止める理由は `../../../README.md`。
 *
 * ほかの拒否の文言を選び直しで消さないのは、クーポンを変えても直らないためです。
 */
export function PlaceOrderStateProvider({ coupons, children }: PlaceOrderStateProviderProps) {
  const [state, dispatch, isPending] = useActionState<PlaceOrderFormState, FormData>(
    placeOrderAction,
    idleActionState(),
  );
  const formAction = useSingleSubmission(dispatch, isPending);
  const { conflictOpen, idempotencyKey, keyRef, outcomeOpen } = useSubmissionKey(state, {
    conflict: PLACE_ORDER_CONFLICT,
  });
  const [couponSelection, setCouponSelection] = useState<CouponId | null | undefined>(undefined);
  const [answeredState, setAnsweredState] = useState<PlaceOrderFormState | null>(null);

  const couponLocked = isPending || outcomeOpen;
  const coupon = coupons?.find((candidate) => candidate.id === couponSelection) ?? null;

  if (!couponLocked && typeof couponSelection === "string" && coupon === null) {
    setCouponSelection(undefined);
  }

  const couponId =
    couponLocked && typeof couponSelection === "string" ? couponSelection : (coupon?.id ?? null);
  const failed = state.status === "error" ? state : null;
  const couponRejected = failed?.fieldErrors?.[COUPON_ID_FIELD] !== undefined;
  const answered = state === answeredState;
  const returnedError = failed === null || (couponRejected && answered) ? null : failed.formError;
  const formError = conflictOpen ? PLACE_ORDER_RESEND_CONFLICT_MESSAGE : returnedError;
  const couponErrors = answered ? undefined : failed?.fieldErrors?.[COUPON_ID_FIELD];

  const value = useMemo(
    () => ({
      formAction,
      isPending,
      idempotencyKey,
      keyRef,
      coupon,
      couponId,
      couponSelection,
      selectCoupon: (next: CouponId | null) => {
        if (couponLocked) {
          return;
        }

        setCouponSelection(next);
        setAnsweredState(state);
      },
      couponLocked,
      outcomeOpen,
      formError,
      couponErrors,
    }),
    [
      formAction,
      state,
      isPending,
      idempotencyKey,
      keyRef,
      coupon,
      couponId,
      couponSelection,
      couponLocked,
      outcomeOpen,
      formError,
      couponErrors,
    ],
  );

  return (
    <PlaceOrderStateContext.Provider value={value}>{children}</PlaceOrderStateContext.Provider>
  );
}

/**
 * 確定の送信状態を読む。
 *
 * @remarks
 * {@link PlaceOrderStateProvider} の外では使えません。器の外で送信の姿を描くと、画面に送信状態が
 * 2 つある状態へ戻ります。
 *
 * @throws 器の外で呼ばれたとき
 *
 * @returns 確定の送信状態。
 */
export function usePlaceOrderState(): PlaceOrderState {
  const found = useContext(PlaceOrderStateContext);

  if (found === null) {
    throw new Error("PlaceOrderStateProvider の外で確定の送信状態を読もうとしました");
  }

  return found;
}
