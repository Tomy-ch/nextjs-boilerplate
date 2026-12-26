import { describe, expect, it } from "vitest";

import { selectCandidates } from "./candidates";
import type { Observation } from "./observation";
import {
  BODY_SECTIONS,
  buildPrompt,
  containsQuote,
  dropSecretSections,
  FINDING_KINDS,
  IMPROVEMENT_SECTION,
  issueLabels,
  kindLabels,
  parseSections,
  parseSummary,
  readingGap,
} from "./summarize";

const OBSERVATION: Observation = {
  windowId: "w1-x",
  openedAt: 0,
  closedAt: 100,
  phases: [{ from: "openedAt", to: "commitAt", sec: 60 }],
  humanPrompts: 4,
  toolCalls: 20,
  toolFailures: 2,
  interrupts: 1,
};

describe("BODY_SECTIONS", () => {
  // ----- 正常系 -----
  it("週次が拾う節を含む", () => {
    expect(BODY_SECTIONS).toContain(IMPROVEMENT_SECTION);
  });
});

describe("IMPROVEMENT_SECTION", () => {
  // ----- 正常系 -----
  it("節の一覧と綴りが一致する", () => {
    expect(BODY_SECTIONS.filter((section) => section === IMPROVEMENT_SECTION)).toHaveLength(1);
  });
});

describe("FINDING_KINDS", () => {
  // ----- 正常系 -----
  it("重複を持たない", () => {
    expect(new Set(FINDING_KINDS).size).toBe(FINDING_KINDS.length);
  });
});

describe("buildPrompt", () => {
  // ----- 正常系 -----
  it("使ったスキルと回数を問いに含める", () => {
    expect(buildPrompt({ ...OBSERVATION, skills: { commit: 2, "submit-pr": 1 } }, [])).toContain(
      "スキルの呼び出し: commit 2, submit-pr 1",
    );
    expect(buildPrompt(OBSERVATION, [])).not.toContain("スキルの呼び出し:");
  });

  it("観測と候補と出力の形を並べる", () => {
    const prompt = buildPrompt(OBSERVATION, [{ at: 10, reason: "是正", text: "違うよ" }]);

    expect(prompt).toContain("窓 ID: w1-x");
    expect(prompt).toContain("人の発話: 4");
    expect(prompt).toContain("道具の失敗: 2");
    expect(prompt).toContain("段 openedAt → commitAt: 60 秒");
    expect(prompt).toContain("> 違うよ");
    expect(prompt).toContain(`## ${IMPROVEMENT_SECTION}`);
  });

  it("読み取れないことを書かせない指示を含む", () => {
    expect(buildPrompt(OBSERVATION, [])).toContain("読み取れないことは書かない");
  });

  it("窓の終了と PR の状態を区別し、区間から作業時間や開始前の作業を推測させない", () => {
    const prompt = buildPrompt(
      {
        ...OBSERVATION,
        phases: [
          { from: "openedAt", to: "commitAt", sec: 0 },
          { from: "commitAt", to: "prOpenedAt", sec: 192 },
          { from: "prOpenedAt", to: "closedAt", sec: 11_353 },
        ],
      },
      [],
    );

    expect(prompt).toContain("段 openedAt → commitAt: 0 秒");
    expect(prompt).toContain("段 prOpenedAt → closedAt: 11353 秒");
    expect(prompt).toContain(
      [
        "- closedAt は開発の窓の終了を表す。PR のクローズやマージは closedAt から判断しない。",
        "  prOpenedAt は PR の公開、mergedAt はマージを表す。打刻が無ければ、それだけで未実施とは判断しない。",
        "  区間の秒数は打刻間の経過時間であり、その段で実際に作業した時間として扱わない。",
        "  0 秒は秒単位の打刻が同じ値だったことを表す。窓が開く前に作業したとは判断しない。",
      ].join("\n"),
    );
  });

  it("是正の候補に直前の AI の返答を添えず、選出理由だけで訂正の対象を推測させない", () => {
    const candidates = selectCandidates([
      { at: 10, kind: "assistant", text: "青のままでよいですか" },
      { at: 20, kind: "prompt", text: "違う、緑にして" },
    ]);
    const prompt = buildPrompt(OBSERVATION, candidates);

    expect(prompt).toContain("`是正`\n  > 違う、緑にして");
    expect(prompt).not.toContain("青のままでよいですか");
    expect(prompt).toContain("直前の AI の返答は含まない");
    expect(prompt).toContain("「是正」という選出理由だけで訂正の対象を推測しない");
  });

  it("AI の読み違いの記載と分類に具体的な根拠を求める", () => {
    const prompt = buildPrompt(OBSERVATION, [{ at: 10, reason: "是正", text: "違うよ" }]);

    expect(prompt).toContain(
      "AI が何を読み違えたかを根拠から特定できる場合だけ、「AI の読み違い」に記載し、ai-misread に分類する",
    );
    expect(prompt).toContain(
      "特定できなければ「AI の読み違い」は「該当なし」とし、ai-misread を付けない。",
    );
  });

  it("短縮した SHA の参照を許す指示を含む", () => {
    expect(buildPrompt(OBSERVATION, [])).toContain("短縮したコミットの SHA は参照してよい");
  });

  // ----- 異常系 -----
  it("候補が無ければ、無いと書く", () => {
    expect(buildPrompt(OBSERVATION, [])).toContain("該当したターンはありません。");
  });

  it("観測できなかった項目を 0 として書かない", () => {
    const bare = buildPrompt({ windowId: "w1-x", openedAt: null, closedAt: null, phases: [] }, []);

    expect(bare).not.toContain("道具の失敗");
    expect(bare).not.toContain("中断:");
  });
});

