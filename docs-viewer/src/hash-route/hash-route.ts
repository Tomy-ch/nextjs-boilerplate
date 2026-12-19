import type { PortalGroup } from "../docs-json/docs-json";

/**
 * `#/<group>/<section>` が指す位置。
 *
 * `groupSlug` が本文へ出す group を決め、`sectionSlug` はその group 内で送る先の見出しを表す。
 * section を指さないハッシュでは `sectionSlug` が `null` になり、group の先頭が表示される。
 */
export type HashRoute = {
  groupSlug: string;
  sectionSlug: string | null;
};

/**
 * 位置ハッシュを解釈する。
 *
 * @remarks
 * 表示状態の復元にハッシュを使う理由は [README](../../README.md#view-state-and-routing) を参照。
 *
 * @param hash - 現在の位置ハッシュ。
 * @returns group と section の slug。section が未指定なら `sectionSlug` は `null`。
 */
export function parseHashRoute(hash: string): HashRoute {
  /* istanbul ignore next -- `split` は必ず 1 要素以上を返すため、先頭の既定値は到達しない。
     `noUncheckedIndexedAccess` の下で型を絞るためだけに置いている。 */
  const [groupSlug = "", sectionSlug = ""] = hash.replace(/^#\/?/, "").split("/");

  return { groupSlug, sectionSlug: sectionSlug || null };
}

/**
 * 表示先を指す位置ハッシュを組み立てる。
 *
 * @param groupSlug - 表示する group の slug。
 * @param sectionSlug - group 内の移動先。省略時は group の先頭を指します。
 * @returns `#/<group>` または `#/<group>/<section>` 形式のハッシュ。
 */
export function formatHashRoute(groupSlug: string, sectionSlug?: string): string {
  return sectionSlug ? `#/${groupSlug}/${sectionSlug}` : `#/${groupSlug}`;
}

/**
 * 実際に表示する group の slug を決める。
 *
 * @remarks
 * 表示可能な group から選ぶ理由は [README](../../README.md#view-state-and-routing) を参照。
 *
 * @param groups - 表示可能な group の一覧。
 * @param requestedSlug - 位置ハッシュで指定された group の slug。
 * @returns 指定された group の slug。見つからなければ先頭の slug、候補がなければ `null`。
 */
export function resolveActiveGroupSlug(
  groups: readonly PortalGroup[],
  requestedSlug: string,
): string | null {
  const requested = groups.find((group) => group.slug === requestedSlug);

  return requested?.slug ?? groups[0]?.slug ?? null;
}
