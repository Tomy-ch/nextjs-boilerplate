import { createServer } from "node:http";
import { Readable } from "node:stream";

/**
 * MSW が生成した応答を中継する HTTP サーバーを起動する。
 *
 * @remarks
 * 呼び出し前に `onUnhandledRequest: "error"` で MSW を起動します。
 * ビルドに HTTP の待ち受けが必要な理由は [mocks の README](./README.md) を参照してください。
 *
 * @param port - 待ち受けポート。0 を指定すると空きポートが割り当てられます。
 * @returns HTTP サーバー。待ち受けの準備ができたことは `listening` イベントで確認します。
 * @example
 * ```ts
 * import { once } from "node:events";
 * import { mockServer } from "./node";
 * import { startMockApi } from "./serve";
 *
 * mockServer.listen({ onUnhandledRequest: "error" });
 * const server = startMockApi(0);
 * try {
 *   await once(server, "listening");
 *   console.log(server.address());
 * } finally {
 *   server.close();
 *   mockServer.close();
 * }
 * ```
 */
export function startMockApi(port: number): ReturnType<typeof createServer> {
  const server = createServer((incoming, response) => {
    // 待ち受けている口をそのまま名乗る。`0` を渡された（空きを選ばせた）ときは、
    // 引数のままだと組み立てられない URL になる。
    const address = server.address();
    const listening = typeof address === "object" && address !== null ? address.port : port;
    const url = `http://localhost:${listening}${incoming.url ?? "/"}`;
    const method = incoming.method ?? "GET";
    const headers = new Headers();

    for (const [name, value] of Object.entries(incoming.headers)) {
      if (typeof value === "string") {
        headers.set(name, value);
      }
    }

    headers.delete("host");

    const hasBody = method !== "GET" && method !== "HEAD";

    fetch(url, {
      method,
      headers,
      body: hasBody ? (Readable.toWeb(incoming) as ReadableStream) : undefined,
      ...(hasBody ? { duplex: "half" } : {}),
    })
      .then(async (upstream) => {
        response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
        response.end(Buffer.from(await upstream.arrayBuffer()));
      })
      .catch((cause: unknown) => {
        response.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
        response.end(String(cause));
      });
  });

  server.listen(port);

  return server;
}
