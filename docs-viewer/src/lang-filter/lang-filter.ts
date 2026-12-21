import type { PortalGroup, PortalItem, PortalSection } from "../docs-json/docs-json";

/** 利用者が選べる表示言語。`docs.json` の項目言語（`en` / `ja` / `all`）とは別の軸。 */
export type PortalLang = "EN" | "JA";

/**
 * section に実際に適用する言語を決める。
 *
 * @remarks
 * section 単位で適用する理由は [README](../../README.md#filtering-by-display-language) を参照。
 *
 * @param items - section 直下の項目。
 * @param lang - 利用者が選んだ表示言語。
 * @returns `JA` が指定され、日本語の項目がある場合は `JA`。それ以外は `EN`。
 */
export function effectiveLangFor(items: readonly PortalItem[], lang: PortalLang): PortalLang {
  if (lang !== "JA") {
    return "EN";
  }

  return items.some((item) => item.lang === "ja") ? "JA" : "EN";
}

/**
 * 決定済みの表示言語で項目を絞る。
 *
 * @param items - 絞り込む項目。
 * @param effectiveLang - section に適用する表示言語。
 * @returns 全言語共通の項目を先頭に置き、指定言語の項目を続けた配列。
 */
export function filterItemsByLang(
  items: readonly PortalItem[],
  effectiveLang: PortalLang,
): PortalItem[] {
  const always = items.filter((item) => item.lang === "all");
  const target = effectiveLang === "EN" ? "en" : "ja";

  return [...always, ...items.filter((item) => item.lang === target)];
}

/**
 * section と配下の subgroup に同じ表示言語を適用する。
 *
 * @param section - 絞り込む section。
 * @param lang - 利用者が選んだ表示言語。
 * @returns 項目を絞り込み、空の subgroup を除いた section。
 */
function filterSection(section: PortalSection, lang: PortalLang): PortalSection {
  const sectionLang = effectiveLangFor(section.items, lang);
  const subgroups = section.subgroups
    ?.map((subgroup) => ({
      title: subgroup.title,
      items: filterItemsByLang(subgroup.items, sectionLang),
    }))
    .filter((subgroup) => subgroup.items.length > 0);

  return {
    id: section.id,
    slug: section.slug,
    title: section.title,
    items: filterItemsByLang(section.items, sectionLang),
    subgroups: subgroups ?? null,
  };
}

/**
 * 表示言語で group / section / subgroup を絞り込み、空になったものを落とす。
 *
 * @remarks
 * 絞り込み後に残る section の条件は [README](../../README.md#filtering-by-display-language) を参照。
 *
 * @param groups - 絞り込む group の一覧。
 * @param lang - 利用者が選んだ表示言語。
 * @returns 項目または subgroup が残る section と、それを含む group の一覧。
 */
export function applyLangFilter(groups: readonly PortalGroup[], lang: PortalLang): PortalGroup[] {
  return groups
    .map((group) => ({
      title: group.title,
      slug: group.slug,
      sections: group.sections
        .map((section) => filterSection(section, lang))
        .filter((section) => section.items.length > 0 || (section.subgroups?.length ?? 0) > 0),
    }))
    .filter((group) => group.sections.length > 0);
}
