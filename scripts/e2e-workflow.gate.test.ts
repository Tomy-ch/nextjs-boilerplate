import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type Step = {
  readonly id?: string;
  readonly if?: string;
  readonly uses?: string;
  readonly with?: { readonly ignore?: string; readonly only?: string };
};

const workflow = parse(readFileSync(".github/workflows/e2e.yaml", "utf8")) as {
  readonly on: { readonly pull_request?: unknown };
  readonly jobs: { readonly e2e: { readonly if?: string; readonly steps: readonly Step[] } };
};
const job = workflow.jobs.e2e;

describe("E2E の PR 起動条件", () => {
  it("ラベルを条件にせず、PR ごとに差分を判定する", () => {
    expect(workflow.on.pull_request).toBeNull();
    expect(job.if).toBeUndefined();
    const scope = job.steps.find((step) => step.id === "scope");
    expect(scope).toMatchObject({ uses: "./.github/actions/diff-scope" });
    expect(scope?.if).toBeUndefined();
    expect(scope?.with?.ignore?.trim().split("\n")).toEqual([
      "docs/*",
      "*.md",
      ".claude/*",
      ".agents/*",
      ".cursor/*",
      ".gemini/*",
    ]);
    expect(scope?.with?.only).toBeUndefined();
  });

  it("差分が影響しないと判定できた場合だけ E2E を省略する", () => {
    expect(job.steps.find((step) => step.id === "e2e")?.if).toBe(
      "steps.scope.outputs.relevant != 'false'",
    );
    expect(job.steps.find((step) => step.id === "standdown")?.if).toBe(
      "steps.scope.outputs.relevant == 'false'",
    );
  });
});
