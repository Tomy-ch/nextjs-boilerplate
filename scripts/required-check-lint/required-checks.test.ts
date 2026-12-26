import { describe, expect, it } from "vitest";

import {
  EXPECTED_RULESETS,
  findViolations,
  inspectRulesets,
  readGuardedContexts,
  readRequiredContexts,
  readWorkflowContexts,
  selectRulesetFiles,
  type WorkflowContexts,
} from "./required-checks";

/** 必須チェックの規則を 1 つ持つ ruleset の宣言。 */
function settings(contexts: unknown, name?: string): string {
  return JSON.stringify({
    name,
    rules: [
      { type: "deletion" },
      { type: "required_status_checks", parameters: { required_status_checks: contexts } },
    ],
  });
}

/** すべての PR で報告する workflow。 */
function workflow(overrides: Partial<WorkflowContexts> = {}): WorkflowContexts {
  return {
    file: ".github/workflows/lint.yaml",
    jobs: [{ context: "lint", matrix: false, reusable: false }],
    pullRequest: { filters: [], types: null },
    ...overrides,
  };
}

describe("readGuardedContexts", () => {
  // ----- 正常系 -----
  it("必須チェックを持つ ruleset から context 名を宣言順にすべて読む", () => {
    expect(readGuardedContexts(settings([{ context: "test" }, { context: "lint" }]))).toEqual([
      "test",
      "lint",
    ]);
  });

  it("PR と必須チェックを併せて求める ruleset から context 名を読む", () => {
    const source = JSON.stringify({
      rules: [
        {
          type: "required_status_checks",
          parameters: { required_status_checks: [{ context: "lint" }] },
        },
        { type: "pull_request" },
      ],
    });

    expect(readGuardedContexts(source)).toEqual(["lint"]);
  });

  it("PR も必須チェックも求めない ruleset は、規則が複数あっても null を返す", () => {
    expect(
      readGuardedContexts(
        JSON.stringify({ rules: [{ type: "deletion" }, { type: "non_fast_forward" }] }),
      ),
    ).toBeNull();
  });

  // ----- 異常系 -----
  it("PR を求めるのに必須チェックが無い ruleset を落とす", () => {
    expect(() =>
      readGuardedContexts(JSON.stringify({ rules: [{ type: "pull_request" }] })),
    ).toThrow("required_status_checks の規則がありません");
  });

  it("読めない規則が混ざっていても、PR を求める規則を見落とさない", () => {
    expect(() =>
      readGuardedContexts(JSON.stringify({ rules: [null, { type: "pull_request" }] })),
    ).toThrow("required_status_checks の規則がありません");
  });

  it("必須チェックが空の ruleset を、対象外へ寄せずに落とす", () => {
    expect(() => readGuardedContexts(settings([]))).toThrow("required_status_checks が空です");
  });

  it("JSON として読めない宣言を落とす", () => {
    expect(() => readGuardedContexts("{")).toThrow("JSON として読めません");
  });

  it("rules が配列でない宣言を、対象外へ寄せずに落とす", () => {
    expect(() => readGuardedContexts(JSON.stringify({ rules: "deletion" }))).toThrow(
      "rules: が配列として読めません",
    );
  });
});

describe("selectRulesetFiles", () => {
  // ----- 正常系 -----
  it("JSON だけを、ディレクトリを付けて名前順にすべて選ぶ", () => {
    expect(
      selectRulesetFiles(".github/settings/rulesets", [
        { name: "release.json", isFile: () => true },
        { name: "README.md", isFile: () => true },
        { name: "drafts", isFile: () => false },
        { name: "develop.json", isFile: () => true },
      ]),
    ).toEqual([".github/settings/rulesets/develop.json", ".github/settings/rulesets/release.json"]);
  });

  // ----- 異常系 -----
  it("通常のファイルでない JSON を、読み飛ばさずにパスを添えて落とす", () => {
    expect(() =>
      selectRulesetFiles("rulesets", [
        { name: "develop.json", isFile: () => true },
        { name: "release.json", isFile: () => false },
      ]),
    ).toThrow("rulesets/release.json: 通常のファイルではありません");
  });
});

