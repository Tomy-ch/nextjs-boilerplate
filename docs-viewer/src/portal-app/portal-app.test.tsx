// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { delay, HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import type { DocsJson } from "../docs-json/docs-json";
import { parseMarkdownDocument } from "../markdown/markdown-document";
import { PortalApp } from "./portal-app";

// 本物の変換を包み、呼ばれたことだけを記録する。遅れて届いた応答を処理し終えたことを
// 知る印に使う。
vi.mock("../markdown/markdown-document", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../markdown/markdown-document")>();

  return { ...actual, parseMarkdownDocument: vi.fn(actual.parseMarkdownDocument) };
});

const docs: DocsJson = {
  title: "Documentation",
  subtitle: "boilerplate",
  groups: [
    {
      title: "Architecture",
      slug: "architecture",
      sections: [
        {
          id: "adr",
          slug: "adr",
          title: "ADR",
          items: [{ name: "ADR 0001", path: "./guides/0001.md", lang: "all" }],
          subgroups: [
            {
              title: "Layer",
              items: [{ name: "ADR 0008", path: "./guides/0021.md", lang: "all" }],
            },
          ],
        },
      ],
    },
    {
      title: "Get Started",
      slug: "get-started",
      sections: [
        {
          id: "setup",
          slug: "setup",
          title: "Setup",
          items: [{ name: "Setup", path: "./guides/setup.md", lang: "all" }],
        },
      ],
    },
  ],
  referenceLinks: [{ sectionId: "coverage", title: "Coverage", path: "./coverage/index.html" }],
};

function setHash(hash: string) {
  window.location.hash = hash;
}

/** 手で解放するまで待たせる門。応答の届く順をテストが決めるために使う。 */
function gate(): { readonly opened: Promise<void>; readonly open: () => void } {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });

  return { open, opened };
}

/** 待ち行列に残った後続の処理を流し切る。 */
function settle(): Promise<void> {
  return act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      }),
  );
}

const server = setupServer();

const scrollIntoView = vi.fn();

beforeEach(() => {
  setHash("");
  scrollIntoView.mockClear();
  vi.mocked(parseMarkdownDocument).mockClear();
  // jsdom は scrollIntoView を実装しない。呼ばれたことだけを見たいので差し替える。
  Element.prototype.scrollIntoView = scrollIntoView;
});

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));

afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

afterAll(() => server.close());

