import type { PortalGroup, PortalItem } from "../docs-json/docs-json";

/** 検索対象の項目と、その所属を示す section 名および group 名。 */
export type SearchEntry = PortalItem & {
  sectionTitle: string;
  groupTitle: string;
};

export const searchKeys = ["name", "sectionTitle", "groupTitle", "source", "path"] as const;

/**
 * 表示中の group から検索コーパスを組む。
 *
 * @remarks
 * subgroup の項目も含めます。検索対象の決め方は [README](../../README.md#view-state-and-routing) を参照。
 *
 * @param groups - 言語で絞り込んだ表示中の group。
 * @returns subgroup の項目も含め、所属する section 名と group 名を加えた検索項目の一覧。
 */
export function buildSearchCorpus(groups: readonly PortalGroup[]): SearchEntry[] {
  const entries: SearchEntry[] = [];

  for (const group of groups) {
    for (const section of group.sections) {
      const items = [...section.items, ...(section.subgroups ?? []).flatMap((sub) => sub.items)];

      for (const item of items) {
        entries.push({ ...item, sectionTitle: section.title, groupTitle: group.title });
      }
    }
  }

  return entries;
}