describe("inspectRulesets", () => {
  const history = {
    file: "feature.json",
    source: JSON.stringify({ name: "feature", rules: [{ type: "non_fast_forward" }] }),
  };
  const release = {
    file: "rulesets/release.json",
    source: settings([{ context: "lint" }], "release"),
  };
  const expected = {
    "feature.json": { requiresChecks: false },
    "release.json": { requiresChecks: true },
  };

  // ----- 正常系 -----
  it("宣言ごとに必須 context を返し、対象外の宣言を null で区別する", () => {
    expect(inspectRulesets([history, release], [workflow()], expected)).toEqual([
      { file: "feature.json", required: null, violations: [] },
      { file: "rulesets/release.json", required: ["lint"], violations: [] },
    ]);
  });

  it("必須チェックを求めない宣言でも、持っていれば検査する", () => {
    const checked = { file: "feature.json", source: settings([{ context: "e2e" }], "feature") };

    expect(inspectRulesets([checked, release], [workflow()], expected)[0]).toEqual({
      file: "feature.json",
      required: ["e2e"],
      violations: [expect.stringContaining("`e2e`")],
    });
  });

  it("違反を、それを宣言した ruleset ごとにすべて返す", () => {
    const inspections = inspectRulesets(
      [
        { file: "develop.json", source: settings([{ context: "e2e" }], "develop") },
        { file: "release.json", source: settings([{ context: "lint" }], "release") },
        { file: "staging.json", source: settings([{ context: "vrt" }], "staging") },
      ],
      [workflow()],
      {
        "develop.json": { requiresChecks: true },
        "release.json": { requiresChecks: true },
        "staging.json": { requiresChecks: true },
      },
    );

    expect(inspections.map(({ file, violations }) => [file, violations])).toEqual([
      ["develop.json", [expect.stringContaining("`e2e`")]],
      ["release.json", []],
      ["staging.json", [expect.stringContaining("`vrt`")]],
    ]);
  });

  // ----- 異常系 -----
  it("宣言が 1 件も無いとき、欠けた名前をすべて挙げて落とす", () => {
    expect(() => inspectRulesets([], [workflow()], expected)).toThrow(
      "ruleset の宣言がありません: feature.json / release.json",
    );
  });

  it.each([
    ["release.json", [history]],
    ["feature.json", [release]],
  ])("%s だけが欠けていても、残りの合格に隠さずに落とす", (name, rulesets) => {
    expect(() => inspectRulesets(rulesets, [workflow()], expected)).toThrow(
      `ruleset の宣言がありません: ${name}`,
    );
  });

  it("一覧に無い宣言を、そのパスを添えて落とす", () => {
    const stray = { ...history, file: "rulesets/docs.json" };

    expect(() => inspectRulesets([history, release, stray], [workflow()], expected)).toThrow(
      "rulesets/docs.json: 置かれているべき宣言の一覧にありません",
    );
  });

  it("必須チェックが欠かせない宣言から PR と必須チェックの両方が消えたとき、対象外へ寄せずに落とす", () => {
    const loosened = { ...release, source: history.source };

    expect(() => inspectRulesets([history, loosened], [workflow()], expected)).toThrow(
      "rulesets/release.json: required_status_checks の規則がありません",
    );
  });

  it("name がファイル名と違う宣言を、そのパスを添えて落とす", () => {
    const renamed = { ...release, source: settings([{ context: "lint" }], "release-v2") };

    expect(() => inspectRulesets([history, renamed], [workflow()], expected)).toThrow(
      "rulesets/release.json: name がファイル名と違います",
    );
  });

  it.each(["develop", "hotfix", "production", "release", "staging"])(
    "このリポジトリの一覧は、%s の宣言から必須チェックが消えるのを許さない",
    (loosened) => {
      const names = ["bugfix", "develop", "feature", "hotfix", "production", "release", "staging"];
      const historyOnly = (name: string) =>
        JSON.stringify({ name, rules: [{ type: "non_fast_forward" }] });
      const rulesets = names.map((name) => ({
        file: `${name}.json`,
        source:
          name === loosened || name === "bugfix" || name === "feature"
            ? historyOnly(name)
            : settings([{ context: "lint" }], name),
      }));

      expect(() => inspectRulesets(rulesets, [workflow()], EXPECTED_RULESETS)).toThrow(
        `${loosened}.json: required_status_checks の規則がありません`,
      );
    },
  );

  it("読めない宣言を、そのパスを添えて落とす", () => {
    const broken = { file: "release.json", source: "{" };

    expect(() => inspectRulesets([history, broken], [workflow()], expected)).toThrow(
      "release.json: JSON として読めません",
    );
  });
});

