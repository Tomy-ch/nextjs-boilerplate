import type { ComponentProps, ReactNode } from "react";
import { useCallback } from "react";

import { cn } from "@/components/cn";
import { Button } from "@/components/design-system/action/button/button";
import { CheckboxClient } from "@/components/design-system/form/checkbox-client/checkbox-client";
import {
  SELECTION_TOOLBAR_POSITION,
  SELECTION_TOOLBAR_POSITION_CLASS,
  type SelectionToolbarPosition,
} from "./selection-toolbar.definition";

/** {@link SelectAllCheckbox} の props。 */
export type SelectAllCheckboxProps = Omit<
  ComponentProps<typeof CheckboxClient>,
  "checked" | "onCheckedChange"
> & {
  /** いま選択されている件数。 */
  selectedCount: number;
  /** 選択できる全件数。 */
  totalCount: number;
  /** すべて選択する / すべて外す。 */
  onSelectAllChange: (selectAll: boolean) => void;
  /**
   * 全選択 checkbox のアクセシブルな名前。
   *
   * @defaultValue "すべて選択"
   */
  label?: string;
};

/**
 * 一覧の全件を選択・解除する checkbox。
 *
 * @remarks
 * 一部だけ選ばれているときは indeterminate になり、そこから押すと全選択にする。選択状態そのものは
 * 持たない。件数を受け取り、変更を呼び出し元へ返す。
 *
 * @see Storybook `Container/SelectionToolbar`
 */
export function SelectAllCheckbox({
  selectedCount,
  totalCount,
  onSelectAllChange,
  label = "すべて選択",
  ...props
}: SelectAllCheckboxProps) {
  const allSelected = totalCount > 0 && selectedCount === totalCount;
  const checked = selectedCount === 0 ? false : allSelected || "indeterminate";
  const toggleAll = useCallback(
    () => onSelectAllChange(!allSelected),
    [allSelected, onSelectAllChange],
  );

  return (
    <CheckboxClient
      aria-label={label}
      checked={checked}
      data-slot="select-all-checkbox"
      disabled={totalCount === 0}
      onCheckedChange={toggleAll}
      {...props}
    />
  );
}

/** {@link SelectionToolbar} の props。 */
export type SelectionToolbarProps = ComponentProps<"div"> & {
  /** いま選択されている件数。 */
  selectedCount: number;
  /** 選択できる全件数。渡すと「全 N 件中」を添える。 */
  totalCount?: number;
  /**
   * 件数の単位。「件」「人」など。
   *
   * @defaultValue "件"
   */
  unit?: string;
  /** 選択を解除する操作。渡すと解除ボタンを表示する。 */
  onClearSelection?: () => void;
  /**
   * 操作を出す位置。
   *
   * @defaultValue {@link SELECTION_TOOLBAR_POSITION.INLINE}
   */
  position?: SelectionToolbarPosition;
  /** 選択した対象への操作。 */
  children?: ReactNode;
};

/**
 * 選択された件数と、その選択に対して行える操作をまとめる領域。
 *
 * @remarks
 * 何も選ばれていないときも要素を残し、中身が空のあいだは高さも枠も持たない。操作の領域には件数を
 * 含む名前を `fieldset` の group として与える。
 *
 * `sticky` / `fixed` は内容の上へ重なるため、`fixed` では最後の項目が隠れないよう本文側に下余白を
 * 置くのは呼び出し元の責務。業務操作の実行・権限の判定・確認 dialog は持たない。
 *
 * @see Storybook `Container/SelectionToolbar`
 */
export function SelectionToolbar({
  className,
  selectedCount,
  totalCount,
  unit = "件",
  onClearSelection,
  position = SELECTION_TOOLBAR_POSITION.INLINE,
  children,
  ...props
}: SelectionToolbarProps) {
  const hasSelection = selectedCount > 0;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 text-sm",
        hasSelection && SELECTION_TOOLBAR_POSITION_CLASS[position],
        className,
      )}
      data-position={position}
      data-selected={hasSelection}
      data-slot="selection-toolbar"
      {...props}
    >
      <p aria-live="polite" data-slot="selection-toolbar-count">
        {hasSelection ? formatSelection(selectedCount, totalCount, unit) : null}
      </p>
      {hasSelection ? (
        <fieldset
          aria-label={`選択した ${selectedCount} ${unit}への操作`}
          className="flex min-w-0 flex-wrap items-center gap-2"
          data-slot="selection-toolbar-actions"
        >
          {children}
          {onClearSelection === undefined ? null : (
            <Button onClick={onClearSelection} size="sm" type="button" variant="ghost">
              選択を解除
            </Button>
          )}
        </fieldset>
      ) : null}
    </div>
  );
}

/**
 * 母数が分かるときだけ添える。選択の意味は全体との比で変わる。
 *
 * @param selectedCount - いま選択されている件数。
 * @param totalCount - 選択できる全件数。渡さなければ母数を添えない。
 * @param unit - 件数の単位。
 * @returns 選択中であることを伝える文言。
 */
function formatSelection(selectedCount: number, totalCount: number | undefined, unit: string) {
  if (totalCount === undefined) return `${selectedCount} ${unit}を選択中`;

  return `全 ${totalCount} ${unit}中 ${selectedCount} ${unit}を選択中`;
}
