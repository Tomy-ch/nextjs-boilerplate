"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

import { SearchFieldClient } from "@/components/design-system/form/search-field-client/search-field-client";
import { SEARCH_FIELD_COMMIT } from "@/components/design-system/form/search-field-client/search-field-client.definition";

import { type AdminProductListConditions, toConditionHref } from "../../query";

/** `AdminProductKeywordField` の props。 */
export type AdminProductKeywordFieldProps = {
  /** いま効いている条件。押しても結果が変わらないかの判断と、飛び先の組み立てに使う。 */
  conditions: AdminProductListConditions;
};

/**
 * 管理側の商品一覧の検索欄。
 *
 * @remarks
 * **打鍵では検索しません。** 理由は
 * [画面要件](../../../../../../../docs/spec/route/admin/products/page.screen.md)（When a Condition Takes Effect）。
 *
 * 入力の保持はこの欄自身が持ちます。まとめて確定する条件が他に無いためで、確定した検索語は
 * URL が持ちます。
 *
 * **URL の変化を「自分が送ったもの」と「外から来たもの」で区別します。** 外から来た変化
 * （chip の解除）でだけ下書きを揃えます。
 *
 * **空のまま押せるのは、いま検索語が効いているときだけです。**
 *
 * @param props - {@link AdminProductKeywordFieldProps} を受け取る。
 *
 * @see Storybook `Features/Admin/Products/List/KeywordField`
 */
export function AdminProductKeywordField({ conditions }: AdminProductKeywordFieldProps) {
  const router = useRouter();
  const [draft, setDraft] = useState(conditions.keyword);
  const [seen, setSeen] = useState(conditions.keyword);
  const [sent, setSent] = useState<string | null>(null);

  if (seen !== conditions.keyword) {
    setSeen(conditions.keyword);

    if (sent === conditions.keyword) {
      setSent(null);
    } else {
      setDraft(conditions.keyword);
    }
  }

  const search = useCallback(
    (value: string) => {
      const keyword = value.trim();

      setSent(keyword);
      router.push(toConditionHref({ ...conditions, keyword }));
    },
    [conditions, router],
  );

  return (
    <SearchFieldClient
      className="max-w-xs flex-1"
      commit={SEARCH_FIELD_COMMIT.SUBMIT}
      label="商品名・説明で探す"
      onSearch={search}
      onValueChange={setDraft}
      placeholder="商品名・説明で探す"
      submitDisabled={draft.trim() === "" && conditions.keyword === ""}
      value={draft}
    />
  );
}
