// @vitest-environment jsdom

import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type MouseEventHandler, useId } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { axe } from "vitest-axe";

import { Carousel, CarouselContent, CarouselItem } from "./carousel";
import {
  CarouselLink,
  CarouselNext,
  CarouselPrevious,
  CarouselThumbnails,
} from "./carousel-navigation";

const SLIDES = [1, 2, 3];
const SLIDE_WIDTH = 320;

const scrollBy = vi.fn();
const originalScrollBy = Element.prototype.scrollBy;

function StepFixture({ onClick }: { onClick?: MouseEventHandler<HTMLAnchorElement> }) {
  const slideId = useId();

  return (
    <Carousel aria-label="サンプル画像">
      <CarouselContent>
        {SLIDES.map((position) => (
          <CarouselItem
            aria-label={`${position} / ${SLIDES.length}`}
            id={`${slideId}-${position}`}
            key={position}
          >
            内容 {position}
            {position > 1 ? (
              <CarouselPrevious href={`#${slideId}-${position - 1}`} onClick={onClick} />
            ) : null}
            {position < SLIDES.length ? (
              <CarouselNext href={`#${slideId}-${position + 1}`} onClick={onClick} />
            ) : null}
          </CarouselItem>
        ))}
      </CarouselContent>
    </Carousel>
  );
}

function layOutSlides(container: HTMLElement, scrolledBy = 0) {
  const content = container.querySelector('[data-slot="carousel-content"]');

  if (content) {
    content.getBoundingClientRect = () => new DOMRect(0, 0, SLIDE_WIDTH, SLIDE_WIDTH);
  }

  const items = [...container.querySelectorAll('[data-slot="carousel-item"]')];

  for (const [index, item] of items.entries()) {
    const left = index * SLIDE_WIDTH - scrolledBy;

    item.getBoundingClientRect = () => new DOMRect(left, 0, SLIDE_WIDTH, SLIDE_WIDTH);
  }
}

type ObserverEntry = { target: Element; intersectionRatio: number };

type Observation = {
  callback: (entries: ObserverEntry[]) => void;
  options: IntersectionObserverInit | undefined;
  targets: Element[];
};

const observed: Observation[] = [];

class IntersectionObserverStub {
  private readonly entry: Observation;

  constructor(callback: (entries: ObserverEntry[]) => void, options?: IntersectionObserverInit) {
    this.entry = { callback, options, targets: [] };
    observed.push(this.entry);
  }

  observe(target: Element) {
    this.entry.targets.push(target);
  }

  unobserve() {}

  takeRecords() {
    return [];
  }

  disconnect() {
    this.entry.targets = [];
  }
}

const firstSlideId = (slideId: string) => `${slideId}-1`;
const missingSlideId = () => "存在しない";