describe("readRequiredContexts", () => {
  // ----- 正常系 -----
  it("必須チェックの規則から context 名を順に読む", () => {
    expect(readRequiredContexts(settings([{ context: "lint" }, { context: "test" }]))).toEqual([
      "lint",
      "test",
    ]);
  });

  // ----- 異常系 -----
  it("JSON として読めない宣言を落とす", () => {
    expect(() => readRequiredContexts("{")).toThrow("JSON として読めません");
  });

  it("rules が配列でない宣言を落とす", () => {
    expect(() => readRequiredContexts(JSON.stringify({ rules: "deletion" }))).toThrow(
      "rules: が配列として読めません",
    );
  });

  it("必須チェックの規則が無い宣言を落とす", () => {
    expect(() => readRequiredContexts(JSON.stringify({ rules: [{ type: "deletion" }] }))).toThrow(
      "required_status_checks の規則がありません",
    );
  });

  it("必須チェックが 0 件の宣言を、違反なしへ寄せずに落とす", () => {
    expect(() => readRequiredContexts(settings([]))).toThrow("required_status_checks が空です");
  });

  it("必須チェックが配列でない宣言を、空と同じ扱いで落とす", () => {
    expect(() => readRequiredContexts(settings(null))).toThrow("required_status_checks が空です");
  });

  it("必須チェックの規則が parameters を持たない宣言を落とす", () => {
    const source = JSON.stringify({ rules: [{ type: "required_status_checks" }] });

    expect(() => readRequiredContexts(source)).toThrow("required_status_checks が空です");
  });

  it("rules に null が混ざっていても、規則を読み飛ばさずに探す", () => {
    const source = JSON.stringify({
      rules: [
        null,
        {
          type: "required_status_checks",
          parameters: { required_status_checks: [{ context: "lint" }] },
        },
      ],
    });

    expect(readRequiredContexts(source)).toEqual(["lint"]);
  });

  it("context を読み取れない要素の位置を示して落とす", () => {
    expect(() => readRequiredContexts(settings([{ context: "lint" }, { name: "test" }]))).toThrow(
      "required_status_checks[1]",
    );
  });
});

