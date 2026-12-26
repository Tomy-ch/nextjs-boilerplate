// @vitest-environment jsdom

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { Carousel, CarouselContent, CarouselItem } from "../../container/carousel/carousel";
import { ImageViewer, type ViewableImage } from "./image-viewer";

const IMAGES: readonly ViewableImage[] = [
  { src: "/first.png", alt: "1 枚目" },
  { src: "/second.png", alt: "2 枚目" },
  { src: "/third.png", alt: "3 枚目" },
];

/** carousel の中に置いた状態。位置の往復はこの形でしか起きない。 */
function renderInsideCarousel() {
  return render(
    <Carousel aria-label="画像">
      <CarouselContent>
        {IMAGES.map((image, index) => (
          <CarouselItem aria-label={`${index + 1} / ${IMAGES.length}`} key={image.alt}>
            <ImageViewer images={IMAGES} index={index}>
              <span>{image.alt}の縮小版</span>
            </ImageViewer>
          </CarouselItem>
        ))}
      </CarouselContent>
    </Carousel>,
  );
}

/**
 * 本体の carousel に矩形と送りの記録を仕込む。jsdom は `scrollBy` を持たず（共有 setup が
 * no-op で補っている）、矩形も 0 になるため、寄せた量を観測するにはここで与えるしかない。
 */
function watchHost(): ReturnType<typeof vi.fn> {
  const content = document.querySelector('[data-slot="carousel-content"]');

  if (content === null) {
    throw new Error("本体の carousel がありません");
  }

  const scrollBy = vi.fn();

  content.scrollBy = scrollBy;
  content.getBoundingClientRect = () => new DOMRect(0, 0, 300, 300);

  for (const [index, slide] of [
    ...content.querySelectorAll('[data-slot="carousel-item"]'),
  ].entries()) {
    slide.getBoundingClientRect = () => new DOMRect(index * 300, 0, 300, 300);
  }

  return scrollBy;
}

/**
 * 拡大版の slide に矩形を与える。jsdom はレイアウトを計算せず矩形がすべて 0 になるため、
 * 「どの slide が見えているか」を実測で決める `currentSlideIndex` が常に先頭を返してしまう。
 * 送った先を占めている状態を寸法で与えて、位置の往復そのものを検証できるようにする。
 */
function showSlide(dialog: HTMLElement, position: number): void {
  const content = dialog.querySelector('[data-slot="carousel-content"]');

  if (content === null) {
    throw new Error("拡大版の carousel がありません");
  }

  content.getBoundingClientRect = () => new DOMRect(0, 0, 300, 300);

  for (const [index, slide] of [
    ...content.querySelectorAll('[data-slot="carousel-item"]'),
  ].entries()) {
    const left = (index - position) * 300;

    slide.getBoundingClientRect = () => new DOMRect(left, 0, 300, 300);
  }
}

/**
 * 開く前から全要素に矩形と送りの記録を仕込む。開始位置は拡大版が描かれた瞬間に寄せるため、
 * 開いたあとに要素へ仕込んでも観測できない。
 */