describe("PortalApp", () => {
  // ----- 並べる項目があるとき -----
  it("題を第 1 レベルの見出しにし、副題を表示する", () => {
    render(<PortalApp docs={docs} />);

    expect(screen.getByRole("heading", { level: 1, name: "Documentation" })).toBeInTheDocument();
    expect(screen.getByText("boilerplate")).toBeInTheDocument();
  });

  it("位置ハッシュが未指定なら先頭の group を表示する", () => {
    render(<PortalApp docs={docs} />);

    expect(screen.getByRole("heading", { level: 2, name: "Architecture" })).toBeInTheDocument();
  });

  it("位置ハッシュが指す group を表示する", () => {
    setHash("#/get-started");

    render(<PortalApp docs={docs} />);

    expect(screen.getByRole("heading", { level: 2, name: "Get Started" })).toBeInTheDocument();
  });

  it("位置ハッシュの変化に追従して表示する group を切り替える", async () => {
    render(<PortalApp docs={docs} />);

    act(() => {
      setHash("#/get-started");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });

    expect(
      await screen.findByRole("heading", { level: 2, name: "Get Started" }),
    ).toBeInTheDocument();
  });

  it("section の項目と subgroup の項目をどちらも並べる", () => {
    render(<PortalApp docs={docs} />);

    expect(screen.getByRole("button", { name: "ADR 0001" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ADR 0008" })).toBeInTheDocument();
  });

  it("表示言語を切り替えると絞り込みが変わる", async () => {
    const bilingual: DocsJson = {
      ...docs,
      groups: [
        {
          title: "Architecture",
          slug: "architecture",
          sections: [
            {
              id: "adr",
              slug: "adr",
              title: "ADR",
              items: [
                { name: "ADR (EN)", path: "./guides/adr.md", lang: "en" },
                { name: "ADR (JA)", path: "./guides/adr.ja.md", lang: "ja" },
              ],
            },
          ],
        },
      ],
    };

    render(<PortalApp docs={bilingual} />);
    expect(screen.getByRole("button", { name: "ADR (EN)" })).toBeInTheDocument();

    screen.getByRole("radio", { name: "JA" }).click();

    expect(await screen.findByRole("button", { name: "ADR (JA)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ADR (EN)" })).not.toBeInTheDocument();
  });

  it("表示言語を戻すと元の絞り込みに戻る", async () => {
    const bilingual: DocsJson = {
      ...docs,
      groups: [
        {
          title: "Architecture",
          slug: "architecture",
          sections: [
            {
              id: "adr",
              slug: "adr",
              title: "ADR",
              items: [
                { name: "ADR (EN)", path: "./guides/adr.md", lang: "en" },
                { name: "ADR (JA)", path: "./guides/adr.ja.md", lang: "ja" },
              ],
            },
          ],
        },
      ],
    };

    render(<PortalApp docs={bilingual} />);
    screen.getByRole("radio", { name: "JA" }).click();
    expect(await screen.findByRole("button", { name: "ADR (JA)" })).toBeInTheDocument();

    screen.getByRole("radio", { name: "EN" }).click();

    expect(await screen.findByRole("button", { name: "ADR (EN)" })).toBeInTheDocument();
  });

  it("検索語に一致した項目を結果として並べる", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    render(<PortalApp docs={docs} />);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search documentation" }), {
      target: { value: "Setup" },
    });

    act(() => {
      vi.advanceTimersByTime(400);
    });

    expect(await screen.findByRole("heading", { name: /Search results/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Setup" })).toBeInTheDocument();
  });

  it("section を指すハッシュではその見出しまで送る", () => {
    setHash("#/architecture/adr");
    render(<PortalApp docs={docs} />);

    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
  });

  it("section を指さないハッシュでは送らない", () => {
    setHash("#/architecture");
    render(<PortalApp docs={docs} />);

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("常設リンクをサイドバーに置く", () => {
    render(<PortalApp docs={docs} />);

    expect(screen.getByRole("link", { name: "Coverage" })).toHaveAttribute(
      "href",
      "./coverage/index.html",
    );
  });

  it("本文の応答を待つ間は dialog に取得中と表示する", async () => {
    // 応答を返さないままにする。返してしまうと、面が出た時点で本文が入っていることがあり、
    // 取得中の姿を捉えられるかどうかが取得の速さ次第になる。
    server.use(http.get("*/guides/0001.md", () => delay("infinite")));

    render(<PortalApp docs={docs} />);
    screen.getByRole("button", { name: "ADR 0001" }).click();

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Loading...")).toBeInTheDocument();
  });

  it("取得が終わると本文へ差し替える", async () => {
    server.use(http.get("*/guides/0001.md", () => HttpResponse.text("## 節\n\n本文\n")));

    render(<PortalApp docs={docs} />);
    screen.getByRole("button", { name: "ADR 0001" }).click();

    expect(await screen.findByRole("heading", { level: 2, name: "節" })).toBeInTheDocument();
    expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
  });

  it("閉じるボタンで dialog を取り除く", async () => {
    server.use(http.get("*/guides/0001.md", () => HttpResponse.text("本文")));

    render(<PortalApp docs={docs} />);
    screen.getByRole("button", { name: "ADR 0001" }).click();

    const dialog = await screen.findByRole("dialog");

    screen.getByRole("button", { name: "閉じる" }).click();

    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  });

  it("取得中に面を閉じたら、あとから応答が届いても面を開き直さない", async () => {
    const response = gate();

    server.use(
      http.get("*/guides/0001.md", async () => {
        await response.opened;

        return HttpResponse.text("## 節\n\n本文\n");
      }),
    );

    render(<PortalApp docs={docs} />);
    screen.getByRole("button", { name: "ADR 0001" }).click();

    const dialog = await screen.findByRole("dialog");

    screen.getByRole("button", { name: "閉じる" }).click();
    await waitFor(() => expect(dialog).not.toBeInTheDocument());

    response.open();
    await waitFor(() => expect(parseMarkdownDocument).toHaveBeenCalledTimes(1));
    await settle();

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("先に開いた文書の応答が後から届いても、後に開いた文書の題と本文を残す", async () => {
    const first = gate();

    server.use(
      http.get("*/guides/0001.md", async () => {
        await first.opened;

        return HttpResponse.text("## 先の節\n\n先の本文\n");
      }),
      http.get("*/guides/0021.md", () => HttpResponse.text("## 後の節\n\n後の本文\n")),
    );

    render(<PortalApp docs={docs} />);
    // 面が開くと背後は支援技術から隠れるので、カードは開く前に掴んでおく。
    const earlier = screen.getByRole("button", { name: "ADR 0001" });
    const later = screen.getByRole("button", { name: "ADR 0008" });

    earlier.click();
    await screen.findByRole("dialog");
    later.click();
    expect(await screen.findByRole("heading", { level: 2, name: "後の節" })).toBeInTheDocument();

    first.open();
    await waitFor(() => expect(parseMarkdownDocument).toHaveBeenCalledTimes(2));
    await settle();

    expect(screen.getByRole("dialog", { name: "ADR 0008" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "後の節" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "先の節" })).not.toBeInTheDocument();
  });

  it("a11y 自動検査に違反しない", async () => {
    const { container } = render(<PortalApp docs={docs} />);

    expect(
      (
        await axe(container, {
          rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
        })
      ).violations,
    ).toEqual([]);
  });

  it("文書を開いた面も a11y 自動検査に違反しない", async () => {
    server.use(http.get("*/guides/0001.md", () => HttpResponse.text("## 節\n\n本文\n")));

    // Dialog は Portal で body 直下へ描くため baseElement を渡す。
    const { baseElement } = render(<PortalApp docs={docs} />);

    screen.getByRole("button", { name: "ADR 0001" }).click();
    await screen.findByRole("dialog");

    expect(
      (
        await axe(baseElement, {
          rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
        })
      ).violations,
    ).toEqual([]);
  });

  // ----- 並べる項目が無いとき -----
  it("表示できる group が無ければその旨を示す", () => {
    render(<PortalApp docs={{ ...docs, groups: [] }} />);

    expect(screen.getByText("No items to display.")).toBeInTheDocument();
  });

  it("検索語に一致しなければその旨を示す", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    render(<PortalApp docs={docs} />);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search documentation" }), {
      target: { value: "該当しない語" },
    });

    act(() => {
      vi.advanceTimersByTime(400);
    });

    expect(await screen.findByText("No matching items.")).toBeInTheDocument();
  });

  // ----- 開いた文書を取得できなかったとき -----
  it("文書の取得に失敗したら面を開いたままにしない", async () => {
    server.use(http.get("*/guides/0001.md", () => new HttpResponse(null, { status: 404 })));

    render(<PortalApp docs={docs} />);
    screen.getByRole("button", { name: "ADR 0001" }).click();

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("先に開いた文書の取得が後から失敗しても、後に開いた文書の面を閉じない", async () => {
    const first = gate();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    server.use(
      http.get("*/guides/0001.md", async () => {
        await first.opened;

        return new HttpResponse(null, { status: 404 });
      }),
      http.get("*/guides/0021.md", () => HttpResponse.text("## 後の節\n\n後の本文\n")),
    );

    render(<PortalApp docs={docs} />);
    const earlier = screen.getByRole("button", { name: "ADR 0001" });
    const later = screen.getByRole("button", { name: "ADR 0008" });

    earlier.click();
    await screen.findByRole("dialog");
    later.click();
    expect(await screen.findByRole("heading", { level: 2, name: "後の節" })).toBeInTheDocument();

    first.open();
    await act(async () => {
      await fetchSpy.mock.results[0]?.value;
    });
    await settle();

    expect(screen.getByRole("dialog", { name: "ADR 0008" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "後の節" })).toBeInTheDocument();
  });
});