describe("parseSections", () => {
  // ----- 正常系 -----
  it("既知の見出しの中身を取り出す", () => {
    expect(parseSections("## 摩擦\n本文\n\n## 根拠\n証拠")).toEqual({ 摩擦: "本文", 根拠: "証拠" });
  });

  // ----- 異常系 -----
  it("知らない見出しと、その中身を捨てる", () => {
    expect(parseSections("## 未知\n本文\n## 摩擦\nこちら")).toEqual({ 摩擦: "こちら" });
  });

  it("中身が空の節を落とす", () => {
    expect(parseSections("## 摩擦\n\n")).toEqual({});
  });
});

describe("parseSummary", () => {
  // ----- 正常系 -----
  it("節と分類を読み分ける", () => {
    const summary = parseSummary("## 摩擦\nゲートを 2 回回した\n\nkinds: skill, ci");

    expect(summary?.sections).toEqual({ 摩擦: "ゲートを 2 回回した" });
    expect(summary?.kinds).toEqual(["skill", "ci"]);
  });

  it("知らない分類を捨てる", () => {
    expect(parseSummary("## 摩擦\nx\n\nkinds: skill, 未知")?.kinds).toEqual(["skill"]);
  });

  it("分類の行が無くても節を読む", () => {
    expect(parseSummary("## 摩擦\nx")?.kinds).toEqual([]);
  });

  // ----- 異常系 -----
  it("既知の節が 1 つも無ければ、読解が無かったことにする", () => {
    expect(parseSummary("前置きだけ")).toBeUndefined();
    expect(parseSummary("")).toBeUndefined();
  });

  it("秘密らしき節を落とす", () => {
    const summary = parseSummary("## 根拠\nghp_0123456789abcdefghij\n\n## 摩擦\nx");

    expect(summary?.sections).toEqual({ 摩擦: "x" });
    expect(summary?.dropped).toEqual(["根拠"]);
  });

  it("鍵名を伴わない鍵を含む節を落とす", () => {
    const value = ["sk", "live", "abcdefghijklmnopqrstuvwx"].join("_");
    const summary = parseSummary(`## 結果\n${value} を使った\n\n## 摩擦\nx`);

    expect(summary?.sections).toEqual({ 摩擦: "x" });
    expect(summary?.dropped).toEqual(["結果"]);
  });

  it("すべての節を落としても、落とした節の名前を返す", () => {
    const mixed = "aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY";
    const summary = parseSummary(
      `## 結果\n${mixed}\n\n## 根拠\nghp_0123456789abcdefghij\n\nkinds: skill`,
    );

    expect(summary).toEqual({ sections: {}, kinds: ["skill"], dropped: ["結果", "根拠"] });
  });

  it("1 つだけの節を落とし、分類も無いときも、落とした節の名前を返す", () => {
    expect(parseSummary("## 根拠\nghp_0123456789abcdefghij")).toEqual({
      sections: {},
      kinds: [],
      dropped: ["根拠"],
    });
  });

  it("混ざった長い英数字を含む節だけを落とす", () => {
    const mixed = "aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY";
    const summary = parseSummary(`## 結果\n${mixed}\n\n## 摩擦\n${mixed.slice(1)}`);

    expect(summary?.sections).toEqual({ 摩擦: mixed.slice(1) });
    expect(summary?.dropped).toEqual(["結果"]);
  });

  it("候補にある 20 字の英数字だけを写した短い節を落とす", () => {
    const text = "この値 abcdefghij1234567890 を使ってほしい。長い依頼なので全体は引用しない";
    const summary = parseSummary("## 根拠\nabcdefghij1234567890\n\n## 摩擦\nx", [
      { at: 1, reason: "是正", text },
    ]);

    expect(summary?.sections).toEqual({ 摩擦: "x" });
    expect(summary?.dropped).toEqual(["根拠"]);
  });

  it("接頭辞の無い分類の行も、分類として読む", () => {
    const summary = parseSummary("## 摩擦\nx\n\nskill, ci");

    expect(summary?.kinds).toEqual(["skill", "ci"]);
    expect(summary?.sections["摩擦"]).toBe("x");
  });

  it("既知の分類だけの行でなければ、本文として残す", () => {
    const summary = parseSummary("## 摩擦\nskill, これは本文");

    expect(summary?.kinds).toEqual([]);
    expect(summary?.sections["摩擦"]).toBe("skill, これは本文");
  });

  it("候補の逐語を含む節を落とす", () => {
    const quote =
      "ここは 40 文字を超える十分に長い発話の逐語であり、引用されたらすぐに分かるものである";
    const summary = parseSummary(`## 根拠\n${quote}\n\n## 摩擦\nx`, [
      { at: 1, reason: "是正", text: quote },
    ]);

    expect(summary?.dropped).toEqual(["根拠"]);
    expect(summary?.sections).toEqual({ 摩擦: "x" });
  });

  it("本文の途中の `kinds:` を分類として読まない", () => {
    const summary = parseSummary("## 根拠\nkinds: skill と書かれていた\n\n## 摩擦\nx");

    expect(summary?.kinds).toEqual([]);
    expect(summary?.sections["根拠"]).toBe("kinds: skill と書かれていた");
  });
});

