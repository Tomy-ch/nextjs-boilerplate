import { Buffer } from "node:buffer";
import { EventEmitter } from "node:events";
import type { RequestOptions } from "node:https";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSignInTransport } from "./sign-in-transport";

const config = { origin: "https://auth.example.test", caFile: "/test/ca", keyFile: "/test/key" };
const url = `${config.origin}/v1/sign-ins`;
const init = { method: "POST", body: JSON.stringify({ name: "テスト" }) };
const ca = Buffer.from("test-ca");

class Incoming extends EventEmitter {
  statusCode: number | undefined = 200;
  headers = { "retry-after": "2", "set-cookie": ["a=b"] };
  destroyed = false;
  destroy(error: Error) {
    this.destroyed = true;
    process.nextTick(() => this.emit("error", error));
  }
}

const { request, readFile, credential, createServiceCredential } = vi.hoisted(() => {
  const readCredential = vi.fn<() => Promise<string>>();
  return {
    request:
      vi.fn<
        (
          url: URL,
          options: RequestOptions,
          receive: (incoming: Incoming) => void,
        ) => EventEmitter & { end: (payload: string) => void }
      >(),
    readFile: vi.fn<() => Promise<Buffer>>(),
    credential: readCredential,
    createServiceCredential: vi.fn(() => readCredential),
  };
});

vi.mock("node:https", () => ({ request }));
vi.mock("node:fs/promises", () => ({ readFile }));
vi.mock("../auth/service-credential", () => ({ createServiceCredential }));

function respond(status: number | undefined, ...events: (Buffer | Error)[]) {
  const incoming = new Incoming();
  incoming.statusCode = status;
  incoming.on("error", () => undefined);
  const delivered: string[] = [];
  const end = vi.fn(() => {
    process.nextTick(() => {
      request.mock.lastCall?.[2](incoming);
      for (const event of [...events, "end"]) {
        if (incoming.destroyed) return;
        if (event instanceof Error) {
          incoming.destroy(event);
          return;
        }
        delivered.push(event === "end" ? "end" : "data");
        incoming.emit(event === "end" ? "end" : "data", event);
      }
    });
  });
  request.mockImplementationOnce(() => Object.assign(new EventEmitter(), { end }));
  return { end, incoming, delivered };
}

async function expectRejection(sent: Promise<Response>, error: Error) {
  const onRejected = vi.fn();
  sent.catch(onRejected);
  await vi.waitFor(() => {
    expect(onRejected).toHaveBeenCalledExactlyOnceWith(error);
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  readFile.mockResolvedValue(ca);
  credential.mockResolvedValue("test-credential");
});

describe("createSignInTransport", () => {
  // ----- 正常系 -----
  it("専用CAと資格情報を指定し本文のバイト長と中断信号を渡す", async () => {
    const { end } = respond(200, Buffer.from("ab"), Buffer.from("cd"));
    const signal = new AbortController().signal;
    const response = await createSignInTransport(config)(url, {
      ...init,
      signal,
      headers: { cookie: "test=1" },
    });
    expect(createServiceCredential).toHaveBeenCalledWith(config.keyFile);
    expect(readFile).toHaveBeenCalledWith(config.caFile);
    expect(request).toHaveBeenCalledWith(
      new URL(url),
      {
        method: "POST",
        signal,
        ca,
        minVersion: "TLSv1.2",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(init.body),
          "X-Bff-Credential": "test-credential",
        },
      },
      expect.any(Function),
    );
    expect(end).toHaveBeenCalledWith(init.body);
    expect(response.status).toBe(200);
    expect(response.headers.get("retry-after")).toBe("2");
    expect(response.headers.has("set-cookie")).toBe(false);
    await expect(response.text()).resolves.toBe("abcd");
  });

  it("追加入力には同じCAを再利用し、資格情報は取り直す", async () => {
    respond(200);
    respond(200);
    credential.mockResolvedValueOnce("first").mockResolvedValueOnce("second");
    const send = createSignInTransport(config);
    await send(url, init);
    await send(`${url}/challenges`, init);
    expect(readFile).toHaveBeenCalledOnce();
    expect(request.mock.calls[1]?.[0].href).toBe(`${url}/challenges`);
    expect(request.mock.calls[1]?.[1].headers).toMatchObject({ "X-Bff-Credential": "second" });
  });

  it.each([204, 205, 304])("%i では本文を返さない", async (status) => {
    respond(status);
    const response = await createSignInTransport(config)(url, init);
    expect(response.status).toBe(status);
    expect(response.body).toBeNull();
  });

  it("分割応答の合計が65536バイトなら読み切る", async () => {
    respond(200, Buffer.alloc(65535), Buffer.from("a"));
    const response = await createSignInTransport(config)(url, init);
    expect((await response.arrayBuffer()).byteLength).toBe(65536);
  });

  // ----- 異常系 -----
  it.each([
    { name: "URLオブジェクト", input: new URL(url), options: init },
    { name: "設定なし", input: url, options: undefined },
    { name: "GET", input: url, options: { ...init, method: "GET" } },
    {
      name: "文字列以外の本文",
      input: url,
      options: { method: "POST", body: new URLSearchParams() },
    },
  ])("$name は送らない", async ({ input, options }) => {
    await expect(createSignInTransport(config)(input, options)).rejects.toThrow(
      "認証要求の形式が不正です",
    );
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    "https://other.example.test/v1/sign-ins",
    `${url}?mode=test`,
    `${url}#section`,
    "https://name@auth.example.test/v1/sign-ins",
    "https://:test@auth.example.test/v1/sign-ins",
    `${url}/other`,
  ])("許可されていない宛先 %s には送らない", async (input) => {
    await expect(createSignInTransport(config)(input, init)).rejects.toThrow(
      "認証の接続先が不正です",
    );
    expect(request).not.toHaveBeenCalled();
    expect(credential).not.toHaveBeenCalled();
  });

  it("上流の429と再試行までの時間を、そのまま返す", async () => {
    respond(429, Buffer.from('{"code":"wait"}'));
    const response = await createSignInTransport(config)(url, init);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("2");
    await expect(response.text()).resolves.toBe('{"code":"wait"}');
  });

  it("ステータスがない応答は502にする", async () => {
    respond(undefined);
    expect((await createSignInTransport(config)(url, init)).status).toBe(502);
  });

  it("合計65537バイトに達した時点で受信を中止する", async () => {
    const { incoming, delivered } = respond(
      200,
      Buffer.alloc(65536),
      Buffer.from("a"),
      Buffer.from("b"),
    );
    await expectRejection(
      createSignInTransport(config)(url, init),
      new Error("認証の応答が上限を超えました"),
    );
    expect(incoming.destroyed).toBe(true);
    expect(delivered).toEqual(["data", "data"]);
  });

  it("送信エラーを呼び出し元に返す", async () => {
    const error = new Error("送信失敗");
    const outgoing = new EventEmitter();
    outgoing.on("error", () => undefined);
    request.mockReturnValueOnce(
      Object.assign(outgoing, {
        end: () => process.nextTick(() => outgoing.emit("error", error)),
      }),
    );
    await expectRejection(createSignInTransport(config)(url, init), error);
  });

  it("応答の途中のエラーを呼び出し元に返す", async () => {
    const error = new Error("受信失敗");
    respond(200, Buffer.from("ab"), error);
    await expectRejection(createSignInTransport(config)(url, init), error);
  });
});
