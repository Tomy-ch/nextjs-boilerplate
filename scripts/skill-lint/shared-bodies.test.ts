import { describe, expect, it } from "vitest";

import {
  checkSharedBodies,
  hashSharedBody,
  isSharedBody,
  parseSharedDeclaration,
  SHARED_DECLARATION,
} from "./shared-bodies";

const ENTRY = ".claude/skills/cluster-lead/SKILL.md";
const REFERENCE = ".claude/skills/cluster-lead/references/merge-queue.md";
const HASH = "e3bb7dc74c2f6ee2e835480b7f67718e3ce9bf84efeba8213127a93f5ef838a0";
const OTHER = "0".repeat(64);

describe("isSharedBody", () => {
  // ----- 正常系 -----
  it.each([
    ".claude/skills/cluster-bootstrap/SKILL.md",
    ".claude/skills/cluster-lead/references/merge-queue.md",
    ".claude/skills/cluster-worker/references/localization.md",
    ".claude/skills/cluster-lead/references/non-local-merge.md",
  ])("クラスタのスキルの canonical を共通の本文とする: %s", (file) => {
    expect(isSharedBody(file)).toBe(true);
  });

  it.each([
    [".claude/skills/cluster-lead/SKILL.ja.md", "ミラー"],
    [".claude/skills/cluster-bootstrap/references/local.md", "固有の文書"],
    [".claude/skills/cluster-lead/references/local-merge.md", "固有の文書"],
    [".claude/skills/commit/SKILL.md", "ほかのスキル"],
    [".claude/skills/cluster-other/SKILL.md", "名前が似たスキル"],
    [".claude/skills/cluster-leader/SKILL.md", "名前の前方だけが一致するスキル"],
    [".codex/skills/cluster-lead/SKILL.md", "Codex のスキル"],
    ["docs/.claude/skills/cluster-lead/SKILL.md", "途中に現れるパス"],
    [".claude/skills/cluster-lead/SKILL.md.bak", "末尾が違うファイル"],
  ])("共通の本文に数えない: %s（%s）", (file) => {
    expect(isSharedBody(file)).toBe(false);
  });
});

describe("hashSharedBody", () => {
  // ----- 正常系 -----
  it("SKILL.md は frontmatter を除いた本文のハッシュを返す", () => {
    expect(hashSharedBody(ENTRY, "---\nname: x\n---\n# 本文\n")).toBe(HASH);
    expect(hashSharedBody(ENTRY, "---\nname: y\n---\n# 本文\n")).toBe(HASH);
  });

  it("改行を LF に揃えてから取る", () => {
    expect(hashSharedBody(ENTRY, "---\r\nname: x\r\n---\r\n# 本文\r\n")).toBe(HASH);
    expect(hashSharedBody(REFERENCE, "# 本文\r\n")).toBe(HASH);
  });

  it("SKILL.md 以外は、先頭が区切り線でもすべてを本文とする", () => {
    expect(hashSharedBody(REFERENCE, "---\nname: x\n---\n# 本文\n")).toBe(
      "992efa851483e52ccc5e0ee8ad5bbd1e70c8d1cdd2fb2c34259145c151904f94",
    );
  });

  it("下の階層の SKILL.md は、先頭の区切り線も本文とする", () => {
    const nested = ".claude/skills/cluster-lead/references/SKILL.md";

    expect(hashSharedBody(nested, "---\nname: x\n---\n# 本文\n")).toBe(
      "992efa851483e52ccc5e0ee8ad5bbd1e70c8d1cdd2fb2c34259145c151904f94",
    );
  });

  it("frontmatter の直後の空行は本文に含める", () => {
    expect(hashSharedBody(ENTRY, "---\nname: x\n---\n\n# 本文\n")).toBe(
      "d57b5e624d24701dd11b8b0123ed4594e9458fbc9d6d3f51338bae8cccb29b8e",
    );
  });

  it("閉じていない frontmatter は本文として残す", () => {
    expect(hashSharedBody(ENTRY, "---\n# 本文\n")).toBe(
      "4800520aaeb640c17d27b1ffc401152f2d68e51570caa2d2f28417d97b2614f8",
    );
  });
});

