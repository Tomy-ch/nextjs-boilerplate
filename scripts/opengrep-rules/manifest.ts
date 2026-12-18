// SAST が読むルール集合の固定。ここはデータだけを持ち、取得と検証は index.ts が担う。
// レジストリからルールを引かない理由は [workflows の README](../../.github/workflows/README.md#do-not-pull-sast-rules-from-a-registry)。

/** ルールの供給元（GitHub のリポジトリ）。 */
export const RULES_REPO = "opengrep/opengrep-rules";

/**
 * 固定した commit と digest を持つロックファイル（リポジトリルート相対）。
 *
 * @remarks
 * **値をソースへ書かないのは、人が digest を手で写す工程を作らないためです。** `--resolve` が
 * 書き、取得側が読む。同じ形を `.github/actions-pin.toml` と `docker/images-pin.toml` が採って
 * います。
 *
 * キーは `<repo>@<commit>` で、値は取り出したルール集合の digest です。**digest はアーカイブ
 * ではなく取り出した YAML の集合に対して取ります**（理由は
 * [workflows の README](../../.github/workflows/README.md#extraction-is-decided-by-three-constraints)）。
 */
export const RULES_LOCK_FILE = "opengrep-rules-pin.toml";

/** {@link RULES_LOCK_FILE} の文法。 */
export const RULES_LOCK_FORMAT = {
  entryLabel: '"<repo>@<commit>" = "<digest>"',
  value: /^[0-9a-f]{64}$/,
  valueLabel: "取り出したルール集合の SHA-256",
  header: [
    "# SAST が読むルール集合の固定（SSOT）。",
    "# pnpm exec tsx scripts/opengrep-rules --resolve で解決し、make sast が読む。",
    "# 値は取り出した YAML の集合に対する digest で、アーカイブのものではない。",
  ],
} as const;

/**
 * ルールを展開する先（リポジトリルート相対）。
 *
 * @remarks
 * **このパスは opengrep が付ける rule id の接頭辞になります**（`tmp.opengrep-rules.javascript.…`）。
 * code scanning の alert はその id で同定されるため、動かすと既存の alert が一斉に別物になり、
 * 解決済みのものが開き直します。動かすときはそれを承知で動かしてください。
 */
export const RULES_DIR = "tmp/opengrep-rules";

/**
 * 取り出す言語。
 *
 * @remarks
 * 置き場は検体（意図的に脆弱なソース）を抱えているため、言語で絞り、さらに selection.ts が
 * YAML だけを選んでから展開します（理由は
 * [workflows の README](../../.github/workflows/README.md#extraction-is-decided-by-three-constraints)）。
 */
export const RULES_LANGUAGES = ["javascript", "typescript"] as const;

/**
 * 取り出す分類。
 *
 * @remarks
 * `security/` だけを採り、その下の `audit/` は捨てます（理由は
 * [workflows の README](../../.github/workflows/README.md#extraction-is-decided-by-three-constraints)）。
 */
export const RULES_CATEGORY = "security";

/** {@link RULES_CATEGORY} の下で捨てる分類。 */
export const RULES_EXCLUDED_CATEGORY = "audit";