describe("dropSecretSections", () => {
  // ----- 正常系 -----
  it("秘密を含まない節を残す", () => {
    expect(dropSecretSections({ 摩擦: "ふつうの本文" })).toEqual({
      sections: { 摩擦: "ふつうの本文" },
      dropped: [],
    });
  });

  // ----- 異常系 -----
  it("候補の逐語を含む節を落とす", () => {
    const quote =
      "ここは 40 文字を超える十分に長い発話の逐語であり、引用されたらすぐに分かるものである";
    const result = dropSecretSections({ 根拠: `前置き。${quote}` }, [
      { at: 1, reason: "是正", text: quote },
    ]);

    expect(result.dropped).toEqual(["根拠"]);
  });

  it("落とした節の名前を返す", () => {
    const result = dropSecretSections({ 根拠: "ghp_0123456789abcdefghij", 摩擦: "x" });

    expect(result.dropped).toEqual(["根拠"]);
    expect(result.sections).toEqual({ 摩擦: "x" });
  });
});

describe("readingGap", () => {
  // ----- 正常系 -----
  it("読解が在れば読解済みにする", () => {
    expect(readingGap({ sections: { 摩擦: "x" }, kinds: [], dropped: [] }, true)).toBe("読解済み");
  });

  // ----- 異常系 -----
  it("材料の有無で、読めなかった理由を分ける", () => {
    expect(readingGap(undefined, true)).toBe("モデルを呼べなかった");
    expect(readingGap(undefined, false)).toBe("材料が無かった");
  });

  it("人が省いたことを、呼べなかったことと混ぜない", () => {
    expect(readingGap(undefined, true, true)).toBe("読解を省いた");
  });
});

describe("kindLabels", () => {
  // ----- 正常系 -----
  it("分類にラベルの接頭辞を付ける", () => {
    expect(kindLabels(["skill", "ci"])).toEqual(["feedback/skill", "feedback/ci"]);
  });

  it("分類が無ければ空にする", () => {
    expect(kindLabels([])).toEqual([]);
  });
});

describe("issueLabels", () => {
  // ----- 正常系 -----
  it("読解できた窓に分類のラベルを付ける", () => {
    expect(issueLabels({ sections: { 摩擦: "x" }, kinds: ["skill"], dropped: [] })).toEqual([
      "feedback",
      "feedback/skill",
    ]);
  });

  // ----- 異常系 -----
  it("読めなかった窓に分類を与えない", () => {
    expect(issueLabels(undefined)).toEqual(["feedback"]);
  });
});

