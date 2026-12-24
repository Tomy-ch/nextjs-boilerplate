import { describe, expect, it } from "vitest";

import { excerpt, isCorrective, looksSecret, selectCandidates, selectMaterial } from "./candidates";
import type { Event } from "./events";

function prompt(at: number, text: string): Event {
  return { at, kind: "prompt", text };
}

describe("looksSecret", () => {
  // ----- 正常系 -----
  it("ふつうの本文を秘密と見なさない", () => {
    expect(looksSecret("token の扱いを直したい")).toBe(false);
    expect(looksSecret("cwd を確認する")).toBe(false);
  });

  // ----- 異常系 -----
  it("鍵らしき形を秘密と見なす", () => {
    expect(looksSecret("ghp_0123456789abcdefghij")).toBe(true);
    expect(looksSecret("SONAR_TOKEN=abcdefghijklmnop")).toBe(true);
    expect(looksSecret("https://user:pw12345@example.com")).toBe(true);
    expect(looksSecret("-----BEGIN RSA PRIVATE KEY-----")).toBe(true);
  });
});

describe("isCorrective", () => {
  // ----- 正常系 -----
  it("是正の語を含む発話を拾う", () => {
    expect(isCorrective("そうじゃなくて、こっち")).toBe(true);
  });

  // ----- 異常系 -----
  it("是正の語が無ければ拾わない", () => {
    expect(isCorrective("ありがとう")).toBe(false);
  });
});

describe("excerpt", () => {
  // ----- 正常系 -----
  it("空白を潰して 1 行にする", () => {
    expect(excerpt("  a\n\n b  ", 100)).toBe("a b");
  });

  // ----- 異常系 -----
  it("長い本文を切り詰め、切ったことを示す", () => {
    expect(excerpt("abcdef", 3)).toBe("abc…");
  });
});

describe("selectCandidates", () => {
  // ----- 正常系 -----
  it("是正を最上位に置く", () => {
    const events: Event[] = [
      prompt(10, "ふつうの依頼"),
      prompt(20, "そうじゃなくて"),
      { at: 30, kind: "tool_result", ok: false },
      prompt(40, "ではもう一度"),
    ];
    const found = selectCandidates(events);

    expect(found[0]).toMatchObject({ at: 20, reason: "是正" });
  });

  it("中断の直前の発話を拾う", () => {
    const found = selectCandidates([prompt(10, "走らせて"), { at: 20, kind: "interrupt" }]);

    expect(found).toEqual([{ at: 10, reason: "中断の直前", text: "走らせて" }]);
  });

  it("失敗の直後の発話を拾う", () => {
    const found = selectCandidates([
      { at: 10, kind: "tool_result", ok: false },
      prompt(20, "なるほど"),
    ]);

    expect(found).toEqual([{ at: 20, reason: "失敗の直後", text: "なるほど" }]);
  });

  it("同じ発話を 2 つの理由で重ねない", () => {
    const found = selectCandidates([prompt(10, "違うよ"), { at: 20, kind: "interrupt" }]);

    expect(found).toEqual([{ at: 10, reason: "是正", text: "違うよ" }]);
  });

  // ----- 異常系 -----
  it("秘密らしき発話を候補にしない", () => {
    expect(selectCandidates([prompt(10, "違う。ghp_0123456789abcdefghij を使え")])).toEqual([]);
  });

  it("上限を超えたぶんを落とす", () => {
    const events = [prompt(10, "違う 1"), prompt(20, "違う 2"), prompt(30, "違う 3")];

    expect(selectCandidates(events, 2)).toHaveLength(2);
    expect(selectCandidates(events, 0)).toEqual([]);
  });

  it("該当が無ければ空にする", () => {
    expect(selectCandidates([prompt(10, "ありがとう")])).toEqual([]);
  });

  it("直前に発話が無い中断は候補を生まない", () => {
    expect(selectCandidates([{ at: 10, kind: "interrupt" }, prompt(20, "その後の話")])).toEqual([]);
  });

  it("直後に発話が無い失敗は候補を生まない", () => {
    expect(
      selectCandidates([prompt(10, "先の話"), { at: 20, kind: "tool_result", ok: false }]),
    ).toEqual([]);
  });
});

describe("selectMaterial", () => {
  const skill = (at: number): Event => ({ at, kind: "command", name: "commit" });

  // ----- 正常系 -----
  it("摩擦の兆候に経緯の発話を添え、同じ発話は 1 度だけ渡す", () => {
    expect(selectMaterial([prompt(10, "進めて"), skill(15), prompt(20, "違うよ")])).toEqual([
      { at: 10, reason: "スキルの前後", text: "進めて" },
      { at: 20, reason: "是正", text: "違うよ" },
    ]);
  });

  it("上限を超えたら、摩擦の兆候を最優先で残す", () => {
    const many = Array.from({ length: 50 }, (_, index) => prompt(index + 1, "進めて"));
    const found = selectMaterial([...many, prompt(60, "違うよ")]);

    expect(found).toHaveLength(40);
    expect(found.at(-1)).toEqual({ at: 60, reason: "是正", text: "違うよ" });
  });

  it("摩擦の兆候が無ければ、スキルの前後とそれ以外の発話を時刻順に渡す", () => {
    const events = [
      prompt(40, "ありがとう"),
      prompt(10, "調べて"),
      prompt(20, "直して"),
      skill(25),
    ];

    expect(selectMaterial([...events, prompt(30, "次へ")])).toEqual([
      { at: 10, reason: "通常の発話", text: "調べて" },
      { at: 20, reason: "スキルの前後", text: "直して" },
      { at: 30, reason: "スキルの前後", text: "次へ" },
      { at: 40, reason: "通常の発話", text: "ありがとう" },
    ]);
  });

  it("上限を超えたら、スキルの前後を優先して残す", () => {
    const many = Array.from({ length: 50 }, (_, index) => prompt(index + 1, "進めて"));
    const found = selectMaterial([...many, skill(49)]);

    expect(found).toHaveLength(40);
    expect(found.slice(-2)).toMatchObject([
      { at: 49, reason: "スキルの前後" },
      { at: 50, reason: "スキルの前後" },
    ]);
  });

  // ----- 異常系 -----
  it("渡せる発話が無ければ空にする", () => {
    expect(selectMaterial([skill(10)])).toEqual([]);
    expect(selectMaterial([{ at: 10, kind: "prompt" }, prompt(20, "")])).toEqual([]);
    expect(selectMaterial([prompt(10, "ghp_0123456789abcdefghij を使って")])).toEqual([]);
  });
});