function ThumbnailFixture({
  defaultCurrentId,
  onClick,
  visibleSlides = SLIDES,
}: {
  defaultCurrentId?: (slideId: string) => string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  visibleSlides?: number[];
}) {
  const slideId = useId();

  return (
    <Carousel aria-label="サンプル画像">
      <CarouselContent>
        {visibleSlides.map((position) => (
          <CarouselItem
            aria-label={`${position} / ${SLIDES.length}`}
            id={`${slideId}-${position}`}
            key={position}
          >
            内容 {position}
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselThumbnails
        aria-label="画像の一覧"
        defaultCurrentId={defaultCurrentId === undefined ? undefined : defaultCurrentId(slideId)}
      >
        {SLIDES.map((position) => (
          <CarouselLink href={`#${slideId}-${position}`} key={position} onClick={onClick}>
            {position} 枚目
          </CarouselLink>
        ))}
      </CarouselThumbnails>
    </Carousel>
  );
}

function reportVisibility(container: HTMLElement, ratioOf: (position: number) => number) {
  const slides = [...container.querySelectorAll('[data-slot="carousel-item"]')];

  act(() => {
    for (const { callback, targets } of observed) {
      if (targets.length > 0) {
        callback(
          slides
            .map((target, index) => ({ target, intersectionRatio: ratioOf(index + 1) }))
            .filter((entry) => entry.intersectionRatio >= 0),
        );
      }
    }
  });
}

function layOutStrip(container: HTMLElement, stripWidth: number, linkWidth: number) {
  const strip = screen.getByRole("list", { name: "画像の一覧" });

  strip.getBoundingClientRect = () => new DOMRect(0, 0, stripWidth, 40);

  for (const [index, link] of [
    ...container.querySelectorAll('[data-slot="carousel-link"]'),
  ].entries()) {
    link.getBoundingClientRect = () => new DOMRect(index * linkWidth, 0, linkWidth, 40);
  }

  scrollBy.mockClear();
}

/**
 * 次の click で既定動作が止められたかを拾う。
 *
 * @remarks
 * 「fragment へ飛ばさずに送り領域だけを動かす」は、`preventDefault` が呼ばれたかどうかでしか
 * 見えません。発火した側の戻り値で見ると、押下を組み立てる手段に検証が縛られます。
 *
 * 拾ったあとは既定動作を止めます。jsdom は fragment 遷移を遅れて行うため、止めないと URL と履歴が
 * 後続のケースへ残ります。
 */
function watchPreventDefault(): { get prevented(): boolean | undefined } {
  let prevented: boolean | undefined;

  const listener = (event: Event) => {
    prevented = event.defaultPrevented;
    event.preventDefault();
  };

  document.addEventListener("click", listener, { capture: false, once: true });
  onTestFinished(() => document.removeEventListener("click", listener));

  return {
    get prevented() {
      return prevented;
    },
  };
}

/** slide の中に置かれた送りの link。 */
function linkIn(slide: string, name: string): HTMLElement {
  return within(screen.getByRole("group", { name: slide })).getByRole("link", { name });
}

describe("CarouselThumbnails", () => {
  beforeEach(() => {
    observed.length = 0;
    scrollBy.mockClear();
    Element.prototype.scrollBy = scrollBy;
    vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
  });

  afterEach(() => {
    Element.prototype.scrollBy = originalScrollBy;
    vi.unstubAllGlobals();
  });

  it("名前のある一覧として公開し、初期 ID を省くと印を付けない", () => {
    render(<ThumbnailFixture />);

    expect(screen.getByRole("list", { name: "画像の一覧" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1 枚目" })).not.toHaveAttribute("aria-current");
  });

  it("defaultCurrentId が指す link に初期表示で印を付ける", () => {
    render(<ThumbnailFixture defaultCurrentId={firstSlideId} />);

    expect(screen.getByRole("link", { name: "1 枚目" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "2 枚目" })).not.toHaveAttribute("aria-current");
  });

  it("サーバの描画でも、defaultCurrentId が指す link だけに印を付ける", () => {
    const markup = renderToStaticMarkup(<ThumbnailFixture defaultCurrentId={firstSlideId} />);
    const server = new DOMParser().parseFromString(markup, "text/html");

    const marked = [...server.querySelectorAll('[aria-current="true"]')];

    expect(marked.map((link) => link.textContent)).toEqual(["1 枚目"]);
  });

  it("main の slide を観測対象にする", () => {
    const { container } = render(<ThumbnailFixture />);

    expect(observed.at(-1)?.targets).toEqual([
      ...container.querySelectorAll('[data-slot="carousel-item"]'),
    ]);
  });

  it("carousel が並んでいても、同じ carousel の送り領域を基準に観測する", () => {
    const { container } = render(
      <>
        <ThumbnailFixture />
        <ThumbnailFixture />
      </>,
    );

    const contents = [...container.querySelectorAll('[data-slot="carousel-content"]')];

    expect(contents).toHaveLength(2);

    for (const content of contents) {
      const observation = observed.find(({ targets }) =>
        targets.some((target) => content.contains(target)),
      );

      expect(observation?.options?.root).toBe(content);

      act(() => {
        observation?.callback(
          observation.targets.slice(-1).map((target) => ({ target, intersectionRatio: 1 })),
        );
      });
    }

    const currentNames = screen.getAllByRole("list", { name: "画像の一覧" }).map((list) =>
      within(list)
        .queryAllByRole("link", { current: true })
        .map((link) => link.textContent),
    );

    expect(currentNames).toEqual([["3 枚目"], ["3 枚目"]]);
  });

  it("隠れた状態と全体が見える状態の間にも、観測の閾値を置く", () => {
    render(<ThumbnailFixture />);

    const thresholds = [observed.at(-1)?.options?.threshold ?? 0].flat();

    expect(thresholds.filter((ratio) => ratio > 0 && ratio < 1)).not.toHaveLength(0);
  });

  it("もっとも見えている slide へ現在地の印が移る", () => {
    const { container } = render(<ThumbnailFixture />);

    reportVisibility(container, (position) => (position === 3 ? 1 : 0));

    expect(screen.getByRole("link", { name: "3 枚目" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "1 枚目" })).not.toHaveAttribute("aria-current");
  });

  it("報告のない slide は見えていないものとして扱う", () => {
    const { container } = render(<ThumbnailFixture />);

    reportVisibility(container, (position) => (position === 2 ? 1 : -1));

    expect(screen.getByRole("link", { name: "2 枚目" })).toHaveAttribute("aria-current", "true");
  });

  it("一部だけ見えている slide どうしは、それぞれ最後に届いた割合で比べる", () => {
    const { container } = render(<ThumbnailFixture />);

    reportVisibility(container, (position) => (position === 3 ? 0.75 : -1));
    expect(screen.getByRole("link", { current: true })).toHaveAccessibleName("3 枚目");

    reportVisibility(container, (position) => (position === 2 ? 0.25 : -1));
    expect(screen.getByRole("link", { current: true })).toHaveAccessibleName("3 枚目");

    reportVisibility(container, (position) => (position === 3 ? 0.1 : -1));
    expect(screen.getByRole("link", { current: true })).toHaveAccessibleName("2 枚目");
  });

  it("見え方が同じなら、先に現れた slide を現在地にする", () => {
    const { container } = render(<ThumbnailFixture />);

    reportVisibility(container, (position) => (position === 3 ? 0.5 : -1));
    reportVisibility(container, (position) => (position === 2 ? 0.5 : -1));

    expect(screen.getByRole("link", { current: true })).toHaveAccessibleName("2 枚目");
  });

  it("取り除かれたら観測をやめる", () => {
    const { unmount } = render(<ThumbnailFixture />);

    expect(observed.at(-1)?.targets).toHaveLength(SLIDES.length);

    unmount();

    expect(observed.at(-1)?.targets).toEqual([]);
  });

  it("現在地の link が一覧に収まっていれば一覧を動かさない", () => {
    const { container } = render(<ThumbnailFixture />);
    layOutStrip(container, 300, 60);

    reportVisibility(container, (position) => (position === 2 ? 1 : 0));

    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("現在地の link が一覧の左端に接していれば一覧を動かさない", () => {
    const { container } = render(<ThumbnailFixture />);
    layOutStrip(container, 300, 60);

    reportVisibility(container, (position) => (position === 1 ? 1 : 0));

    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("縦積みの一覧では、現在地の印だけを移して一覧を動かさない", () => {
    const { container } = render(<ThumbnailFixture />);
    layOutStrip(container, 60, 60);

    for (const [index, link] of screen.getAllByRole("link").entries()) {
      link.getBoundingClientRect = () => new DOMRect(0, index * 40, 60, 40);
    }

    reportVisibility(container, (position) => (position === 3 ? 1 : 0));

    expect(screen.getByRole("link", { current: true })).toHaveAccessibleName("3 枚目");
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("現在地の link が一覧の右へはみ出していれば一覧だけを送る", () => {
    const { container } = render(<ThumbnailFixture />);
    layOutStrip(container, 100, 60);

    reportVisibility(container, (position) => (position === 3 ? 1 : 0));

    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left: 80 });
    expect(scrollBy.mock.contexts[0]).toBe(screen.getByRole("list", { name: "画像の一覧" }));
  });

  it("現在地の link が一覧の左へはみ出していれば戻す", () => {
    const { container } = render(<ThumbnailFixture />);
    layOutStrip(container, 100, 60);
    const strip = screen.getByRole("list", { name: "画像の一覧" });

    strip.getBoundingClientRect = () => new DOMRect(120, 0, 100, 40);

    reportVisibility(container, (position) => (position === 1 ? 1 : 0));

    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left: -120 });
    expect(scrollBy.mock.contexts[0]).toBe(screen.getByRole("list", { name: "画像の一覧" }));
  });

  it("現在地に対応する link が一覧に無ければ一覧を動かさない", () => {
    const { container } = render(<ThumbnailFixture defaultCurrentId={missingSlideId} />);
    layOutStrip(container, 100, 60);

    expect(scrollBy).not.toHaveBeenCalled();
    expect(container.querySelector("[aria-current]")).toBeNull();
  });

  it("観測できる slide が無ければ観測を始めない", () => {
    render(<ThumbnailFixture visibleSlides={[]} />);

    expect(observed).toHaveLength(0);
  });

  it("Carousel の外に置かれた場合は追従しない", () => {
    render(
      <CarouselThumbnails aria-label="画像の一覧">
        <CarouselLink href="#どこでもない">1 枚目</CarouselLink>
      </CarouselThumbnails>,
    );

    expect(observed).toHaveLength(0);
    expect(screen.getByRole("link", { name: "1 枚目" })).not.toHaveAttribute("aria-current");
  });

  it("現在地の印が付いた状態で a11y 自動検査に違反しない", async () => {
    const { container } = render(<ThumbnailFixture defaultCurrentId={firstSlideId} />);

    const result = await axe(container, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });

    expect(screen.getByRole("link", { current: true })).toHaveAccessibleName("1 枚目");
    expect(result.violations).toEqual([]);
  });
});

const MODIFIER_KEYS = ["Meta", "Control", "Shift", "Alt"];

async function pressWith(key: string, link: HTMLElement) {
  // 修飾キーの押下状態は同じ instance の中でしか続かない。呼び出しごとに作る既定の入口だと、
  // 押しっぱなしにしたつもりの修飾キーが click まで届かない。
  const user = userEvent.setup();

  await user.keyboard(`{${key}>}`);
  await user.click(link);
  await user.keyboard(`{/${key}}`);
}

function EncodedHrefFixture() {
  const targetId = `画像${useId()}`;

  return (
    <Carousel aria-label="サンプル画像">
      <CarouselContent>
        <CarouselItem aria-label="1 / 2">
          <CarouselNext href={`#${encodeURIComponent(targetId)}`} />
        </CarouselItem>
        <CarouselItem aria-label="2 / 2" id={targetId}>
          内容 2
        </CarouselItem>
      </CarouselContent>
    </Carousel>
  );
}

function OutsideTargetFixture() {
  const targetId = useId();

  return (
    <>
      <h2 id={targetId}>詳細</h2>
      <CarouselItem aria-label="1 / 1">
        <CarouselNext href={`#${targetId}`} />
      </CarouselItem>
    </>
  );
}

describe("CarouselPrevious", () => {
  beforeEach(() => {
    scrollBy.mockClear();
    Element.prototype.scrollBy = scrollBy;
  });

  afterEach(() => {
    Element.prototype.scrollBy = originalScrollBy;
  });

  it("末尾まで送ったあとの戻る向きは反対へ動かす", async () => {
    const { container } = render(<StepFixture />);
    layOutSlides(container, (SLIDES.length - 1) * SLIDE_WIDTH);
    const click = watchPreventDefault();

    await userEvent.click(linkIn("3 / 3", "前へ"));

    expect(click.prevented).toBe(true);
    expect(scrollBy).toHaveBeenCalledWith({ left: -SLIDE_WIDTH });
  });

  it.each(MODIFIER_KEYS)("%s を押しながらの押下は browser の既定動作に任せる", async (key) => {
    const { container } = render(<StepFixture />);
    layOutSlides(container);
    const click = watchPreventDefault();

    await pressWith(key, linkIn("3 / 3", "前へ"));

    expect(click.prevented).toBe(false);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("呼び出し元の onClick が止めなければ、呼んだうえで送る", async () => {
    const onClick = vi.fn();
    const { container } = render(<StepFixture onClick={onClick} />);
    layOutSlides(container, (SLIDES.length - 1) * SLIDE_WIDTH);

    await userEvent.click(linkIn("3 / 3", "前へ"));

    expect(onClick).toHaveBeenCalledOnce();
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left: -SLIDE_WIDTH });
    expect(scrollBy.mock.contexts[0]).toBe(
      container.querySelector('[data-slot="carousel-content"]'),
    );
  });

  it("呼び出し元の onClick を先に呼び、そこで止められたら送らない", async () => {
    const onClick = vi.fn<MouseEventHandler<HTMLAnchorElement>>((event) => event.preventDefault());
    const { container } = render(<StepFixture onClick={onClick} />);
    layOutSlides(container);

    await userEvent.click(linkIn("3 / 3", "前へ"));

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("呼び出し元が名前を言い換えられる", () => {
    render(
      <CarouselItem aria-label="2 / 2">
        <CarouselPrevious aria-label="前の画像へ" href="#previous" />
      </CarouselItem>,
    );

    expect(screen.getByRole("link", { name: "前の画像へ" })).toHaveAttribute("href", "#previous");
  });

  it("a11y 自動検査に違反しない", async () => {
    const { container } = render(<StepFixture />);

    expect(
      (
        await axe(container, {
          rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
        })
      ).violations,
    ).toEqual([]);
  });
});

describe("CarouselNext", () => {
  beforeEach(() => {
    scrollBy.mockClear();
    Element.prototype.scrollBy = scrollBy;
  });

  afterEach(() => {
    Element.prototype.scrollBy = originalScrollBy;
  });

  it("次のスライドを指す link として slot つきで描画する", () => {
    render(<StepFixture />);

    expect(linkIn("1 / 3", "次へ")).toHaveAttribute("data-slot", "carousel-next");
  });

  it("送り領域だけを横へ動かし、fragment 遷移は起こさない", async () => {
    const { container } = render(<StepFixture />);
    layOutSlides(container);
    const click = watchPreventDefault();

    await userEvent.click(linkIn("1 / 3", "次へ"));

    expect(click.prevented).toBe(true);
    expect(scrollBy).toHaveBeenCalledWith({ left: SLIDE_WIDTH });
  });

  it("当たり判定を広げる擬似要素のクラスを付ける", () => {
    render(<StepFixture />);

    expect(linkIn("1 / 3", "次へ")).toHaveClass("size-9", "after:absolute", "after:-inset-4.5");
  });

  it.each(MODIFIER_KEYS)("%s を押しながらの押下は browser の既定動作に任せる", async (key) => {
    const { container } = render(<StepFixture />);
    layOutSlides(container);
    const click = watchPreventDefault();

    await pressWith(key, linkIn("1 / 3", "次へ"));

    expect(click.prevented).toBe(false);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("行き先の slide が無ければ既定動作に任せる", async () => {
    render(
      <CarouselItem aria-label="1 / 1">
        <CarouselNext href="#not-rendered" />
      </CarouselItem>,
    );

    const click = watchPreventDefault();

    await userEvent.click(screen.getByRole("link", { name: "次へ" }));

    expect(click.prevented).toBe(false);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("行き先が送り領域の外にある要素なら既定動作に任せる", async () => {
    render(<OutsideTargetFixture />);

    const click = watchPreventDefault();

    await userEvent.click(screen.getByRole("link", { name: "次へ" }));

    expect(click.prevented).toBe(false);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("percent encoding された href でも、指す slide へ送る", async () => {
    const { container } = render(<EncodedHrefFixture />);
    layOutSlides(container);

    await userEvent.click(screen.getByRole("link", { name: "次へ" }));

    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left: SLIDE_WIDTH });
  });

  it("呼び出し元の onClick が止めなければ、呼んだうえで送る", async () => {
    const onClick = vi.fn();
    const { container } = render(<StepFixture onClick={onClick} />);
    layOutSlides(container);

    await userEvent.click(linkIn("1 / 3", "次へ"));

    expect(onClick).toHaveBeenCalledOnce();
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left: SLIDE_WIDTH });
    expect(scrollBy.mock.contexts[0]).toBe(
      container.querySelector('[data-slot="carousel-content"]'),
    );
  });

  it("呼び出し元の onClick を先に呼び、そこで止められたら送らない", async () => {
    const onClick = vi.fn<MouseEventHandler<HTMLAnchorElement>>((event) => event.preventDefault());
    const { container } = render(<StepFixture onClick={onClick} />);
    layOutSlides(container);

    await userEvent.click(linkIn("1 / 3", "次へ"));

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(scrollBy).not.toHaveBeenCalled();
  });
});

describe("CarouselLink", () => {
  beforeEach(() => {
    observed.length = 0;
    scrollBy.mockClear();
    Element.prototype.scrollBy = scrollBy;
    vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
  });

  afterEach(() => {
    Element.prototype.scrollBy = originalScrollBy;
    vi.unstubAllGlobals();
  });

  it("スライドを指す link として slot つきで、slide の数だけ描画する", () => {
    const { container } = render(<ThumbnailFixture />);

    const links = container.querySelectorAll('[data-slot="carousel-link"]');

    expect(links).toHaveLength(SLIDES.length);
    expect(links[0]?.tagName).toBe("A");
  });

  it("押すと送り領域だけを横へ動かし、URL も履歴も動かさない", async () => {
    const { container } = render(<ThumbnailFixture />);
    layOutSlides(container);
    const click = watchPreventDefault();
    const before = { href: window.location.href, entries: window.history.length };

    await userEvent.click(screen.getByRole("link", { name: "2 枚目" }));

    expect(click.prevented).toBe(true);
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left: SLIDE_WIDTH });
    expect(scrollBy.mock.contexts[0]).toBe(
      container.querySelector('[data-slot="carousel-content"]'),
    );
    expect({ href: window.location.href, entries: window.history.length }).toEqual(before);
  });

  it.each(MODIFIER_KEYS)("%s を押しながらの押下は browser の既定動作に任せる", async (key) => {
    const { container } = render(<ThumbnailFixture />);
    layOutSlides(container);
    const click = watchPreventDefault();

    await pressWith(key, screen.getByRole("link", { name: "2 枚目" }));

    expect(click.prevented).toBe(false);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("呼び出し元の onClick が止めなければ、呼んだうえで送る", async () => {
    const onClick = vi.fn();
    const { container } = render(<ThumbnailFixture onClick={onClick} />);
    layOutSlides(container);

    await userEvent.click(screen.getByRole("link", { name: "2 枚目" }));

    expect(onClick).toHaveBeenCalledOnce();
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left: SLIDE_WIDTH });
    expect(scrollBy.mock.contexts[0]).toBe(
      container.querySelector('[data-slot="carousel-content"]'),
    );
  });

  it("呼び出し元の onClick を先に呼び、そこで止められたら送らない", async () => {
    const onClick = vi.fn<MouseEventHandler<HTMLAnchorElement>>((event) => event.preventDefault());
    const { container } = render(<ThumbnailFixture onClick={onClick} />);
    layOutSlides(container);

    await userEvent.click(screen.getByRole("link", { name: "2 枚目" }));

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(scrollBy).not.toHaveBeenCalled();
  });
});
