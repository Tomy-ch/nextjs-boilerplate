// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useOverlayHistory } from "./use-overlay-history";

const back = vi.fn();

beforeEach(() => {
  window.history.replaceState(null, "", "/base");
  vi.spyOn(window.history, "back").mockImplementation(back);
});

afterEach(() => {
  cleanup();
  back.mockReset();
  vi.restoreAllMocks();
});

/** 戻る操作を模す。jsdom の `history.back()` は popstate を後から出すため、印を外してその場で出す。 */
function goBack() {
  window.history.replaceState(null, "", "/base");
  window.dispatchEvent(new PopStateEvent("popstate"));
}

describe("useOverlayHistory", () => {
  // ----- 正常系 -----
  it("開いた時点で、自分のものと判る 1 件を積む", () => {
    renderHook(() => useOverlayHistory({ open: true }));

    expect(window.history.state).toMatchObject({ overlayHistory: expect.any(String) });
  });

  it("初めから開いている場合も、自分のものと判る 1 件を積む", () => {
    renderHook(() => useOverlayHistory({ defaultOpen: true }));

    expect(window.history.state).toMatchObject({ overlayHistory: expect.any(String) });
  });

  it("すでにある履歴の状態を引き継いだまま、自分の印を足す", () => {
    window.history.replaceState({ screen: "一覧" }, "", "/base");

    renderHook(() => useOverlayHistory({ open: true }));

    expect(window.history.state).toEqual({ overlayHistory: expect.any(String), screen: "一覧" });
  });

  it("開いていない間は積まない", () => {
    renderHook(() => useOverlayHistory({ open: false }));

    expect(window.history.state).toBeNull();
  });

  it("open が false なら、defaultOpen が true でも閉じたままで、積まない", () => {
    const pushState = vi.spyOn(window.history, "pushState");

    const { result } = renderHook(() => useOverlayHistory({ defaultOpen: true, open: false }));

    expect(result.current.open).toBe(false);
    expect(pushState).not.toHaveBeenCalled();
  });

  it("戻る操作で閉じる", () => {
    const onOpenChange = vi.fn();

    renderHook(() => useOverlayHistory({ onOpenChange, open: true }));
    act(goBack);

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("戻る操作で閉じたときは、履歴を戻し直さない", () => {
    const { rerender } = renderHook((props: { open: boolean }) => useOverlayHistory(props), {
      initialProps: { open: true },
    });

    act(goBack);
    rerender({ open: false });

    expect(back).not.toHaveBeenCalled();
  });

  it("閉じる操作で閉じたときは、積んだぶんを戻す", () => {
    const { rerender } = renderHook((props: { open: boolean }) => useOverlayHistory(props), {
      initialProps: { open: true },
    });

    rerender({ open: false });

    expect(back).toHaveBeenCalledOnce();
  });

  it("開いたまま onOpenChange が変わっても積み直さず、戻る操作は最新のものへ伝える", () => {
    const pushState = vi.spyOn(window.history, "pushState");
    const first = vi.fn();
    const middle = vi.fn();
    const latest = vi.fn();
    const { rerender } = renderHook(
      (props: { onOpenChange: (open: boolean) => void }) =>
        useOverlayHistory({ ...props, open: true }),
      { initialProps: { onOpenChange: first } },
    );

    rerender({ onOpenChange: middle });
    rerender({ onOpenChange: latest });

    expect(pushState).toHaveBeenCalledOnce();
    expect(back).not.toHaveBeenCalled();

    act(goBack);

    expect(latest).toHaveBeenCalledExactlyOnceWith(false);
    expect(first).not.toHaveBeenCalled();
    expect(middle).not.toHaveBeenCalled();
  });

  it("制御しない場合は、自分で開閉を持つ", () => {
    const { result } = renderHook(() => useOverlayHistory({ defaultOpen: false }));

    expect(result.current.open).toBe(false);

    act(() => result.current.setOpen(true));

    expect(result.current.open).toBe(true);
    expect(window.history.state).toMatchObject({ overlayHistory: expect.any(String) });
  });

  it("制御される場合、切り替えの求めは持ち主へ渡すだけにする", () => {
    const onOpenChange = vi.fn();
    const { result } = renderHook(() => useOverlayHistory({ onOpenChange, open: false }));

    act(() => result.current.setOpen(true));

    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(result.current.open).toBe(false);
  });

  it("重ねて開いた状態で外側の 1 件へ戻ると、内側だけが閉じる", () => {
    const onOpenChange = vi.fn();
    const onOuterOpenChange = vi.fn();

    renderHook(() => useOverlayHistory({ onOpenChange: onOuterOpenChange, open: true }));

    const outerState = window.history.state;

    renderHook(() => useOverlayHistory({ onOpenChange, open: true }));

    act(() => {
      window.history.replaceState(outerState, "", "/base");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onOuterOpenChange).not.toHaveBeenCalled();
  });

  // ----- 異常系 -----

  it("閉じたあとの戻る操作は、閉じた overlay へ伝えない", () => {
    const onOpenChange = vi.fn();
    const { rerender } = renderHook(
      (props: { open: boolean }) => useOverlayHistory({ ...props, onOpenChange }),
      { initialProps: { open: true } },
    );

    rerender({ open: false });
    act(goBack);

    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("ほかの overlay の印が最前面にあるときは、積んだぶんを戻さない", () => {
    const { rerender } = renderHook((props: { open: boolean }) => useOverlayHistory(props), {
      initialProps: { open: true },
    });

    renderHook(() => useOverlayHistory({ open: true }));
    rerender({ open: false });

    expect(back).not.toHaveBeenCalled();
  });

  it("自分の 1 件に留まったままの popstate では閉じない", () => {
    const onOpenChange = vi.fn();

    renderHook(() => useOverlayHistory({ onOpenChange, open: true }));
    act(() => window.dispatchEvent(new PopStateEvent("popstate")));

    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("画面を移したあとは、積んだぶんを戻さない", () => {
    const { rerender } = renderHook((props: { open: boolean }) => useOverlayHistory(props), {
      initialProps: { open: true },
    });

    window.history.pushState(null, "", "/moved");
    rerender({ open: false });

    expect(back).not.toHaveBeenCalled();
  });

  it("履歴の状態を引き継いで画面を移したあとも、積んだぶんを戻さない", () => {
    const { rerender } = renderHook((props: { open: boolean }) => useOverlayHistory(props), {
      initialProps: { open: true },
    });

    window.history.pushState(window.history.state, "", "/moved");
    rerender({ open: false });

    expect(back).not.toHaveBeenCalled();
  });

  it("自分の印が最前面に無いときは、積んだぶんを戻さない", () => {
    const { rerender } = renderHook((props: { open: boolean }) => useOverlayHistory(props), {
      initialProps: { open: true },
    });

    window.history.replaceState(null, "", "/base");
    rerender({ open: false });

    expect(back).not.toHaveBeenCalled();
  });
});
