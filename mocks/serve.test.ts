import type { AddressInfo } from "node:net";
import { connect } from "node:net";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import "../vitest.setup.msw";

import { mockServer } from "./node";
import { startMockApi } from "./serve";

let server: ReturnType<typeof startMockApi> | undefined;

// 生成した契約を差し替えても、中継の検査が同じ応答を作れるようにする。
async function serve(): Promise<string> {
  server = startMockApi(0);

  await new Promise<void>((resolve) => {
    server?.once("listening", () => resolve());
  });

  return `http://localhost:${(server.address() as AddressInfo).port}`;
}

afterEach(() => {
  server?.close();
  server = undefined;
});

describe("startMockApi", () => {
  // ----- 正常系 -----
  it("interception が返した応答をそのまま HTTP へ出す", async () => {
    mockServer.use(http.get("*/probe", () => HttpResponse.json({ answered: true })));

    const response = await fetch(`${await serve()}/probe`);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ answered: true });
  });

  it("クエリを落とさずに渡す", async () => {
    mockServer.use(
      http.get("*/probe", ({ request }) =>
        HttpResponse.json({ q: new URL(request.url).searchParams.get("q") }),
      ),
    );

    const response = await fetch(`${await serve()}/probe?q=%E6%9D%B1%E4%BA%AC`);

    await expect(response.json()).resolves.toEqual({ q: "東京" });
  });

  // ----- 異常系 -----
  it("ハンドラが落ちた応答も、状態をそのまま流す", async () => {
    mockServer.use(
      http.get("*/probe", () => {
        throw new Error("応答を作れない");
      }),
    );

    const response = await fetch(`${await serve()}/probe`);

    expect(response.status).toBe(500);
  });

  it("URL として組めない要求行は 502 で返す", async () => {
    const port = Number(new URL(await serve()).port);

    // HTTP プロキシ向けの要求行では、パスの位置に絶対 URL が入る。
    const status = await new Promise<string>((resolve, reject) => {
      const socket = connect(port, "localhost", () => {
        socket.write(
          "GET http://elsewhere.invalid/probe HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
        );
      });

      socket.once("data", (chunk) => resolve(chunk.toString()));
      socket.once("error", reject);
    });

    expect(status).toContain("502");
  });
});
