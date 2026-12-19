"use client";

import { useCallback } from "react";

import { SearchFieldClient } from "@/components/design-system/form/search-field-client/search-field-client";
import { SEARCH_FIELD_COMMIT } from "@/components/design-system/form/search-field-client/search-field-client.definition";

import {
  FILTER_KEY,
  type ProductListSelection,
  toSelectedValue,
} from "../../../facade/list-url/list-url";
import { useProductFilterDraft } from "../../filter-draft";

/** `ProductKeywordField` の props。 */
export type ProductKeywordFieldProps = {
  /** いま一覧に効いている条件。押しても結果が変わらないかの判断に使う。 */
  selection: ProductListSelection;
};

/**
 * キーワードの入力欄。
 *
 * @remarks
 * 打鍵では検索せず、確定の操作で反映します。入力の保持は画面の下書きに預け、空のまま押せるのは
 * 検索語が効いているときだけです。理由は
 * [画面要件](../../../../../../docs/spec/route/shop/products/page.screen.md#search-field) が持ちます。
 */
export function ProductKeywordField({ selection }: ProductKeywordFieldProps) {
  "use memo";

  const { draft, change, apply } = useProductFilterDraft();

  const setKeyword = useCallback(
    (value: string) => {
      change({ ...draft, [FILTER_KEY.KEYWORD]: value });
    },
    [change, draft],
  );

  const keyword = toSelectedValue(draft, FILTER_KEY.KEYWORD);

  return (
    <SearchFieldClient
      className="max-w-xs flex-1"
      commit={SEARCH_FIELD_COMMIT.SUBMIT}
      label="商品名・説明で探す"
      onSearch={apply}
      onValueChange={setKeyword}
      placeholder="商品名・説明で探す"
      submitDisabled={keyword === "" && toSelectedValue(selection, FILTER_KEY.KEYWORD) === ""}
      value={keyword}
    />
  );
}
