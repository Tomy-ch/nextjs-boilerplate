import { describe, expect, it } from "vitest";

import { issueNumberFrom, toRepoSlug } from "./remote";

describe("toRepoSlug", () => {
  // ----- 正常系 -----
  it("https の URL から送出先を導く", () => {
    expect(toRepoSlug("https://github.com/owner/repo.git")).toBe("owner/repo");
  });

  it("ssh の短い綴りから送出先を導く", () => {
    expect(toRepoSlug("git@github.com:owner/repo.git")).toBe("owner/repo");
  });

  it("ssh:// の URL から送出先を導く", () => {
    expect(toRepoSlug("ssh://git@github.com/owner/repo")).toBe("owner/repo");
  });

  it("前後の空白を落とす", () => {
    expect(toRepoSlug("  https://github.com/owner/repo\n")).toBe("owner/repo");
  });

  // ----- 異常系 -----
  it("GitHub 以外のホストを送出先にしない", () => {
    expect(toRepoSlug("https://gitlab.com/owner/repo.git")).toBeNull();
    expect(toRepoSlug("git@github.example.com:owner/repo.git")).toBeNull();
  });

  it("owner/repo の 2 段でなければ送出先にしない", () => {
    expect(toRepoSlug("https://github.com/owner")).toBeNull();
    expect(toRepoSlug("https://github.com/owner/repo/extra")).toBeNull();
  });

  it.each([
    "https://github.com/owner/repo%2Fextra",
    "git@github.com:owner/..",
    "git@github.com:owner/.",
    "git@github.com:owner?other/repo",
  ])("宛先の区分を曖昧にする綴り %s を拒む", (origin) => {
    expect(toRepoSlug(origin)).toBeNull();
  });

  it("URL として読めない綴りを送出先にしない", () => {
    expect(toRepoSlug("")).toBeNull();
    expect(toRepoSlug("not a url")).toBeNull();
  });
});

describe("issueNumberFrom", () => {
  // ----- 正常系 -----
  it("URL の末尾を issue の番号として読む", () => {
    expect(issueNumberFrom("https://github.com/o/r/issues/581")).toBe(581);
  });

  it("送出先が指定されているときは一致する Issue だけを読む", () => {
    expect(issueNumberFrom("https://github.com/Owner/Repo/issues/12", "owner/repo")).toBe(12);
    expect(() => issueNumberFrom("https://github.com/other/repo/issues/12", "owner/repo")).toThrow(
      TypeError,
    );
  });

  // ----- 異常系 -----
  it("番号を読めなければ、落として先へ進まず例外で止める", () => {
    expect(() => issueNumberFrom("https://github.com/o/r/issues/")).toThrow(TypeError);
    expect(() => issueNumberFrom("まったく URL でない")).toThrow("番号を読めない");
    expect(() => issueNumberFrom("https://github.com/o/r/issues/9007199254740993")).toThrow(
      TypeError,
    );
  });
});