describe("readWorkflowContexts", () => {
  // ----- 正常系 -----
  it("job id を context 名として読む", () => {
    const parsed = readWorkflowContexts(
      "lint.yaml",
      "on:\n  pull_request:\njobs:\n  lint:\n    runs-on: ubuntu-latest\n",
    );

    expect(parsed.jobs).toEqual([{ context: "lint", matrix: false, reusable: false }]);
  });

  it("条件を持たない pull_request を、絞りなしとして読む", () => {
    const parsed = readWorkflowContexts("lint.yaml", "on:\n  pull_request:\njobs:\n  lint:\n");

    expect(parsed.pullRequest).toEqual({ filters: [], types: null });
  });

  it("pull_request をスカラーで書いた workflow を、絞りなしとして読む", () => {
    const parsed = readWorkflowContexts("lint.yaml", "on:\n  pull_request: true\njobs:\n  lint:\n");

    expect(parsed.pullRequest).toEqual({ filters: [], types: null });
  });

  it("job の name: があればそちらを context 名として読む", () => {
    const parsed = readWorkflowContexts(
      "lint.yaml",
      "on:\n  pull_request:\njobs:\n  lint:\n    name: Lint everything\n",
    );

    expect(parsed.jobs).toEqual([expect.objectContaining({ context: "Lint everything" })]);
  });

  it("matrix と reusable workflow の呼び出しを見分ける", () => {
    const parsed = readWorkflowContexts(
      "lint.yaml",
      [
        "on:",
        "  pull_request:",
        "jobs:",
        "  spread:",
        "    strategy:",
        "      matrix:",
        "        node: [22, 24]",
        "  delegated:",
        "    uses: ./.github/workflows/inner.yaml",
      ].join("\n"),
    );

    expect(parsed.jobs).toEqual([
      { context: "spread", matrix: true, reusable: false },
      { context: "delegated", matrix: false, reusable: true },
    ]);
  });

  it("pull_request のフィルタと types を読む", () => {
    const parsed = readWorkflowContexts(
      "lint.yaml",
      [
        "on:",
        "  pull_request:",
        "    paths:",
        "      - src/**",
        "    branches-ignore:",
        "      - production",
        "    types: [opened]",
        "jobs:",
        "  lint:",
      ].join("\n"),
    );

    expect(parsed.pullRequest).toEqual({
      filters: ["paths", "branches-ignore"],
      types: ["opened"],
    });
  });

  it("types を絞っていない pull_request を null で返す", () => {
    const parsed = readWorkflowContexts(
      "lint.yaml",
      "on:\n  pull_request:\n    paths:\n      - src/**\njobs:\n  lint:\n",
    );

    expect(parsed.pullRequest).toEqual({ filters: ["paths"], types: null });
  });

  it("トリガを配列で書いた workflow を読む", () => {
    const parsed = readWorkflowContexts("lint.yaml", "on: [pull_request, push]\njobs:\n  lint:\n");

    expect(parsed.pullRequest).toEqual({ filters: [], types: null });
  });

  it("トリガを文字列で書いた workflow を読む", () => {
    const parsed = readWorkflowContexts("lint.yaml", "on: pull_request\njobs:\n  lint:\n");

    expect(parsed.pullRequest).toEqual({ filters: [], types: null });
  });

  it("pull_request で走らない workflow を null で返す", () => {
    const byString = readWorkflowContexts("d.yaml", "on: push\njobs:\n  build:\n");
    const bySequence = readWorkflowContexts("d.yaml", "on: [push]\njobs:\n  build:\n");
    const byMapping = readWorkflowContexts("d.yaml", "on:\n  push:\njobs:\n  build:\n");
    const byScalar = readWorkflowContexts("d.yaml", "on: 3\njobs:\n  build:\n");

    expect([byString, bySequence, byMapping, byScalar].map((parsed) => parsed.pullRequest)).toEqual(
      [null, null, null, null],
    );
  });

  it("on: が値を持たない workflow を、pull_request で走らないものとして読む", () => {
    const parsed = readWorkflowContexts("lint.yaml", "on:\njobs:\n  lint:\n");

    expect(parsed.pullRequest).toBeNull();
  });

  // ----- 異常系 -----
  it("YAML として読めない workflow を落とす", () => {
    expect(() => readWorkflowContexts("lint.yaml", "jobs: [lint")).toThrow("YAML として読めません");
  });

  it("マッピングでない workflow を落とす", () => {
    expect(() => readWorkflowContexts("lint.yaml", "- lint")).toThrow(
      "ワークフローがマッピングとして読めません",
    );
  });

  it("jobs: が読めない workflow を、job 0 件へ寄せずに落とす", () => {
    expect(() => readWorkflowContexts("lint.yaml", "on:\n  pull_request:\n")).toThrow(
      "jobs: がマッピングとして読めません",
    );
  });

  it("ジョブ名が文字列でない workflow を落とす", () => {
    expect(() => readWorkflowContexts("lint.yaml", "jobs:\n  2026:\n")).toThrow(
      "ジョブ名が文字列として読めません",
    );
  });
});

