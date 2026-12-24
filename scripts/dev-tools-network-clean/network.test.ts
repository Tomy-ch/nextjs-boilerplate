import { describe, expect, it } from "vitest";

import {
  devToolsProjectName,
  readComposeNetwork,
  removableNetworkId,
  WORKTREE_LABEL,
} from "./network";

const worktree = "/tmp/first/checkout";
const project = devToolsProjectName(worktree);
const name = `${project}_default`;
const id = "a".repeat(64);
const labels = {
  [WORKTREE_LABEL]: project,
  "com.docker.compose.project": project,
  "com.docker.compose.network": "default",
};
const owned = { Id: id, Name: name, Labels: labels, Containers: {} };

describe("devToolsProjectName", () => {
  it("同名の worktree でも物理パスが違えば別のプロジェクト名を使う", () => {
    expect(devToolsProjectName(worktree)).toMatch(/^dev-tools-[0-9a-f]{24}$/);
    expect(devToolsProjectName("/tmp/second/checkout")).not.toBe(project);
    expect(devToolsProjectName(worktree)).toBe(project);
  });
});

describe("readComposeNetwork", () => {
  it("Compose が解決したプロジェクト名と既定ネットワーク名を読む", () => {
    expect(readComposeNetwork({ name: project, networks: { default: { name } } })).toEqual({
      project,
      name,
    });
  });

  it.each([
    { name: "project" },
    { name: "", networks: { default: { name: "dev-tools_default" } } },
    { name: "project", networks: { default: { name: "shared", external: true } } },
  ])("設定が不足しているか外部ネットワークなら対象にしない", (config) => {
    expect(readComposeNetwork(config)).toBeUndefined();
  });
});

describe("removableNetworkId", () => {
  it("所有者とプロジェクトが一致する使用中でないネットワークの完全な ID を返す", () => {
    expect(removableNetworkId([owned], id, project, { name, project })).toBe(id);
  });

  it.each(
    [
      [],
      [owned, owned],
      [{ ...owned, Id: "a".repeat(12) }],
      [{ ...owned, Id: "b".repeat(64) }],
      [{ ...owned, Name: `${name}_additional` }],
      [{ ...owned, Labels: { ...labels, [WORKTREE_LABEL]: "sibling" } }],
      [
        {
          ...owned,
          Labels: {
            "com.docker.compose.project": project,
            "com.docker.compose.network": "default",
          },
        },
      ],
      [{ ...owned, Labels: { ...labels, "com.docker.compose.project": "another" } }],
      [{ ...owned, Labels: { ...labels, "com.docker.compose.network": "extra" } }],
      [{ ...owned, Containers: { container: {} } }],
      [{ ...owned, Containers: null }],
    ].map((response) => ({ response })),
  )("ID・名前・所有者・利用状態を確認できない応答は削除対象にしない", ({ response }) => {
    expect(removableNetworkId(response, id, project, { name, project })).toBeUndefined();
  });
});