function watchFromMount() {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const isSlide = this.matches('[data-slot="carousel-item"]');
    const position = isSlide ? [...(this.parentElement?.children ?? [])].indexOf(this) : 0;

    return new DOMRect(position * 300, 0, 300, 300);
  });

  return vi.spyOn(Element.prototype, "scrollBy").mockImplementation(() => {});
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ImageViewer", () => {
  it("縮小版を押せる操作として出す", () => {
    render(
      <ImageViewer images={IMAGES} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    expect(screen.getByRole("button", { name: "1 枚目を拡大する" })).toBeVisible();
  });

  it("押すまで拡大版を描かない", () => {
    render(
      <ImageViewer images={IMAGES} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("押すと拡大版を開き、画像の説明を名前にする", async () => {
    render(
      <ImageViewer images={IMAGES} index={1}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    await userEvent.click(screen.getByRole("button", { name: "2 枚目を拡大する" }));

    expect(screen.getByRole("dialog")).toHaveAccessibleName("2 枚目");
  });

  it("拡大版に全部の画像を載せ、送れるようにする", async () => {
    render(
      <ImageViewer images={IMAGES} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));

    const dialog = within(screen.getByRole("dialog"));

    expect(dialog.getAllByRole("group")).toHaveLength(IMAGES.length);
    expect(dialog.getAllByRole("link", { name: "次へ" }).length).toBeGreaterThan(0);

    for (const { file, name, slide } of [
      { file: "first.png", name: "1 枚目", slide: "1 / 3" },
      { file: "second.png", name: "2 枚目", slide: "2 / 3" },
      { file: "third.png", name: "3 枚目", slide: "3 / 3" },
    ]) {
      const image = within(dialog.getByRole("group", { name: slide })).getByRole("img", { name });

      expect(image).toHaveAttribute("src", expect.stringContaining(file));
    }
  });

  it("Escape で閉じる", async () => {
    render(
      <ImageViewer images={IMAGES} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("carousel の中でも、押した位置の trigger から開く", async () => {
    renderInsideCarousel();

    await userEvent.click(screen.getByRole("button", { name: "3 枚目を拡大する" }));

    expect(screen.getByRole("dialog")).toHaveAccessibleName("3 枚目");
  });

  it.each([
    { left: 300, name: "2 枚目" },
    { left: 600, name: "3 枚目" },
  ])("$name を押すと、開いた時点でその画像へ拡大版を寄せる", async ({ left, name }) => {
    renderInsideCarousel();

    const scrollBy = watchFromMount();

    await userEvent.click(screen.getByRole("button", { name: `${name}を拡大する` }));

    const viewer = screen.getByRole("dialog").querySelector('[data-slot="carousel-content"]');

    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left });
    expect(scrollBy.mock.contexts[0]).toBe(viewer);
  });

  it("1 枚目には「前へ」を置かず、「次へ」は 2 枚目を指す", async () => {
    render(
      <ImageViewer images={IMAGES} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));

    const dialog = within(screen.getByRole("dialog"));
    const first = within(dialog.getByRole("group", { name: "1 / 3" }));

    expect(first.queryByRole("link", { name: "前へ" })).not.toBeInTheDocument();
    expect(
      document.getElementById(
        first.getByRole<HTMLAnchorElement>("link", { name: "次へ" }).hash.slice(1),
      ),
    ).toBe(dialog.getByRole("group", { name: "2 / 3" }));
  });

  it("中間の 1 枚は「前へ」が 1 枚目を、「次へ」が 3 枚目を指す", async () => {
    render(
      <ImageViewer images={IMAGES} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));

    const dialog = within(screen.getByRole("dialog"));
    const middle = within(dialog.getByRole("group", { name: "2 / 3" }));

    expect(
      document.getElementById(
        middle.getByRole<HTMLAnchorElement>("link", { name: "前へ" }).hash.slice(1),
      ),
    ).toBe(dialog.getByRole("group", { name: "1 / 3" }));
    expect(
      document.getElementById(
        middle.getByRole<HTMLAnchorElement>("link", { name: "次へ" }).hash.slice(1),
      ),
    ).toBe(dialog.getByRole("group", { name: "3 / 3" }));
  });

  it("最後の 1 枚には「次へ」を置かず、「前へ」は 2 枚目を指す", async () => {
    render(
      <ImageViewer images={IMAGES} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));

    const dialog = within(screen.getByRole("dialog"));
    const last = within(dialog.getByRole("group", { name: "3 / 3" }));

    expect(last.queryByRole("link", { name: "次へ" })).not.toBeInTheDocument();
    expect(
      document.getElementById(
        last.getByRole<HTMLAnchorElement>("link", { name: "前へ" }).hash.slice(1),
      ),
    ).toBe(dialog.getByRole("group", { name: "2 / 3" }));
  });

  it("画像を送らずに閉じると、開いた位置の trigger に focus が戻る", async () => {
    renderInsideCarousel();

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));
    await userEvent.keyboard("{Escape}");

    // 送っていないので、開いた位置の trigger がそのまま行き先になる。
    expect(screen.getByRole("button", { name: "1 枚目を拡大する" })).toHaveFocus();
  });

  it("拡大版で送ってから閉じると、送り終えた位置の trigger へ focus を移す", async () => {
    renderInsideCarousel();

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));
    showSlide(screen.getByRole("dialog"), 2);
    await userEvent.keyboard("{Escape}");

    expect(screen.getByRole("button", { name: "3 枚目を拡大する" })).toHaveFocus();
  });

  it("拡大版で送ってから閉じると、本体も送り終えた位置へ寄る", async () => {
    renderInsideCarousel();

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));

    const scrollBy = watchHost();

    showSlide(screen.getByRole("dialog"), 2);
    await userEvent.keyboard("{Escape}");

    // 3 枚目 (left=600) を先頭 (left=0) へ寄せるので 600。開いた位置のままなら 0 になる。
    expect(scrollBy).toHaveBeenCalledWith({ left: 600 });
  });

  it("閉じるボタンで閉じても、本体は送り終えた位置へ寄る", async () => {
    renderInsideCarousel();

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));

    const scrollBy = watchHost();

    showSlide(screen.getByRole("dialog"), 2);
    await userEvent.click(screen.getByRole("button", { name: "閉じる" }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "3 枚目を拡大する" })).toHaveFocus(),
    );
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left: 600 });
  });

  it("戻る操作で閉じても、本体は送り終えた位置へ寄る", async () => {
    renderInsideCarousel();

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));

    const scrollBy = watchHost();

    showSlide(screen.getByRole("dialog"), 2);
    act(() => {
      window.history.replaceState(null, "");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "3 枚目を拡大する" })).toHaveFocus(),
    );
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left: 600 });
  });

  it("送り終えた位置の trigger へ focus を移すとき、スクロールは起こさない", async () => {
    renderInsideCarousel();

    const reached = screen.getByRole("button", { name: "3 枚目を拡大する" });
    const focus = vi.spyOn(reached, "focus");

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));
    showSlide(screen.getByRole("dialog"), 2);
    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true }));
  });

  it("carousel の外で閉じると、既定の focus 復帰に任せる", async () => {
    render(
      <ImageViewer images={IMAGES} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));
    await userEvent.keyboard("{Escape}");

    expect(screen.getByRole("button", { name: "1 枚目を拡大する" })).toHaveFocus();
  });

  it("slide を持たない領域に置かれても、寄せる相手が無いだけで落ちない", async () => {
    render(
      <Carousel aria-label="画像">
        <CarouselContent>
          <ImageViewer images={IMAGES} index={0}>
            <span>縮小版</span>
          </ImageViewer>
        </CarouselContent>
      </Carousel>,
    );

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));

    const scrollBy = watchHost();

    await userEvent.keyboard("{Escape}");

    expect(screen.getByRole("button", { name: "1 枚目を拡大する" })).toHaveFocus();
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("trigger に印刷時に隠す class を付ける", () => {
    render(
      <ImageViewer images={IMAGES} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    expect(screen.getByRole("button", { name: "1 枚目を拡大する" })).toHaveClass("print-hidden");
  });

  it("a11y 違反が無い", async () => {
    const { container } = render(
      <ImageViewer images={IMAGES} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    expect((await axe(container)).violations).toEqual([]);
  });

  it("拡大版を開いた状態で a11y 自動検査に違反しない", async () => {
    const { baseElement } = render(
      <ImageViewer images={IMAGES} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    await userEvent.click(screen.getByRole("button", { name: "1 枚目を拡大する" }));

    const result = await axe(baseElement, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });

    expect(within(baseElement).getByRole("dialog")).toBeInTheDocument();
    expect(result.violations).toEqual([]);
  });

  it("枚数の外を指されたら何も描かない", () => {
    const { container } = render(
      <ImageViewer images={IMAGES} index={9}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("画像が 1 枚も無ければ何も描かない", () => {
    const { container } = render(
      <ImageViewer images={[]} index={0}>
        <span>縮小版</span>
      </ImageViewer>,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
