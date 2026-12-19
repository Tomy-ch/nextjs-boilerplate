import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { isOutsideRoot } from "./path-containment";

const root = join("/", "repo");

describe("isOutsideRoot", () => {
  // ----- 正常系 -----
  it("基準そのものは中と判定する", () => {
    expect(isOutsideRoot(root, root)).toBe(false);
  });

  it("配下のパスは中と判定する", () => {
    expect(isOutsideRoot(root, join(root, "docs", "guide.md"))).toBe(false);
  });

  it("`..` で始まる名前のエントリは中と判定する", () => {
    expect(isOutsideRoot(root, join(root, "..foo"))).toBe(false);
    expect(isOutsideRoot(root, join(root, "docs", "..notes.md"))).toBe(false);
  });

  // ----- 異常系 -----
  it("基準の親は外と判定する", () => {
    expect(isOutsideRoot(root, join("/"))).toBe(true);
  });

  it("基準から `../` で出た先は外と判定する", () => {
    expect(isOutsideRoot(root, join(root, "..", "x"))).toBe(true);
  });
});
