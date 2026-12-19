// 実装タスクの issue が、テンプレートの必須項目を実際に持っているかの判定。
//
// テンプレートの `required: true` が縛るのは GitHub の Web フォームだけで、
// `gh issue create --body-file` は素通りする。**そしてそれが AI が起票する経路である。**

/** 検査する issue 1 件。 */
export type IssueBody = {
  /** issue 番号。報告でそのまま出す。 */
  readonly number: number;
  readonly title: string;
  readonly body: string;
  /** 付いているラベルの名前。実装タスクかどうかの判定に使う。 */
  readonly labels: readonly string[];
};

/** 欄を欠いている issue。 */
export type MissingField = {
  readonly number: number;
  readonly title: string;
  /** 欠けている見出し。 */
  readonly field: string;
};

/**
 * 実装タスクの issue が本文に持つべき見出し。
 *
 * @remarks
 * `.github/ISSUE_TEMPLATE/implementation_task.yaml` の必須欄のうち、この検査が見るものです。
 * **`.github/workflows/issue-field-lint.yaml` が走査する見出しと対で持ちます。** 片方だけ変えると、
 * issue へ付く指摘と手元の検査で欠けの集合が食い違います。
 */
export const REQUIRED_HEADINGS: readonly string[] = ["目的", "強制手段", "完了条件"];

/**
 * 実装タスクの issue に付くラベル。
 *
 * @remarks
 * 雛形の `labels:` と `.github/workflows/issue-field-lint.yaml` の `if:` も同じ名前を持ち、
 * 3 つの一致はテストが見ます。
 */
export const IMPLEMENTATION_TASK_LABEL = "implementation-task";

/**
 * 実装タスクの雛形にしか無い見出し。
 *
 * @remarks
 * ラベルは Web フォームしか付けず、`gh issue create --body-file` は付けません。**検査が狙う経路で
 * ラベルが抜ける**ので、雛形に沿って書かれた本文もこの見出しで対象に入れます。
 */
export const IMPLEMENTATION_TASK_HEADING = "対象 ADR";

/**
 * 実装タスクの issue か判定する。
 *
 * @param issue - 検査する issue
 * @returns 実装タスクのラベルか、雛形にしか無い見出しを持てば true
 */
function isImplementationTask(issue: IssueBody): boolean {
  return (
    issue.labels.includes(IMPLEMENTATION_TASK_LABEL) ||
    issue.body.includes(`### ${IMPLEMENTATION_TASK_HEADING}`)
  );
}

/**
 * 必須の見出しを欠いている issue を選ぶ。
 *
 * @remarks
 * 見出しの有無だけを見て、中身の質は見ません。**空欄で起票できてしまうことがこの検査の対象**で、
 * 書かれた内容が妥当かはレビューが持ちます。
 *
 * @param issues - 検査する issue
 * @returns 欠けている組み合わせ。issue 1 件が複数の欄を欠けば、その数だけ返る
 */
export function missingRequiredFields(issues: readonly IssueBody[]): readonly MissingField[] {
  return issues
    .filter(isImplementationTask)
    .flatMap((issue) =>
      REQUIRED_HEADINGS.filter((heading) => !issue.body.includes(`### ${heading}`)).map(
        (field) => ({ number: issue.number, title: issue.title, field }),
      ),
    );
}
