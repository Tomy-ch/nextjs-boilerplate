import { describe, expect, it, vi } from "vitest";
import { resolveGraphifyBranch } from "./resolve-branch.js";

describe("resolveGraphifyBranch", () => {
  it.each(["production", "release/v0.9.0", "hotfix/v0.9.1"])(
    "共有グラフを公開する %s は PR を照会せずに使う",
    (branch) => {
      const pullRequestBases = vi.fn(() => []);
      const upstream = vi.fn(() => "");

      expect(resolveGraphifyBranch(branch, pullRequestBases, upstream)).toBe(branch);
      expect(pullRequestBases).not.toHaveBeenCalled();
      expect(upstream).not.toHaveBeenCalled();
    },
  );

  it("積んだ PR のベースを公開ブランチまでたどる", () => {
    const pullRequestBases = vi.fn((branch: string) =>
      branch === "feature/child" ? ["feature/parent"] : ["release/v0.8.0"],
    );
    const upstream = vi.fn(() => "production");

    expect(resolveGraphifyBranch("feature/child", pullRequestBases, upstream)).toBe(
      "release/v0.8.0",
    );
    expect(pullRequestBases.mock.calls).toEqual([["feature/child"], ["feature/parent"]]);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("PR がなく公開ブランチを追跡している場合は追跡先を使う", () => {
    expect(
      resolveGraphifyBranch(
        "feature/new",
        () => [],
        () => "production",
      ),
    ).toBe("production");
  });

  it.each([
    { branch: "", bases: [], upstream: "", label: "detached HEAD" },
    { branch: "feature/new", bases: [], upstream: "feature/new", label: "ベース不明" },
    { branch: "feature/new", bases: ["feature/new"], upstream: "", label: "循環" },
    {
      branch: "feature/new",
      bases: ["production", "release/v0.9.0"],
      upstream: "production",
      label: "複数の PR",
    },
  ])("$label の場合は取得先の明示を求める", ({ branch, bases, upstream }) => {
    expect(() =>
      resolveGraphifyBranch(
        branch,
        () => bases,
        () => upstream,
      ),
    ).toThrow("GRAPHIFY_BRANCH");
  });
});
