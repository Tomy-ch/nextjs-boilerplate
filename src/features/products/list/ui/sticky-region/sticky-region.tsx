"use client";

import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useScrollDirection } from "@/capabilities/use-scroll-direction";
import { cn } from "@/components/cn";
import {
  APP_SHELL_HEADER_HEIGHT,
  APP_SHELL_STICKY_GAP,
} from "@/components/shell/app-shell/app-shell.definition";

/** 貼り付いている帯と、その下に続く領域が止まる位置。 */
type StickyRegion = {
  /** 検索の帯を出しているか。 */
  readonly shown: boolean;
  /** 検索の帯の高さ。出していないあいだも最後に測った値を持つ。 */
  readonly barHeight: number;
  /** 検索の帯が自分の高さを知らせる。 */
  readonly reportBarHeight: (height: number) => void;
};

const StickyRegionContext = createContext<StickyRegion | null>(null);

/**
 * 貼り付く領域の状態を読む。
 *
 * @returns 検索の帯の表示状態・高さと、高さを報告する関数。
 * @throws {@link ProductStickyRegion} の外で呼ばれたとき。
 */
function useRegion(): StickyRegion {
  const region = use(StickyRegionContext);

  if (region === null) {
    throw new Error("ProductStickyRegion の外で貼り付きの状態を読もうとしました");
  }

  return region;
}

/**
 * 貼り付く領域をひとまとめにする。
 *
 * @remarks
 * 検索の帯と脇の絞り込みが上端を取り合うため、帯の高さを書き写さず測った値を配ります。止まる位置の
 * 約束は [画面要件](../../../../../../docs/spec/route/shop/products/page.screen.md#where-things-stay-while-reading-on) が持ちます。
 */
export function ProductStickyRegion({ children }: { children: ReactNode }) {
  "use memo";

  const shown = useScrollDirection() === "up";
  const [barHeight, setBarHeight] = useState(0);
  const reportBarHeight = useCallback((height: number) => setBarHeight(height), []);
  const region = useMemo(
    () => ({ shown, barHeight, reportBarHeight }),
    [shown, barHeight, reportBarHeight],
  );

  return <StickyRegionContext value={region}>{children}</StickyRegionContext>;
}

/**
 * 検索と並び替えの帯。
 *
 * @remarks
 * 退く条件と背景の扱いは [画面要件](../../../../../../docs/spec/route/shop/products/page.screen.md#where-things-stay-while-reading-on) が持ちます。
 *
 * 退き方は「貼り付くのをやめる」ことで表します。位置をずらして隠してはいけません。まだ本来の位置に
 * 居るときにも見出しへ重なって上がってしまいます。
 */
export function ProductStickyBar({ children }: { children: ReactNode }) {
  "use memo";

  const { shown, reportBarHeight } = useRegion();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = ref.current;

    /* istanbul ignore next -- 器と同時に描かれるため外れていることは無い。TS の絞り込みのためだけの分岐。 */
    if (target === null) {
      return;
    }

    const observer = new ResizeObserver(() => reportBarHeight(target.offsetHeight));

    observer.observe(target);

    return () => observer.disconnect();
  }, [reportBarHeight]);

  return (
    <div
      className={cn("z-30 bg-background", shown ? "sticky" : "static")}
      ref={ref}
      style={shown ? { top: APP_SHELL_HEADER_HEIGHT } : undefined}
    >
      {children}
    </div>
  );
}

/**
 * 脇に常設する絞り込みの居場所。
 *
 * @remarks
 * 止まる位置と、画面に収まらない高さを自分の中で送る理由は
 * [画面要件](../../../../../../docs/spec/route/shop/products/page.screen.md#where-things-stay-while-reading-on) が持ちます。
 */
export function ProductStickyAside({ children }: { children: ReactNode }) {
  "use memo";

  const { shown, barHeight } = useRegion();
  const top = APP_SHELL_HEADER_HEIGHT + (shown ? barHeight : 0) + APP_SHELL_STICKY_GAP;

  return (
    <aside aria-label="絞り込み条件" className="hidden w-64 shrink-0 lg:block">
      <div
        className="sticky overflow-y-auto"
        style={{ maxHeight: `calc(100dvh - ${top + APP_SHELL_STICKY_GAP}px)`, top }}
      >
        {children}
      </div>
    </aside>
  );
}
