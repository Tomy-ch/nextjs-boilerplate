import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { Change } from "../lib/numstat";
import { CHECKS, pending, recommend } from "./recommend";

/** リポジトリが実際に作るラベルの名前。 */
function declaredLabels(): string[] {
  const declaration: unknown = JSON.parse(readFileSync(".github/settings/labels.json", "utf8"));

  return (declaration as { readonly name: string }[]).map((label) => label.name);
}

/** 変更 1 件。 */
function change(path: string, changedLines = 1): Change {
  return { path, changedLines };
}

/** 名指しされたラベル。 */
function labelsOf(changes: readonly Change[], labels: readonly string[] = []): string[] {
  return recommend(changes, labels).map((recommendation) => recommendation.label);
}

describe("CHECKS", () => {
  // ----- 正常系 -----
  it("勧めるラベルは 2 つで、宣言の順に並ぶ", () => {
    expect(CHECKS.map((check) => check.label)).toStrictEqual(["run-a11y", "run-lighthouse"]);
  });

  it("勧めるラベルは、リポジトリが実際に作るラベルとして宣言されている", () => {
    expect(declaredLabels()).toEqual(expect.arrayContaining(CHECKS.map((check) => check.label)));
  });

  it("表の升目に区切り文字を含まない", () => {
    for (const check of CHECKS) {
      expect(`${check.runs}${check.duration}`).not.toContain("|");

      for (const rule of check.rules) expect(rule.reason).not.toContain("|");
    }
  });
});

describe("recommend", () => {
  // ----- 正常系 -----
  it("story が動けば axe を勧める", () => {
    expect(labelsOf([change("src/features/settings/settings-view.stories.tsx")])).toStrictEqual([
      "run-a11y",
    ]);
  });

  it("全ての story が通る器が動けば axe を勧める", () => {
    expect(labelsOf([change(".storybook/preview.tsx")])).toStrictEqual(["run-a11y"]);
  });

  it("書体が動けば計測を勧める", () => {
    expect(labelsOf([change("src/app/fonts.ts")])).toStrictEqual(["run-lighthouse"]);
  });

  it("配色と寸法を兼ねる宣言は、axe と計測の両方を勧める", () => {
    expect(labelsOf([change("tokens/themes/user/color.json")])).toStrictEqual([
      "run-a11y",
      "run-lighthouse",
    ]);
  });

  it("同じ検査に複数の理由が当たれば宣言順に全て挙げる", () => {
    const [recommendation] = recommend([change("src/app/fonts.ts"), change("next.config.ts")], []);
    expect(recommendation).toStrictEqual({
      label: "run-lighthouse",
      runs: "全画面の Core Web Vitals",
      duration: "約 16 分",
      reasons: [
        "全ての画面が同じ書体を読みます。書体の取得は LCP に直に効きます",
        "画像とバンドルの既定が動いています。全ての画面がこれを通ります",
      ],
    });
  });

  it("story の並べ方を決める設定が動けば axe を勧める", () => {
    expect(labelsOf([change(".storybook/main.ts")])).toStrictEqual(["run-a11y"]);
    expect(labelsOf([change(".storybook/preview.css")])).toStrictEqual(["run-a11y"]);
  });

  it("カタログ自身が持つ story が動けば axe を勧める", () => {
    expect(labelsOf([change(".storybook/design-token.stories.tsx")])).toStrictEqual(["run-a11y"]);
  });

  it.each([
    "src/proxy.ts",
    "mocks/api/reports.ts",
    "e2e/journeys/browse.spec.ts",
    "src/app/globals.css",
    "src/config/security-headers/security-headers.ts",
  ])("E2E が自動で検査する %s に実行ラベルを勧めない", (path) => {
    expect(labelsOf([change(path)])).toStrictEqual([]);
  });

  it("配信設定の差分で計測ラベルだけを勧める", () => {
    expect(labelsOf([change("next.config.ts")])).toStrictEqual(["run-lighthouse"]);
  });

  it("変更が 1 つも無ければ、どれも勧めない", () => {
    expect(labelsOf([])).toStrictEqual([]);
  });

  // ----- 異常系 -----
  it("挙げていないパスは、どれも勧めない", () => {
    expect(
      labelsOf([change("docs/adr/0072-ci-configuration.md"), change("Makefile")]),
    ).toStrictEqual([]);
  });

  it("単体テストと散文は、当たるパスにあっても勧めない", () => {
    expect(labelsOf([change("mocks/handlers.test.ts"), change("tokens/README.md")])).toStrictEqual(
      [],
    );
  });

  it("既に付いているラベルは、その検査だけを落とす", () => {
    const changes = [
      change("src/features/settings/settings-view.stories.tsx"),
      change("src/app/fonts.ts"),
    ];

    expect(labelsOf(changes)).toStrictEqual(["run-a11y", "run-lighthouse"]);
    expect(labelsOf(changes, ["run-a11y"])).toStrictEqual(["run-lighthouse"]);
  });

  it("器が動いて両方が自分で回ると決めた差分では、どちらのラベルも勧めない", () => {
    expect(labelsOf([change("src/app/layout.tsx"), change("src/app/fonts.ts")])).toStrictEqual([]);
  });

  it("画面の宣言が動いて e2e が自分で回ると決めても、他の検査は勧める", () => {
    expect(
      labelsOf([
        change("e2e/lib/screens.ts"),
        change("src/features/settings/settings-view.stories.tsx"),
      ]),
    ).toStrictEqual(["run-a11y"]);
  });
});

describe("pending", () => {
  // ----- 正常系 -----
  it("ラベルが 1 枚も無ければ 2 つとも挙げる", () => {
    expect(pending([]).map((check) => check.label)).toStrictEqual(["run-a11y", "run-lighthouse"]);
  });

  it("回るものと目安だけを渡し、理由は持たない", () => {
    expect(pending(["run-a11y"])).toStrictEqual([
      { label: "run-lighthouse", runs: "全画面の Core Web Vitals", duration: "約 16 分" },
    ]);
  });

  // ----- 異常系 -----
  it("2 つとも付いていれば 1 つも挙げない", () => {
    expect(pending(["run-a11y", "run-lighthouse"])).toStrictEqual([]);
  });
});
