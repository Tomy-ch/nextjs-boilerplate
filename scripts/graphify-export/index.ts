import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { errorMessage } from "../lib/error-message.js";
import { buildGraphifyExport } from "./model.js";

const outputDir = "graphify-out";

try {
  const args = process.argv.slice(2);
  const check = args.length === 1 && args[0] === "--check";
  if (args.length > 0 && !check) throw new Error("使用できる引数は --check のみです");

  const graph: unknown = JSON.parse(readFileSync(join(outputDir, "graph.json"), "utf8"));
  const artifacts = Object.entries(buildGraphifyExport(graph));
  for (const [name, content] of artifacts) {
    const output = join(outputDir, name);
    if (check) {
      if (readFileSync(output, "utf8") !== content) {
        throw new Error(`${output} が graph.json と一致しません`);
      }
      continue;
    }
    const temporary = `${output}.${process.pid}.tmp`;
    writeFileSync(temporary, content, { flag: "wx" });
    renameSync(temporary, output);
  }
  console.log(
    check
      ? "Graphify の分割 JSON は graph.json と一致しています。"
      : "Graphify の分割 JSON を生成しました。",
  );
} catch (error) {
  console.error(`Graphify: ${errorMessage(error)}`);
  process.exitCode = 1;
}