describe("findViolations", () => {
  // ----- 正常系 -----
  it("すべての PR で報告される context に違反を報告しない", () => {
    expect(findViolations(["lint"], [workflow()])).toEqual([]);
  });

  it("必須でない job のフィルタや衝突を咎めない", () => {
    const filtered = workflow({
      file: ".github/workflows/deploy-docs.yaml",
      jobs: [{ context: "docs-build", matrix: false, reusable: false }],
      pullRequest: { filters: ["paths"], types: null },
    });

    expect(findViolations(["lint"], [workflow(), filtered])).toEqual([]);
  });

  it("types を絞っていても opened と synchronize があれば通す", () => {
    const labelled = workflow({
      pullRequest: { filters: [], types: ["opened", "synchronize", "reopened", "labeled"] },
    });

    expect(findViolations(["lint"], [labelled])).toEqual([]);
  });

  // ----- 異常系 -----
  it("宣言する job が無い context を、その名前を添えて落とす", () => {
    expect(findViolations(["e2e"], [workflow()])).toEqual([
      "`e2e`: この名前を宣言する job がありません。報告されない context は永久に待たれます",
    ]);
  });

  it("同じ名前を宣言する workflow が複数あれば、job の中身を見ずに落とす", () => {
    const collided = workflow({ file: ".github/workflows/deploy-docs.yaml" });
    const dirty = workflow({ jobs: [{ context: "lint", matrix: true, reusable: false }] });

    expect(findViolations(["lint"], [dirty, collided])).toEqual([
      "`lint`: 2 個の job が同じ名前を宣言しています（.github/workflows/lint.yaml / .github/workflows/deploy-docs.yaml）。どの結果を必須にしているのか決まりません",
    ]);
  });

  it("1 つの workflow の中で名前が重なっていても落とす", () => {
    const collided = workflow({
      jobs: [
        { context: "lint", matrix: true, reusable: false },
        { context: "lint", matrix: false, reusable: false },
      ],
    });

    expect(findViolations(["lint"], [collided])).toEqual([
      "`lint`: 2 個の job が同じ名前を宣言しています（.github/workflows/lint.yaml）。どの結果を必須にしているのか決まりません",
    ]);
  });

  it("pull_request で走らない workflow の context を落とす", () => {
    const violations = findViolations(["lint"], [workflow({ pullRequest: null })]);

    expect(violations).toEqual([
      "`lint`: .github/workflows/lint.yaml が pull_request で走りません。PR で報告されない context は永久に待たれます",
    ]);
  });

  it("絞っているフィルタを名指しして落とす", () => {
    const filtered = workflow({
      pullRequest: { filters: ["paths", "branches-ignore"], types: null },
    });

    expect(findViolations(["lint"], [filtered])).toEqual([
      "`lint`: .github/workflows/lint.yaml の pull_request が paths / branches-ignore で絞られています。条件に合わない PR では報告されません",
    ]);
  });

  it("types に足りない活動だけを名指しして落とす", () => {
    const labelled = workflow({ pullRequest: { filters: [], types: ["opened", "labeled"] } });

    expect(findViolations(["lint"], [labelled])).toEqual([
      "`lint`: .github/workflows/lint.yaml の pull_request の types が synchronize を含みません。その活動では報告されません",
    ]);
  });

  it("matrix を持つ job の context を落とす", () => {
    const spread = workflow({ jobs: [{ context: "lint", matrix: true, reusable: false }] });

    expect(findViolations(["lint"], [spread])).toEqual([
      "`lint`: .github/workflows/lint.yaml の job が matrix を持ちます。報告される名前が行ごとに枝分かれするため、この名前では報告されません",
    ]);
  });

  it("reusable workflow を呼び出す job の context を落とす", () => {
    const delegated = workflow({ jobs: [{ context: "lint", matrix: false, reusable: true }] });

    expect(findViolations(["lint"], [delegated])).toEqual([
      "`lint`: .github/workflows/lint.yaml の job が reusable workflow を呼び出しています。報告される名前が `lint / <呼び出し先の job>` になります",
    ]);
  });

  it("1 つの context が複数の理由で報告されないとき、理由をすべて並べて報告する", () => {
    const broken = workflow({
      jobs: [{ context: "lint", matrix: true, reusable: true }],
      pullRequest: { filters: ["paths", "branches"], types: ["labeled"] },
    });

    expect(findViolations(["lint"], [broken])).toEqual([
      "`lint`: .github/workflows/lint.yaml の job が matrix を持ちます。報告される名前が行ごとに枝分かれするため、この名前では報告されません",
      "`lint`: .github/workflows/lint.yaml の job が reusable workflow を呼び出しています。報告される名前が `lint / <呼び出し先の job>` になります",
      "`lint`: .github/workflows/lint.yaml の pull_request が paths / branches で絞られています。条件に合わない PR では報告されません",
      "`lint`: .github/workflows/lint.yaml の pull_request の types が opened / synchronize を含みません。その活動では報告されません",
    ]);
  });
});