describe("containsQuote", () => {
  const quote =
    "ここは 40 文字を超える十分に長い発話の逐語であり、引用されたらすぐに分かるものである";

  // ----- 正常系 -----
  it("自分の言葉で言い直した文を逐語と見なさない", () => {
    expect(
      containsQuote("人が是正を 3 回入れている", [{ at: 1, reason: "是正", text: quote }]),
    ).toBe(false);
  });

  it.each([
    ["19 字の英数字", "abcdefghij123456789"],
    ["数字の無い識別子", "selectMaterialCandidates"],
    ["記号でつないだ名前", "test-perspective-enumerator-2"],
    ["数字だけの並び", "12345678901234567890"],
  ])("候補にある%sは、書かれていても逐語と見なさない", (_, token) => {
    const text = `これは十分に長い依頼で、途中に ${token} という並びを含んでいるが、全体は引用しない`;

    expect(containsQuote(`${token} を直した`, [{ at: 1, reason: "是正", text }])).toBe(false);
  });

  it.each([
    ["節の側だけが空白で切れた並び", "abcdefghij1234567890", "abcdefghij 1234567890"],
    ["候補の側だけが空白で切れた並び", "abcdefghij 1234567890", "abcdefghij1234567890"],
    ["末尾の 1 字だけが違う並び", "abcdefghij1234567890", "abcdefghij1234567891"],
    ["数字の手前までの 20 字", "abcdefghijabcdefghij1", "abcdefghijabcdefghij"],
    ["大文字と小文字だけが違う並び", "abcdefghij1234567890", "ABCDEFGHIJ1234567890"],
  ])("%sを逐語と見なさない", (_, said, written) => {
    const text = `この値 ${said} を使ってほしい。長い依頼なので全体は引用しない`;

    expect(containsQuote(`${written} を直した`, [{ at: 1, reason: "是正", text }])).toBe(false);
  });

  it("候補の途中の 39 文字だけなら逐語と見なさない", () => {
    const part = "いうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらり";
    const text = `値 abcdefghij1234567890 前あ${part}後`;

    expect(part).toHaveLength(39);
    expect(containsQuote(`「${part}」`, [{ at: 1, reason: "是正", text }])).toBe(false);
  });

  it("候補が無ければ、何も逐語と見なさない", () => {
    expect(containsQuote(quote, [])).toBe(false);
  });

  // ----- 異常系 -----
  it("候補の逐語が現れたら見つける", () => {
    expect(containsQuote(`前置き。${quote}`, [{ at: 1, reason: "是正", text: quote }])).toBe(true);
  });

  it.each([
    ["20 字の英数字", "abcdefghij1234567890", "abcdefghij1234567890"],
    ["大文字と数字の並び", "ABCDEFGHIJ1234567890", "ABCDEFGHIJ1234567890"],
    ["先頭だけが数字の 20 字", "1abcdefghijabcdefghi", "1abcdefghijabcdefghi"],
    ["途中だけが数字の 20 字", "abcdefghij1abcdefghi", "abcdefghij1abcdefghi"],
    ["長い並びの途中の 20 字", "xyzabcdefghij1234567890xyz", "abcdefghij1234567890"],
    ["末尾で初めて数字が現れる 21 字", "abcdefghijabcdefghij1", "abcdefghijabcdefghij1"],
    ["末尾の数字を含む 20 字", "abcdefghijabcdefghij1", "bcdefghijabcdefghij1"],
    ["前後に別の字が付いた 20 字", "abcdefghij1234567890", "xabcdefghij1234567890x"],
    ["2 つ目の並び", "klmnopqrst0987654321 abcdefghij1234567890", "abcdefghij1234567890"],
  ])("候補にある%sが、そのまま現れたら見つける", (_, said, written) => {
    const text = `この値 ${said} を使ってほしい。長い依頼なので全体は引用しない`;

    expect(containsQuote(`値は「${written}」だった`, [{ at: 1, reason: "是正", text }])).toBe(true);
  });

  it("2 件目の候補の逐語も見つける", () => {
    expect(
      containsQuote("値は「abcdefghij1234567890」だった", [
        { at: 1, reason: "是正", text: "進めて" },
        { at: 2, reason: "是正", text: "この値 abcdefghij1234567890 を使ってほしい" },
      ]),
    ).toBe(true);
  });

  it("英数字の並びを写していなくても、候補の途中の 40 文字が現れたら見つける", () => {
    const body = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらり";
    const text = `値 abcdefghij1234567890 前${body}後`;

    expect(body).toHaveLength(40);
    expect(containsQuote(`「${body}」`, [{ at: 1, reason: "是正", text }])).toBe(true);
  });

  it("空白の入れ方が違っても見つける", () => {
    const spaced = quote.replace("、", "、\n");

    expect(containsQuote(spaced, [{ at: 1, reason: "是正", text: quote }])).toBe(true);
  });

  it("短すぎる本文は判定の対象にしない", () => {
    expect(containsQuote("短い", [{ at: 1, reason: "是正", text: quote }])).toBe(false);
  });

  it("40 文字に満たない候補は、全文が現れたら見つける", () => {
    const short = "この設定は公開しないでください";

    expect(
      containsQuote(`人が「${short}」と頼んだ`, [{ at: 1, reason: "是正", text: short }]),
    ).toBe(true);
    expect(containsQuote("人が進めてと頼んだ", [{ at: 1, reason: "是正", text: "進めて" }])).toBe(
      false,
    );
  });

  it("十分に長い本文でも、候補と重ならなければ見つけない", () => {
    const other =
      "こちらは別の話題について同じくらいの長さで書かれた別の文章であり、重なりをまったく持たない";

    expect(containsQuote(other, [{ at: 1, reason: "是正", text: quote }])).toBe(false);
  });
});
