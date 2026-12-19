import { describe, expect, it } from "vitest";

import { exitCodeOf, portOf, servesMockApi } from "./build";

describe("portOf", () => {
  // ----- 正常系 -----
  it("URL が名乗ったポートを読む", () => {
    expect(portOf("http://localhost:8080")).toBe(8080);
  });

  it("http の既定のポートを補う", () => {
    expect(portOf("http://example.test/v1")).toBe(80);
  });

  it("https の既定のポートを補う", () => {
    expect(portOf("https://example.test")).toBe(443);
  });

  // ----- 異常系 -----
  it("URL として読めなければ投げる", () => {
    expect(() => portOf("8080")).toThrow();
  });
});

describe("servesMockApi", () => {
  // ----- 正常系 -----
  it("mock を名乗る build は取得先を自分で立てる", () => {
    expect(servesMockApi("mock")).toBe(true);
  });

  it("live を名乗る build は立てない", () => {
    expect(servesMockApi("live")).toBe(false);
  });

  it("名乗りが無い build は立てない", () => {
    expect(servesMockApi(undefined)).toBe(false);
  });
});

describe("exitCodeOf", () => {
  // ----- 正常系 -----
  it("自分で終わった build の終了コードをそのまま返す", () => {
    expect(exitCodeOf(0, null)).toBe(0);
    expect(exitCodeOf(2, null)).toBe(2);
  });

  // ----- 異常系 -----
  it("SIGKILL で止まった build は 128 + 9 を返す", () => {
    expect(exitCodeOf(null, "SIGKILL")).toBe(137);
  });

  it("SIGTERM で止まった build は 128 + 15 を返す", () => {
    expect(exitCodeOf(null, "SIGTERM")).toBe(143);
  });

  it("終了コードもシグナルも無ければ 1 を返す", () => {
    expect(exitCodeOf(null, null)).toBe(1);
  });
});
