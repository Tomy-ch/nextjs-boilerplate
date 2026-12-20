import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";
import type { ZodType } from "zod";
import { PURCHASE_STATUS } from "@/model/purchase/purchase-status";
import * as zodSchemas from "../src/adapters/gen/api/endpoints.zod";
import * as apiMocks from "./api/endpoints.msw";

// 名前の対応と seed を固定して複数回試す理由は README.md の Contract-Conformance Test を参照。
const MOCK_PREFIX = "get";
const MOCK_SUFFIX = "Mock";

const SEEDS = [1, 2, 3, 5, 8, 13, 21, 34];

function toSchemaName(mockName: string): string {
  return mockName.slice(MOCK_PREFIX.length, -MOCK_SUFFIX.length);
}

function isResponseMock(name: string): boolean {
  return name.startsWith(MOCK_PREFIX) && name.endsWith(`Response${MOCK_SUFFIX}`);
}

const pairs = Object.entries(apiMocks)
  .filter(([name, value]) => isResponseMock(name) && typeof value === "function")
  .map(([name, factory]) => ({
    name,
    factory,
    schema: Object.entries(zodSchemas).find(
      ([schemaName]) => schemaName === toSchemaName(name),
    )?.[1],
  }));

describe("契約駆動モック", () => {
  // ----- 正常系 -----
  it("突合の対象となるモック応答が 1 件以上ある", () => {
    expect(pairs.length).toBeGreaterThan(0);
  });

  it.each(pairs)("$name の応答が契約を満たす", ({ factory, schema }) => {
    expect(schema).toBeDefined();

    const issues = SEEDS.flatMap((seed) => {
      faker.seed(seed);

      const parsed = (schema as ZodType).safeParse((factory as () => unknown)());

      return parsed.success ? [] : parsed.error.issues;
    });

    expect(issues).toEqual([]);
  });

  // 参照表の補正前に、生成器の宣言どうしの一致を確認する（README.md の Contract-Conformance Test）。
  it("郵便番号の補完が返す県名は、都道府県マスタが並べる綴りの中にある", () => {
    const offered = new Set(
      (apiMocks.getGetPrefecturesResponseMock() as readonly { name: string }[]).map(
        ({ name }) => name,
      ),
    );
    const returned = SEEDS.flatMap((seed) => {
      faker.seed(seed);

      const response = apiMocks.getGetAddressesResponseMock() as {
        candidates: readonly { prefectureName: string }[];
      };

      return response.candidates.map(({ prefectureName }) => prefectureName);
    });

    expect(returned.length).toBeGreaterThan(0);
    expect(returned.filter((name) => !offered.has(name))).toEqual([]);
  });

  it("購入ステータスマスタが並べる業務キーは、アプリの転記と一致する", () => {
    const offered = (
      apiMocks.getGetPurchaseStatusesResponseMock() as readonly { code: number }[]
    ).map(({ code }) => code);

    expect(offered.toSorted((left, right) => left - right)).toEqual(
      Object.values(PURCHASE_STATUS).toSorted((left, right) => left - right),
    );
  });
});
