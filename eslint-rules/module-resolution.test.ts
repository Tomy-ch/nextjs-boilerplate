import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { isTypeOnly, moduleSpecifiers, resolveModule } from "./module-resolution";

const CWD = process.cwd();

/** 起点に使う実在のファイル。 */
const FROM = resolve(CWD, "src/adapters/server/auth/resolver.ts");

const SOURCE_NAME = "module.ts";

describe("resolveModule", () => {
  // ----- 正常系 -----
  it("別名の綴りをリポジトリのソースへ解決する", () => {
    expect(resolveModule("@/adapters/server/http/request", FROM, CWD)).toBe(
      resolve(CWD, "src/adapters/server/http/request.ts"),
    );
  });

  it("相対の綴りを、綴りを書いたファイルを起点に解決する", () => {
    expect(resolveModule("./default-session-resolver", FROM, CWD)).toBe(
      resolve(CWD, "src/adapters/server/auth/default-session-resolver.ts"),
    );
  });

  // ----- 異常系 -----
  it("素の package 名は解決しない", () => {
    expect(resolveModule("zod", FROM, CWD)).toBeUndefined();
  });

  it("実体の無い綴りは解決しない", () => {
    expect(resolveModule("./missing-module", FROM, CWD)).toBeUndefined();
  });
});

describe("moduleSpecifiers", () => {
  // ----- 正常系 -----
  it("静的な import と再 export の綴りを拾う", () => {
    const source = 'import { a } from "./a";\nexport { b } from "@/b";\nexport * from "../c";';

    expect(moduleSpecifiers(source, SOURCE_NAME)).toEqual(["./a", "@/b", "../c"]);
  });

  it("副作用だけの import と動的な import の綴りを拾う", () => {
    const source = 'import "server-only";\nconst m = await import("./lazy");';

    expect(moduleSpecifiers(source, SOURCE_NAME)).toEqual(["server-only", "./lazy"]);
  });

  it("TSX のソースから綴りを拾う", () => {
    const source = 'import { A } from "./a";\nexport const view = <A />;';

    expect(moduleSpecifiers(source, "module.tsx")).toEqual(["./a"]);
  });

  it("値を 1 つでも取り込む import と再 export の綴りを拾う", () => {
    const source = 'import { a, type B } from "./a";\nexport { c, type D } from "./c";';

    expect(moduleSpecifiers(source, SOURCE_NAME)).toEqual(["./a", "./c"]);
  });

  it("名前空間・空の指定子・require 形式の import と再 export の綴りを拾う", () => {
    const source = [
      'import * as a from "./a";',
      'import {} from "./b";',
      'export * as c from "./c";',
      'export {} from "./d";',
      'import e = require("./e");',
    ].join("\n");

    expect(moduleSpecifiers(source, SOURCE_NAME)).toEqual(["./a", "./b", "./c", "./d", "./e"]);
  });

  it("複数行にまたがる import の綴りを拾う", () => {
    const source = 'import {\n  a,\n  type B,\n} from "./many";';

    expect(moduleSpecifiers(source, SOURCE_NAME)).toEqual(["./many"]);
  });

  // ----- 異常系 -----
  it("モジュールを指さないソースからは何も拾わない", () => {
    expect(moduleSpecifiers("const from = 1;", SOURCE_NAME)).toEqual([]);
  });

  it("コメントと文字列の中に書かれた綴りは拾わない", () => {
    const source = [
      '// import { a } from "./in-comment";',
      "const text = 'import { b } from \"./in-string\";';",
      '/** @example import { c } from "./in-doc"; */',
    ].join("\n");

    expect(moduleSpecifiers(source, SOURCE_NAME)).toEqual([]);
  });

  it("綴りが静的に決まらない形と、モジュールを指さない宣言からは拾わない", () => {
    const source = [
      "const lazy = await import(specifier);",
      "export { lazy };",
      "import alias = Namespace.Member;",
    ].join("\n");

    expect(moduleSpecifiers(source, SOURCE_NAME)).toEqual([]);
  });

  it("型だけの import と再 export の綴りは拾わない", () => {
    const source = [
      'import type { A } from "./type-import";',
      'import { type B, type C } from "./type-specifiers";',
      'export type { D } from "./type-export";',
      'export { type E } from "./type-export-specifier";',
      'import type F = require("./type-require");',
      'type G = typeof import("./type-query");',
    ].join("\n");

    expect(moduleSpecifiers(source, SOURCE_NAME)).toEqual([]);
  });
});

describe("isTypeOnly", () => {
  // ----- 正常系 -----
  it("型だけを運ぶ節を見分ける", () => {
    expect(isTypeOnly({ importKind: "type" }, "importKind")).toBe(true);
    expect(isTypeOnly({ exportKind: "type" }, "exportKind")).toBe(true);
  });

  // ----- 異常系 -----
  it("値を運ぶ節と、種類を持たない節を型だけと見なさない", () => {
    expect(isTypeOnly({ importKind: "value" }, "importKind")).toBe(false);
    expect(isTypeOnly({ importKind: "type" }, "exportKind")).toBe(false);
    expect(isTypeOnly({}, "importKind")).toBe(false);
  });
});
