import { describe, expect, it } from "vitest";

import { excerpt, isCorrective, looksSecret, selectCandidates, selectMaterial } from "./candidates";
import type { Event } from "./events";

function prompt(at: number, text: string): Event {
  return { at, kind: "prompt", text };
}

const MIXED = "aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5";
const LOWER = "abcdefghijklmnopqrstuvwxyzabcdefghijklmnop";

const join = (separator: string, ...parts: readonly string[]) => parts.join(separator);

const jwt = (head: number, middle: number, tail: number) =>
  join(".", `ey${"J"}${LOWER.slice(0, head)}`, LOWER.slice(0, middle), LOWER.slice(0, tail));

describe("looksSecret", () => {
  // ----- 正常系 -----
  it("ふつうの本文を秘密と見なさない", () => {
    expect(looksSecret("token の扱いを直したい")).toBe(false);
    expect(looksSecret("cwd を確認する")).toBe(false);
  });

  it.each([
    ["鍵の種類が無い識別子", "pk_users_organization_id_fkey"],
    ["下限に 1 字足りない決済の鍵", join("_", "sk", "live", LOWER.slice(0, 9))],
    ["下限に 1 字足りない署名の鍵", join("_", "whsec", LOWER.slice(0, 15))],
    ["1 字足りないクラウドの鍵", join("", "AI", "za", LOWER.slice(0, 34))],
    ["npm の設定名", "npm_config_user_agent_and_other_long_names"],
    ["1 字足りない npm のトークン", join("_", "npm", LOWER.slice(0, 35))],
    ["接頭辞で始まる語", "glossary-of-terms-used-in-this-repository"],
    ["1 字足りないホスティングのトークン", join("-", "glpat", LOWER.slice(0, 19))],
    ["コミットの SHA", "0123456789abcdef0123456789abcdef01234567"],
    ["窓の ID", "w1000000000-396c8801"],
    ["31 字の混ざった英数字", MIXED.slice(0, 31)],
    ["数字の無い長い英字", `${LOWER.slice(0, 20)}${LOWER.slice(0, 20).toUpperCase()}`],
    ["小文字の無い長い英数字", MIXED.toUpperCase()],
    ["大文字だけが別の語にある英数字", `${"abc123".repeat(6)} A`],
    ["語の途中のハイフン区切りの接頭辞", join("-", "xsk", LOWER.slice(0, 16))],
    ["認証情報らしい形に @ が無い URL", "://u:p/h"],
    ["ポートの後ろのパスに @ がある URL", "https://example.com:8080/a@b"],
    ["クエリに @ がある IPv6 の URL", "https://[::1]?email=dev@example.org"],
    [
      "ポートとクエリの @ がある IPv6 の URL",
      join(":", "https", "//[2001", "db8", "", "a]", "8080?email=dev@example.org"),
    ],
    ["IPv4 を埋め込んだ IPv6 の URL", "https://[::ffff:192.0.2.1]?email=dev@example.org"],
    ["1 字足りないアクセスキー", join("", "AK", "IA", "ABCDEFGHIJKLMN1")],
    ["1 字足りない一時アクセスキー", join("", "AS", "IA", "ABCDEFGHIJKLMN1")],
    ["先頭が 1 字足りない JWT", jwt(9, 10, 10)],
    ["区間が 2 つだけの JWT", join(".", `ey${"J"}${LOWER.slice(0, 10)}`, LOWER.slice(0, 10))],
    ["区間の途中が空白で切れた JWT", jwt(10, 10, 10).replace(".", ". ")],
    ["中央が 1 字足りない JWT", jwt(10, 9, 10)],
    ["末尾が 1 字足りない JWT", jwt(10, 10, 9)],
    ["記号で切れた英数字", `${MIXED.slice(0, 20)}-${MIXED.slice(0, 20)}`],
  ])("%sを秘密と見なさない", (_, text) => {
    expect(looksSecret(`値は ${text} です`)).toBe(false);
  });

  it.each([
    ["JWT の先頭が続く", `ey${"J"}`.repeat(66_000)],
    [
      "JWT の先頭が続き、点の後ろが 1 字足りない",
      join(".", `ey${"J"}`.repeat(66_000), LOWER.slice(0, 10), LOWER.slice(0, 9)),
    ],
    ["URL のスキームになりうる語が続く", "a.".repeat(100_000)],
  ])("%s長い本文を、制限時間の内に判定する", (_, text) => {
    expect(looksSecret(text)).toBe(false);
  });

  // ----- 異常系 -----
  it("鍵らしき形を秘密と見なす", () => {
    expect(looksSecret("ghp_0123456789abcdefghij")).toBe(true);
    expect(looksSecret("SONAR_TOKEN=abcdefghijklmnop")).toBe(true);
    expect(looksSecret("https://user:pw12345@example.com")).toBe(true);
    expect(looksSecret("-----BEGIN RSA PRIVATE KEY-----")).toBe(true);
  });

  it.each([
    ["スキームの無い", "://u:p@h"],
    ["パスワードの途中にコロンがある", "://u:p:q@h"],
    ["パスワードがコロンで終わる", "://u:p:@h"],
    ["パスワードに ? がある", "://u:p?q@h"],
    ["パスワードに # がある", "://u:p#q@h"],
    ["パスワードにコロンと ? がある", "://u:p?q:r@h"],
    ["パスワードにコロンと # がある", "://u:p#q:r@h"],
    ["ユーザー名の無い", "://:p@h"],
    ["ユーザー名に @ がある", "://u@m:p@h"],
    ["パスワードが @ で始まる", "://u:@p@h"],
    ["ホストが IPv6 の", "://u:p@[::1]"],
    ["ユーザー名が角括弧で始まる", "://[u:p@h"],
  ])("%s URL の認証情報を秘密と見なす", (_, url) => {
    expect(looksSecret(url)).toBe(true);
  });

  it.each([
    ["GitHub の細粒度トークン", join("_", "github", "pat", LOWER.slice(0, 20))],
    ["ハイフン区切りの API キー", join("-", "sk", LOWER.slice(0, 16))],
    ["クラウドのアクセスキー", join("", "AK", "IA", "ABCDEFGHIJKLMNOP")],
    ["クラウドの一時アクセスキー", join("", "AS", "IA", "ABCDEFGHIJKLMNOP")],
    ["チャットのトークン", join("-", "xoxb", LOWER.slice(0, 10))],
    ["JWT", jwt(10, 10, 10)],
    ["先頭が 11 字の JWT", jwt(11, 10, 10)],
    ["中央が 11 字の JWT", jwt(10, 11, 10)],
    ["数字を含むアクセスキー", join("", "AK", "IA", "ABCDEFGH12345678")],
    ["数字を含む一時アクセスキー", join("", "AS", "IA", "ABCDEFGH12345678")],
    ["curl の認証", join(" ", "curl", "-u", `user:${LOWER.slice(0, 6)}`)],
    ["Bearer", join(" ", "Bearer", LOWER.slice(0, 20))],
    ["決済の API キー", join("_", "sk", "live", "a1B2c3D4e5")],
    ["決済の公開キー", join("_", "pk", "test", LOWER.slice(0, 10))],
    ["決済の制限付きキー", join("_", "rk", "prod", LOWER.slice(0, 10))],
    ["決済の組織キー", join("_", "sk", "org", "live", LOWER.slice(0, 10))],
    ["Webhook の署名の鍵", join("_", "whsec", "aB3+/=_-aB3+/=_-")],
    ["クラウドの API キー", join("", "AI", "za", "aB3-_".repeat(7))],
    ["数字を含む npm のトークン", join("_", "npm", "abc123".repeat(6))],
    ["大文字を含む npm のトークン", join("_", "npm", "abcABC".repeat(6))],
    ["32 字の混ざった英数字", MIXED.slice(0, 32)],
    ["33 字目で初めて種類がそろう英数字", `${"abcABC".repeat(6).slice(0, 32)}1`],
    ["ほかの長い並びの後ろにある英数字", `${LOWER.slice(0, 32)} ${MIXED.slice(0, 32)}`],
  ])("鍵名を伴わない%sを秘密と見なす", (_, value) => {
    expect(looksSecret(`値は ${value} です`)).toBe(true);
  });

  it.each(
    [
      ["決済", join("_", "sk", "live", LOWER.slice(0, 10))],
      ["Webhook", join("_", "whsec", LOWER.slice(0, 16))],
      ["クラウドの API", join("", "AI", "za", "aB3-_".repeat(7))],
      ["npm", join("_", "npm", LOWER.slice(0, 36))],
      ["ホスティング", join("-", "glpat", LOWER.slice(0, 20))],
      ["GitHub", join("_", "ghp", LOWER.slice(0, 16))],
      ["GitHub の細粒度", join("_", "github", "pat", LOWER.slice(0, 20))],
      ["クラウドのアクセス", join("", "AK", "IA", "ABCDEFGHIJKLMNOP")],
      ["クラウドの一時アクセス", join("", "AS", "IA", "ABCDEFGHIJKLMNOP")],
      ["チャット", join("-", "xoxb", LOWER.slice(0, 10))],
      ["JWT の", jwt(10, 10, 10)],
    ].flatMap(([family, value]) =>
      [
        ["_", ""],
        ["_", "_"],
        ["", "z"],
        ["", "0"],
        ["%3D", ""],
        ["\\n", ""],
        ["x", ""],
        ["9", ""],
      ].map(([before, after]) => [family, before, after, value] as const),
    ),
  )("%s鍵を、前に「%s」、後ろに「%s」が続いていても秘密と見なす", (_, before, after, value) => {
    expect(looksSecret(`値は ${before}${value}${after} です`)).toBe(true);
  });

  it.each(["\\n", "\\r", "\\t", "%3D", "%3d", "%20"])(
    "「%s」の直後にあるハイフン区切りの API キーを秘密と見なす",
    (before) => {
      expect(looksSecret(`値は ${before}${join("-", "sk", LOWER.slice(0, 16))} です`)).toBe(true);
    },
  );

  it("短い名前への代入を秘密と見なす", () => {
    expect(looksSecret(join("=", "DB_PASS", LOWER.slice(0, 8)))).toBe(true);
  });

  it("エスケープを戻すと下限に届かなくなる値も、書かれたままの形で秘密と見なす", () => {
    expect(looksSecret(join(" ", "curl", "-u", "user:ab\\_cd"))).toBe(true);
  });

  it("記号を Markdown でエスケープした鍵も秘密と見なす", () => {
    expect(looksSecret(join("\\_", "sk", "live", LOWER.slice(0, 10)))).toBe(true);
    expect(looksSecret(`glpat\\-${LOWER.slice(0, 20)}`)).toBe(true);
    expect(
      looksSecret(
        join("\\.", `ey${"J"}${LOWER.slice(0, 10)}`, LOWER.slice(0, 10), LOWER.slice(0, 10)),
      ),
    ).toBe(true);
  });

  it.each("pat oas dt rt rtr cbt jsrt ptt ft imt agent wt soat ffct hcat".split(" "))(
    "ホスティングのトークン gl%s を秘密と見なす",
    (kind) => {
      expect(looksSecret(`値は ${join("-", `gl${kind}`, "aB3._-aB3._-aB3._-aB")} です`)).toBe(true);
    },
  );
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

  it("混ざった英数字が 31 字なら候補に残す", () => {
    const text = `違う。${MIXED.slice(0, 31)} を使って`;

    expect(selectCandidates([prompt(10, text)])).toEqual([{ at: 10, reason: "是正", text }]);
  });

  it("同じ発話を 2 つの理由で重ねない", () => {
    const found = selectCandidates([prompt(10, "違うよ"), { at: 20, kind: "interrupt" }]);

    expect(found).toEqual([{ at: 10, reason: "是正", text: "違うよ" }]);
  });

  // ----- 異常系 -----
  it("秘密らしき発話を候補にしない", () => {
    expect(selectCandidates([prompt(10, "違う。ghp_0123456789abcdefghij を使え")])).toEqual([]);
  });

  it("鍵名を伴わない鍵を含む長い発話を候補にしない", () => {
    const value = join("_", "sk", "live", LOWER.slice(0, 24));
    const text = `違う。前の設定ではなく、この決済の鍵 ${value} を使って、もう一度最初から試してほしい`;

    expect(selectCandidates([prompt(10, text)])).toEqual([]);
  });

  it("混ざった 32 字の英数字を含む発話を候補にしない", () => {
    expect(selectCandidates([prompt(10, `違う。${MIXED.slice(0, 32)} を使って`)])).toEqual([]);
  });

  it("切り詰める境目をまたぐ鍵を含む発話を候補にしない", () => {
    const text = `違う。${"あ".repeat(580)} ${MIXED.slice(0, 32)}`;

    expect(selectCandidates([prompt(10, text)])).toEqual([]);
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

  it.each([
    ["鍵名を伴わない鍵", join("_", "sk", "live", LOWER.slice(0, 24))],
    ["混ざった長い英数字", MIXED.slice(0, 32)],
  ])("%sを含む発話を、経緯の発話としても渡さない", (_, value) => {
    expect(selectMaterial([prompt(10, `${value} を使って`), prompt(20, "次へ")])).toEqual([
      { at: 20, reason: "通常の発話", text: "次へ" },
    ]);
  });
});