describe("parseSharedDeclaration", () => {
  // ----- 正常系 -----
  it("コメントと空行を除き、パスとハッシュの対応を返す", () => {
    const content = `# 説明\n\n"${ENTRY}" = "${HASH}"\r\n"${REFERENCE}" = "${OTHER}"\n`;

    expect([...parseSharedDeclaration(content)]).toEqual([
      [ENTRY, HASH],
      [REFERENCE, OTHER],
    ]);
  });

  // ----- 異常系 -----
  it.each([
    ["[core]", "表の見出し"],
    [`"${ENTRY}" = "${HASH.toUpperCase()}"`, "大文字のハッシュ"],
    [`"${ENTRY}" = "${HASH.slice(1)}"`, "短いハッシュ"],
    [`"${ENTRY}" = "${HASH}" # 注`, "行末のコメント"],
    [`"${ENTRY}" = "${HASH}0"`, "長いハッシュ"],
    [`x "${ENTRY}" = "${HASH}"`, "行頭の余分な文字"],
  ])("決めた形でない行を、行番号を示して拒む: %s（%s）", (line) => {
    expect(() => parseSharedDeclaration(`# 説明\n${line}\n`)).toThrow(/^2 行目が/);
  });

  it.each([
    [HASH, "同じハッシュ"],
    [OTHER, "違うハッシュ"],
  ])("同じパスの 2 回目の宣言を拒む: %s（%s）", (second) => {
    const content = `"${ENTRY}" = "${HASH}"\n"${ENTRY}" = "${second}"\n`;

    expect(() => parseSharedDeclaration(content)).toThrow(`2 行目の ${ENTRY} は 2 回目の宣言です`);
  });

  it("宣言が 1 件も無ければ拒む", () => {
    expect(() => parseSharedDeclaration("# 説明だけ\n")).toThrow(/1 件もありません/);
  });
});

describe("checkSharedBodies", () => {
  // ----- 正常系 -----
  it("本文と宣言がすべて一致すれば何も返さない", () => {
    expect(checkSharedBodies(new Map([[ENTRY, HASH]]), new Map([[ENTRY, HASH]]))).toEqual([]);
  });

  // ----- 異常系 -----
  it("ハッシュが違う本文を、いまのハッシュを添えて返す", () => {
    expect(checkSharedBodies(new Map([[ENTRY, OTHER]]), new Map([[ENTRY, HASH]]))).toEqual([
      { file: ENTRY, message: expect.stringContaining(OTHER) },
    ]);
  });

  it("宣言に無い本文を返す", () => {
    const hashes = new Map([
      [ENTRY, HASH],
      [REFERENCE, OTHER],
    ]);

    expect(checkSharedBodies(hashes, new Map([[ENTRY, HASH]]))).toEqual([
      { file: REFERENCE, message: expect.stringContaining("宣言がありません") },
    ]);
  });

  it("宣言にだけ在る本文を、宣言の側の違反として返す", () => {
    const declared = new Map([
      [ENTRY, HASH],
      [REFERENCE, OTHER],
    ]);

    expect(checkSharedBodies(new Map([[ENTRY, HASH]]), declared)).toEqual([
      { file: SHARED_DECLARATION, message: `宣言した ${REFERENCE} がありません` },
    ]);
  });

  it("違反が重なれば、すべて返す", () => {
    const hashes = new Map([
      [ENTRY, OTHER],
      [REFERENCE, OTHER],
    ]);
    const declared = new Map([
      [ENTRY, HASH],
      ["missing.md", HASH],
    ]);

    expect(checkSharedBodies(hashes, declared).map(({ file }) => file)).toEqual([
      ENTRY,
      REFERENCE,
      SHARED_DECLARATION,
    ]);
  });

  it("本文が 1 件も無ければ、照らしていないことを違反として返す", () => {
    expect(checkSharedBodies(new Map(), new Map([[ENTRY, HASH]]))).toEqual([
      { file: SHARED_DECLARATION, message: "共通の本文が 1 件も見つかりません" },
    ]);
  });
});
