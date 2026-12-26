import { ErrorKind } from "@/errors/error-kind";
import { type ActionState, type FieldErrors, failedActionState } from "@/model/action-state";

/** 確認の外で直す欄を名指しした結果か、成功なら確認を閉じる。
 * @typeParam TState - 送信結果の型
 * @param state - 送信結果
 * @returns 確認を閉じる結果なら true
 */
export function closesConfirmation<TState extends ActionState<unknown>>(state: TState): boolean {
  return (
    state.status === "success" ||
    (state.status === "error" && Object.keys(state.fieldErrors ?? {}).length > 0)
  );
}

/**
 * 結果が分からないまま送り直した送信の結果を、画面が見せる形へ読み替える。
 *
 * @remarks
 * 409 だけを読み替えます。送り直しへの 409 は、前回の送信がまだ処理中である場合と区別が
 * つかないため、欄の誤りを落として確認の中に、どちらとも読める文言で出します。
 *
 * @typeParam T - 結果の成功値
 * @typeParam TField - 結果が文言を返す先の欄
 * @param state - 送り直した送信の結果
 * @param message - どちらとも読める、画面ごとの文言
 * @returns 409 なら全体の文言だけを持つ失敗。それ以外はそのまま
 */
export function resendResultOf<T, TField extends string>(
  state: ActionState<T, TField>,
  message: string,
): ActionState<T, TField> {
  if (state.status !== "error" || state.kind !== ErrorKind.CONFLICT) {
    return state;
  }

  return failedActionState({ formError: message, kind: ErrorKind.CONFLICT });
}

/**
 * 確認の中に出す失敗の文言を返す。
 *
 * @typeParam TState - 確認から送った操作の結果の型
 * @param state - 確認から送った操作の結果
 * @param closes - この結果で確認を閉じるか。閉じる結果の文言は確認の外に出る
 * @returns 確認を閉じない失敗の全体の文言。無ければ空
 */
export function failuresOf<TState extends ActionState<unknown>>(
  state: TState,
  closes: (state: TState) => boolean,
): readonly string[] {
  if (state.status !== "error" || closes(state) || state.formError === null) {
    return [];
  }

  return [state.formError];
}

/**
 * 欄ごとに出す文言を、返った拒否と手元の判定から揃える。
 *
 * @remarks
 * 同じ欄では手元の判定を優先します。打ち直したあとの値に対する判定だからです。送り返された文言は、
 * 手元の判定が何も出していない欄にだけ残ります。
 *
 * @typeParam T - 結果の成功値
 * @typeParam TField - 結果が文言を返す先の欄
 * @param checked - 手元の判定が出した欄ごとの文言。触れた欄のぶんだけ
 * @param state - 表示してよい結果。古くなった結果は null で渡す
 * @returns 欄ごとの最初の文言
 */
export function fieldMessagesOf<T, TField extends string>(
  checked: Readonly<Partial<Record<TField, string>>>,
  state: ActionState<T, TField> | null,
): Partial<Record<TField, string>> {
  const returned: FieldErrors = state?.status === "error" ? (state.fieldErrors ?? {}) : {};
  const firstReturned: Readonly<Record<string, string>> = Object.fromEntries(
    Object.entries(returned).flatMap(([field, list]) =>
      list?.[0] === undefined ? [] : [[field, list[0]]],
    ),
  );

  return { ...firstReturned, ...checked };
}
