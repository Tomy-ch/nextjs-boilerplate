// 基準画像の承認が、今の画像に対するものかの判定。
//
// 比べるのは時刻ではなく、ラベルを付け外しした時点の PR の先頭が指していたポインタである。
// コミットの日時は作る側が決められるので、ここへは入れない。

/** `baseline-approve` ラベルの付け外し 1 回。 */
export type LabelChange = {
  readonly id: number;
  readonly pullRequest: number;
  readonly action: "labeled" | "unlabeled";
  readonly at: string;
};

/** ブランチの先頭が動いた記録 1 件。作成前と削除後の sha は 0 の並びになる。 */
export type HeadMove = {
  readonly at: string;
  readonly before: string;
  readonly after: string;
};

/** PR の先頭。閉じた PR では、閉じた時点で確定した値。 */
export type PullRequestHead = {
  readonly sha: string;
  readonly closedAt: string | null;
};

/** 付け外しと、その時点で PR が指していたポインタの候補。決められなければ空。 */
export type SeenChange = LabelChange & { readonly pointers: readonly string[] };

/** 判定の結果。`by` は、その結果を決めた付け外し。 */
export type Verdict =
  | { readonly kind: "approved"; readonly by: SeenChange }
  | { readonly kind: "withdrawn"; readonly by: SeenChange }
  | { readonly kind: "other-images"; readonly by: SeenChange }
  | { readonly kind: "undetermined"; readonly by: SeenChange }
  | { readonly kind: "missing" };

const NO_COMMIT = /^0+$/;

/**
 * 付け外しの時点で PR の先頭だったコミットの候補を求める。
 *
 * @remarks
 * 候補が複数になるのは、同じ秒に push があって前後を決められないときだけ。履歴が空か、途切れて
 * いるか、最新の push を含まないときは、推測せず空を返す。
 *
 * @param at - 付け外しの時刻
 * @param head - PR の先頭
 * @param moves - PR のブランチの履歴の全数を、GitHub が返す新しい順のまま。種類で絞ると途切れて
 *   見え、並べ替えると同じ秒の前後が失われる
 * @returns 先頭の候補。決められなければ空
 * @throws 時刻として読めない値があるとき
 */
export function headsAt(
  at: string,
  head: PullRequestHead,
  moves: readonly HeadMove[],
): readonly string[] {
  const moment = secondsOf(at);
  if (head.closedAt !== null && moment >= secondsOf(head.closedAt)) return [head.sha];

  const timeline = moves
    .toReversed()
    .map((move) => ({ ...move, second: secondsOf(move.at) }))
    .toSorted((a, b) => a.second - b.second);
  const simultaneous = timeline.filter((move) => move.second === moment);
  const previous = timeline.findLast((move) => move.second < moment);
  const next = timeline.find((move) => move.second > moment);

  const candidates =
    simultaneous.length > 0
      ? simultaneous.flatMap((move) => [move.before, move.after])
      : previous === undefined
        ? []
        : [previous.after];

  if (!candidates.includes(next?.before ?? head.sha)) return [];
  return [...new Set(candidates)].filter((sha) => !NO_COMMIT.test(sha));
}

/**
 * 候補の先頭から引いたポインタを、判定に使える形にする。
 *
 * @param pointers - 候補ごとのポインタ。読めなかったものは undefined
 * @returns ポインタの候補。1 つでも読めなければ空
 */
export function knownPointers(pointers: readonly (string | undefined)[]): readonly string[] {
  const known = pointers.filter((pointer) => pointer !== undefined);
  return known.length === pointers.length ? known : [];
}

/**
 * 今の基準画像が承認されているかを判定する。
 *
 * @remarks
 * 付与は、まだ付いているラベルのうち、候補がすべて今のポインタであるものだけを数える。
 * 取り外しは、今のポインタが候補にあるか、候補が決まらなければ数える。どちらも、迷えば
 * 不合格になる向きである。
 *
 * @param changes - 承認を探す PR すべての付け外しの全数。最後の 1 件に絞ると、取り消しが消える
 * @param current - 今の PR の先頭が指すポインタ
 * @returns 判定の結果
 * @throws 時刻として読めない値があるとき
 */
export function judgeApproval(changes: readonly SeenChange[], current: string): Verdict {
  const ordered = changes.toSorted((a, b) => secondsOf(a.at) - secondsOf(b.at) || a.id - b.id);
  const attached = ordered.filter(
    (change, index) =>
      change.action === "labeled" &&
      !ordered.slice(index + 1).some((later) => later.pullRequest === change.pullRequest),
  );
  const approval = attached.findLast((change) => isOnly(change.pointers, current));
  const withdrawal = ordered.findLast(
    (change) =>
      change.action === "unlabeled" &&
      (change.pointers.length === 0 || change.pointers.includes(current)),
  );

  if (approval !== undefined) {
    return withdrawal !== undefined && ordered.indexOf(withdrawal) > ordered.indexOf(approval)
      ? { kind: "withdrawn", by: withdrawal }
      : { kind: "approved", by: approval };
  }

  const unusable = attached.at(-1);
  if (unusable !== undefined) {
    const undetermined = unusable.pointers.length === 0 || unusable.pointers.includes(current);
    return { kind: undetermined ? "undetermined" : "other-images", by: unusable };
  }

  return withdrawal === undefined ? { kind: "missing" } : { kind: "withdrawn", by: withdrawal };
}

/**
 * 判定の結果を、理由と次の操作が分かる 1 行にする。
 *
 * @param verdict - 判定の結果
 * @returns 人へ見せる文
 */
export function describeVerdict(verdict: Verdict): string {
  switch (verdict.kind) {
    case "approved":
      return `✅ #${verdict.by.pullRequest} で ${verdict.by.at} に、今の基準画像が承認されています。`;
    case "withdrawn":
      return `❌ 今の基準画像への承認は、#${verdict.by.pullRequest} で ${verdict.by.at} に baseline-approve が外されて取り消されています。画素を確かめ直し、この PR に baseline-approve を付け直してください。`;
    case "other-images":
      return `❌ #${verdict.by.pullRequest} の baseline-approve（${verdict.by.at}）は、今とは別の基準画像に付いています。画素を確かめ、この PR で一度外して付け直してください。`;
    case "undetermined":
      return `❌ #${verdict.by.pullRequest} の baseline-approve（${verdict.by.at}）が、どの基準画像に付いたのかを決められませんでした。画素を確かめ、この PR で一度外して付け直してください。`;
    case "missing":
      return "❌ 基準画像が変わっています。撮り直しのコメントが並べた前後の絵で画素を確かめ、baseline-approve ラベルを付けてください。";
  }
}

/**
 * 候補が今のポインタだけか。
 *
 * @param pointers - ポインタの候補
 * @param current - 今のポインタ
 * @returns 候補が 1 つ以上あり、すべて今のポインタなら true
 */
function isOnly(pointers: readonly string[], current: string): boolean {
  return pointers.length > 0 && pointers.every((pointer) => pointer === current);
}

/**
 * 時刻を秒の精度の数値にする。
 *
 * @param at - ISO 8601 の時刻
 * @returns エポックからの秒
 * @throws 時刻として読めないとき
 */
function secondsOf(at: string): number {
  const milliseconds = Date.parse(at);
  if (Number.isNaN(milliseconds)) {
    throw new Error(`GitHub が返した時刻を読めません: ${JSON.stringify(at)}`);
  }
  return Math.floor(milliseconds / 1000);
}
