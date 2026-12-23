import { describe, expect, it } from "vitest";
import { buildGraphifyExport } from "./model.js";

const sourceGraph = {
  directed: true,
  multigraph: false,
  built_at_commit: "example-commit",
  nodes: [
    { id: "b", label: "入口", file_type: "code", source_file: "src/app.ts", source_location: "L8" },
    { id: "a", label: "", source_location: "L2" },
  ],
  links: [
    { source: "b", target: "a", relation: "imports", weight: 1 },
    { source: "a", target: "b", relation: "calls", source_file: "src/app.ts" },
    { source: "b", target: "a", relation: "calls", weight: 3 },
    { source: "b", target: "a", relation: "calls", weight: 1 },
  ],
};

describe("buildGraphifyExport", () => {
  it("ノード、エッジ、コミットと件数を分けて出力する", () => {
    const artifacts = buildGraphifyExport(sourceGraph);
    expect(JSON.parse(artifacts["nodes.json"]).nodes).toEqual([
      { id: "a", name: "a", kind: "unknown", source_location: { location: "L2" }, attributes: {} },
      {
        id: "b",
        name: "入口",
        kind: "code",
        source_location: { file: "src/app.ts", location: "L8" },
        attributes: {},
      },
    ]);
    expect(JSON.parse(artifacts["edges.json"]).edges).toEqual([
      {
        source: "a",
        target: "b",
        relation: "calls",
        source_location: { file: "src/app.ts" },
        attributes: {},
      },
      { source: "b", target: "a", relation: "calls", attributes: { weight: 1 } },
      { source: "b", target: "a", relation: "calls", attributes: { weight: 3 } },
      { source: "b", target: "a", relation: "imports", attributes: { weight: 1 } },
    ]);
    expect(JSON.parse(artifacts["metadata.json"])).toMatchObject({
      counts: { nodes: 2, edges: 4 },
      source: { directed: true, multigraph: false },
      source_attributes: { extraction_mode: "ast", built_at_commit: "example-commit" },
    });
  });

  it("元の順序が変わっても同じ分割 JSON になる", () => {
    const reordered = {
      ...sourceGraph,
      nodes: [...sourceGraph.nodes].reverse(),
      links: [...sourceGraph.links].reverse(),
    };
    expect(buildGraphifyExport(reordered)).toEqual(buildGraphifyExport(sourceGraph));
  });

  it("ノード ID の重複を報告する", () => {
    const graph = { ...sourceGraph, nodes: [{ id: "a" }, { id: "a" }] };
    expect(() => buildGraphifyExport(graph)).toThrow("重複したノード ID");
  });

  it("存在しないノードを指すエッジを拒否する", () => {
    const graph = { ...sourceGraph, links: [{ source: "a", target: "c", relation: "calls" }] };
    expect(() => buildGraphifyExport(graph)).toThrow("存在しないノード");
  });

  it.each(["/machine/file.ts", "C:\\machine\\file.ts", "../file.ts"])(
    "リポジトリ相対でないパスを拒否する (%s)",
    (source_file) => {
      const graph = { ...sourceGraph, nodes: [{ id: "a", source_file }, { id: "b" }] };
      expect(() => buildGraphifyExport(graph)).toThrow("リポジトリ相対でない");
    },
  );

  it.each(["nodes", "links"] as const)(
    "セマンティックな %s があれば共有メタデータに記録する",
    (kind) => {
      const graph = {
        ...sourceGraph,
        [kind]: [{ ...sourceGraph[kind][0], _origin: "semantic" }, ...sourceGraph[kind].slice(1)],
      };
      const artifacts = buildGraphifyExport(graph);
      expect(JSON.parse(artifacts["metadata.json"])).toMatchObject({
        source_attributes: { extraction_mode: "ast-and-semantic" },
      });
      expect(artifacts[kind === "nodes" ? "nodes.json" : "edges.json"]).toContain('"semantic"');
    },
  );
});
