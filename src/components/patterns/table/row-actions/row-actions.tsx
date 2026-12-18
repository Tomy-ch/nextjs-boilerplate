import type { CSSProperties, ReactNode } from "react";

import { Button } from "@/components/design-system/action/button/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from "@/components/design-system/overlay/dropdown-menu/dropdown-menu";
import { EllipsisIcon } from "@/components/icon";
import type { StaticDataTableColumn } from "../static-data/static-data";
import type { RowAction } from "./row-actions.definition";
import { RowActionsMenuContent } from "./row-actions-menu-content";

/** {@link RowActionsMenu} の props。 */
export type RowActionsMenuProps<Row> = {
  /** 行に対して提供する操作を組み立てる。 */
  actions: (row: Row) => readonly RowAction[];
  /** 操作の対象となる行。 */
  row: Row;
  /**
   * trigger（icon のみ）の唯一のアクセシブルな名前。行を特定できる文言を返さないと、同じ名前の
   * 操作が行数ぶん並ぶ。
   */
  triggerLabel: (row: Row) => string;
};

/**
 * 行操作の定義を DropdownMenu へ展開する sugar。
 *
 * @remarks
 * 一覧の行ごとに同じ操作構成を繰り返すための薄い合成層で、取得・保存・遷移先の決定・確認 UI は
 * 持たない。`command` の実行内容と、削除など不可逆操作の確認 (`AlertDialog`) は呼び出し元が扱う。
 * 行の束縛も呼び出し元の責務で、`actions` が受け取った行に対して確定済みの `href` と `onSelect`
 * を返す。
 *
 * `link` だけで構成すれば Server Component から使える。`command` は関数を保持するため、
 * 呼び出し元が Client Component である必要がある。
 *
 * `command` の `onSelect` は、メニューが閉じて focus が trigger へ戻ってから呼ぶ。確認の面を開く
 * `command` でも、面を閉じた後の focus がこの trigger へ戻る。
 *
 * **操作が 1 つも無い行には trigger ごと出さない。** `actions` が空を返すと `null` になる。
 *
 * @typeParam Row - 1 行が表す値の型。
 *
 * @see Storybook `Sugar/Table/RowActions`
 */
export function RowActionsMenu<Row>({ actions, row, triggerLabel }: RowActionsMenuProps<Row>) {
  const items = actions(row);

  if (items.length === 0) {
    return null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost">
          <EllipsisIcon />
          <span className="sr-only">{triggerLabel(row)}</span>
        </Button>
      </DropdownMenuTrigger>
      <RowActionsMenuContent items={items} />
    </DropdownMenu>
  );
}

/** {@link rowActionsColumn} の設定。 */
export type RowActionsColumnOptions<Row> = {
  /** 行に対して提供する操作を組み立てる。 */
  actions: (row: Row) => readonly RowAction[];
  /**
   * 読み上げ用の列見出し。視覚的には隠す。
   *
   * @defaultValue "操作"
   */
  header?: ReactNode;
  /**
   * 列の識別子。
   *
   * @defaultValue "row-actions"
   */
  id?: string;
  /** trigger のアクセシブルな名前。 */
  triggerLabel: (row: Row) => string;
  /**
   * 列幅。
   *
   * @defaultValue "3rem"
   */
  width?: CSSProperties["width"];
};

/**
 * 行操作の定義から、`StaticDataTable` の操作列を組み立てる sugar。
 *
 * @remarks
 * 一つの設定から、列の幅・見出し・alignment と、全行ぶんの `RowActionsMenu` を展開する。
 *
 * @example
 * ```tsx
 * const actions = rowActionsColumn<User>({
 *   triggerLabel: (user) => `${user.name} の操作`,
 *   actions: (user) => [
 *     {
 *       id: "edit",
 *       kind: ROW_ACTION_KIND.LINK,
 *       label: "編集する",
 *       href: `/admin/users/${user.id}`,
 *     },
 *   ],
 * });
 *
 * <StaticDataTable columns={[...columns, actions]} getRowKey={(user) => user.id} rows={users} />
 * ```
 *
 * @typeParam Row - 1 行が表す値の型。
 * @returns `StaticDataTable` へ渡す操作列の定義。
 *
 * @see Storybook `Sugar/Table/RowActions`
 */
export function rowActionsColumn<Row>({
  actions,
  header = "操作",
  id = "row-actions",
  triggerLabel,
  width = "3rem",
}: RowActionsColumnOptions<Row>): StaticDataTableColumn<Row> {
  return {
    align: "end",
    cell: (row) => <RowActionsMenu actions={actions} row={row} triggerLabel={triggerLabel} />,
    header: <span className="sr-only">{header}</span>,
    id,
    width,
  };
}
