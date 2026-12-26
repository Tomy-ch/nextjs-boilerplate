import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

/**
 * 秘密のスキャンが、どの push でも走る書き方のままかを見るゲート。
 *
 * @remarks
 * lefthook は、`files` と `{files}` を持たない pre-push の command を、正味の差分が 0 の push で飛ばす。
 * 飛ばしても push は成功するので、書き方が戻ったことに気づく機会が無い。
 */

const HOOKS_PATH = resolve(import.meta.dirname, "..", ".lefthook.yaml");

describe("秘密のスキャンの hook", () => {
  // ----- 正常系 -----
  it("正味の差分が 0 の push でも飛ばされない書き方になっている", () => {
    const hooks: unknown = parse(readFileSync(HOOKS_PATH, "utf8"));

    expect(hooks).toMatchObject({
      "pre-push": {
        commands: {
          "secret-scan": {
            files: expect.stringMatching(/\S/),
            run: expect.stringMatching(/ make secret-scan\b.*\{files\}/),
          },
        },
      },
    });
  });

  it("HEAD だけでなく、push する ref を標準入力から受け取って範囲に入れる", () => {
    const hooks: unknown = parse(readFileSync(HOOKS_PATH, "utf8"));

    expect(hooks).toMatchObject({
      "pre-push": {
        commands: {
          "secret-scan": {
            use_stdin: true,
            run: expect.stringMatching(/^SECRET_SCAN_LOG_OPTS="HEAD\$\(awk .*\) --not --remotes" /),
          },
        },
      },
    });
  });

  it("glob で対象を絞らない", () => {
    const hooks: unknown = parse(readFileSync(HOOKS_PATH, "utf8"));

    expect(hooks).not.toHaveProperty(["pre-push", "commands", "secret-scan", "glob"]);
  });
});
