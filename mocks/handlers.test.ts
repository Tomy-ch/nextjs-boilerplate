import { setupServer } from "msw/node";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getGoBoilerplateAPIMock } from "./api/endpoints.msw";
import { handlers } from "./handlers";

const ORIGIN = "https://api.test";

/** 本文を送る method。送らないと、本文から seed を決める経路を通らない。 */
const METHODS_WITH_BODY = new Set(["POST", "PUT", "PATCH"]);

const server = setupServer(...handlers);

/** ハンドラが指すパス。生成物は HTTP ハンドラだけなので、常に文字列で得られる。 */
function pathOf(handler: (typeof handlers)[number]): string {
  return String(handler.info.path);
}

/**
 * その口が並びの何番目に居るか。
 *
 * @remarks
 * 見つからなければ落とします。`findIndex` の `-1` をそのまま比較に使うと、綴りを間違えた口が
 * 常に「先に居る」ことになり、並び順を 1 つも検査しないまま通ります。
 */
function indexOf(suffix: string): number {
  const index = handlers.findIndex((handler) => pathOf(handler).endsWith(suffix));

  expect(index, `${suffix} で終わる口が生成物にありません`).toBeGreaterThanOrEqual(0);

  return index;
}

describe("handlers", () => {
  // ----- 正常系 -----
  it("パラメータ区間の少ない口から順に並べる", () => {
    const counts = handlers.map((handler) => (pathOf(handler).match(/:/g) ?? []).length);

    expect(counts).toEqual([...counts].sort((left, right) => left - right));
  });

  it("具体的なパスを、それに一致してしまうパラメータ区間より先に置く", () => {
    // 区間 1 つは 1 セグメントしか吸わないので、食い合うのは**同じ深さ**の組だけである。
    // `/v1/products/ranking/amount` は深さが違うため `:productId` には一致せず、ここでは見ない
    //（並び順そのものは上の検査が全体で見ている）。
    expect(indexOf("/v1/products/low-stock")).toBeLessThan(indexOf("/v1/products/:productId"));
    expect(indexOf("/v1/users/me")).toBeLessThan(indexOf("/v1/users/:userId"));
  });

  it("生成物が持つ口をすべて通し、落とさず増やさない", () => {
    // 呼ぶたび別インスタンスが返るので、突き合わせは口（method + path）で行う。
    const endpointOf = (handler: (typeof handlers)[number]) =>
      `${String(handler.info.method)} ${pathOf(handler)}`;
    const generated = getGoBoilerplateAPIMock().map(endpointOf).sort();

    expect(handlers.map(endpointOf).sort()).toEqual(generated);
  });

  describe("応答本文を持つ口", () => {
    beforeAll(() => {
      server.listen({ onUnhandledRequest: "error" });
    });

    afterAll(() => {
      server.close();
    });

    it("登録後は同じ主体だけを登録済みにし、利用不可と既定値を保つ", async () => {
      const registrationStatus = (credential: string) =>
        fetch(`${ORIGIN}/v1/users/me/registration-status`, {
          headers: { authorization: `Bearer ${credential}` },
        }).then((response) => response.json());

      const token = "test-registration:eligible:user:signup-subject";
      await expect(registrationStatus(token)).resolves.toEqual({ status: "eligible" });
      const created = await fetch(`${ORIGIN}/v1/users`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: "{}",
      });
      expect(created.status).toBe(201);

      await expect(registrationStatus(token)).resolves.toEqual({ status: "registered" });
      await expect(
        registrationStatus("test-registration:eligible:user:another-subject"),
      ).resolves.toEqual({ status: "eligible" });
      await expect(
        registrationStatus("test-registration:unavailable:user:signup-subject"),
      ).resolves.toEqual({ status: "unavailable" });
      await expect(registrationStatus("test-access-token:signup-subject")).resolves.toEqual({
        status: "registered",
      });
    });

    it("どれも同じ要求へ同じ応答を返し、応答の組み立てに差し替えが掛かっている", async () => {
      const requests = handlers.map((handler) => {
        const method = String(handler.info.method);
        const url = `${ORIGIN}${pathOf(handler)
          .replace(/^\*/, "")
          .replace(/:[^/]+/g, "1")}`;
        const body = METHODS_WITH_BODY.has(method) ? "{}" : undefined;

        return { endpoint: `${method} ${url}`, url, init: { method, body } };
      });
      const answer = ({ url, init }: (typeof requests)[number]) =>
        fetch(url, init).then((response) => response.text());

      const unstable: string[] = [];
      let compared = 0;
      for (const request of requests) {
        const first = await answer(request);
        if (first === "") continue;
        compared += 1;
        if ((await answer(request)) !== first) unstable.push(request.endpoint);
      }

      expect(compared, "応答本文を持つ口が 1 つも見つかりません").toBeGreaterThan(0);
      expect(unstable).toEqual([]);
    });
  });
});
