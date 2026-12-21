import { afterEach, describe, expect, it, vi } from "vitest";
import { readSignInForm } from "./form-request";

const url = "https://app.example.test/login";
const contentType = "application/x-www-form-urlencoded";

function form(body: BodyInit | null, length?: number) {
  const headers = new Headers({ "content-type": contentType });
  if (length !== undefined) headers.set("content-length", String(length));
  return new Request(url, { method: "POST", headers, body });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("readSignInForm", () => {
  it("文字コード指定付きのフォームを復号し、読み取りロックを解放する", async () => {
    const request = form("name=A+B&value=%2B");
    request.headers.set("content-type", `${contentType}; charset=utf-8`);
    await expect(readSignInForm(request)).resolves.toEqual(
      new URLSearchParams({ name: "A B", value: "+" }),
    );
    expect(request.body?.locked).toBe(false);
  });

  it("宣言と実測がともに8192バイトなら末尾まで読む", async () => {
    const value = "a".repeat(8190);
    await expect(readSignInForm(form(`x=${value}`, 8192))).resolves.toEqual(
      new URLSearchParams({ x: value }),
    );
  });

  it.each([null, "application/json"])("Content-Type が %s なら415を返す", async (type) => {
    const request = form("a=b");
    if (type === null) request.headers.delete("content-type");
    else request.headers.set("content-type", type);
    await expect(readSignInForm(request)).resolves.toBe(415);
  });

  it("宣言が8193バイトなら本文を読まずに413を返す", async () => {
    const request = form("a=b", 8193);
    await expect(readSignInForm(request)).resolves.toBe(413);
    expect(request.bodyUsed).toBe(false);
  });

  it("宣言が小さくても合計8193バイトで読み取りを中止する", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`x=${"あ".repeat(2730)}`));
        controller.enqueue(new Uint8Array([65]));
      },
      cancel,
    });
    const request = form(null, 1);
    vi.spyOn(request, "body", "get").mockReturnValue(stream);
    await expect(readSignInForm(request)).resolves.toBe(413);
    expect(cancel).toHaveBeenCalledOnce();
    expect(stream.locked).toBe(false);
  });

  it.each([
    { name: "本文なし", body: null },
    { name: "復号後に同じ項目名が重複", body: "name=a&%6eame=b" },
    { name: "UTF-8の途中で終了", body: new Uint8Array([0xe3]) },
  ])("$name なら400を返す", async ({ body }) => {
    const request = form(body);
    await expect(readSignInForm(request)).resolves.toBe(400);
    expect(request.body?.locked).not.toBe(true);
  });
});
