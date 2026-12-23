import { z } from "zod";

const schemaVersion = "1.0.0";
const sourceLocation = {
  source_file: z.string().nullish(),
  source_location: z.string().nullish(),
};
const nodeSchema = z.looseObject({
  ...sourceLocation,
  _origin: z.enum(["ast", "semantic"]).optional(),
  id: z.string().min(1),
  label: z.string().nullish(),
  file_type: z.string().nullish(),
});
const linkSchema = z.looseObject({
  ...sourceLocation,
  _origin: z.enum(["ast", "semantic"]).optional(),
  source: z.string().min(1),
  target: z.string().min(1),
  relation: z.string().min(1),
});
const graphSchema = z.object({
  directed: z.boolean(),
  multigraph: z.boolean(),
  built_at_commit: z.string().optional(),
  nodes: z.array(nodeSchema).min(1),
  links: z.array(linkSchema),
});

function location(file: string | null | undefined, position: string | null | undefined) {
  if (!file && !position) return undefined;
  return { file: file || undefined, location: position || undefined };
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : Number(left > right);
}

function serialize(value: object): string {
  return `${JSON.stringify(
    value,
    (key, child: unknown) => {
      const sourcePath = (key === "source_file" || key === "file") && typeof child === "string";
      if (
        sourcePath &&
        (/^(?:[A-Za-z]:|[\\/])/.test(child) || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(child))
      ) {
        throw new Error("グラフにリポジトリ相対でないソースパスがあります");
      }
      if (typeof child === "object" && child !== null && !Array.isArray(child)) {
        return Object.fromEntries(
          Object.entries(child).sort(([left], [right]) => compareText(left, right)),
        );
      }
      return child;
    },
    2,
  )}\n`;
}

export function buildGraphifyExport(input: unknown) {
  const graph = graphSchema.parse(input);
  const hasSemantic =
    graph.nodes.some(({ _origin }) => _origin === "semantic") ||
    graph.links.some(({ _origin }) => _origin === "semantic");
  const ids = new Set(graph.nodes.map(({ id }) => id));
  if (ids.size !== graph.nodes.length) throw new Error("グラフに重複したノード ID があります");

  const nodes = graph.nodes
    .map(({ id, label, file_type, source_file, source_location, ...attributes }) => ({
      id,
      name: label || id,
      kind: file_type || "unknown",
      source_location: location(source_file, source_location),
      attributes,
    }))
    .sort((left, right) => compareText(left.id, right.id));

  const edges = graph.links.map(
    ({ source, target, relation, source_file, source_location, ...attributes }) => {
      if (!ids.has(source) || !ids.has(target)) {
        throw new Error("グラフに存在しないノードを指すエッジがあります");
      }
      const edge = {
        source,
        target,
        relation,
        source_location: location(source_file, source_location),
        attributes,
      };
      return { edge, key: serialize(edge) };
    },
  );
  edges.sort(
    (left, right) =>
      compareText(left.edge.source, right.edge.source) ||
      compareText(left.edge.target, right.edge.target) ||
      compareText(left.edge.relation, right.edge.relation) ||
      compareText(left.key, right.key),
  );

  return {
    "nodes.json": serialize({ schema_version: schemaVersion, nodes }),
    "edges.json": serialize({
      schema_version: schemaVersion,
      edges: edges.map(({ edge }) => edge),
    }),
    "metadata.json": serialize({
      schema_version: schemaVersion,
      generator: { name: "nextjs-boilerplate/graphify-export", version: schemaVersion },
      analysis_mode: "full",
      source: {
        format: "networkx-node-link",
        directed: graph.directed,
        multigraph: graph.multigraph,
      },
      counts: { nodes: nodes.length, edges: edges.length },
      source_attributes: {
        extraction_mode: hasSemantic ? "ast-and-semantic" : "ast",
        built_at_commit: graph.built_at_commit,
      },
    }),
  };
}
