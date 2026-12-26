// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { describe, expect, it, vi } from "vitest";

import { useSingleSubmission } from "./use-single-submission";

function renderSubmission() {
  const send = vi.fn<(formData: FormData) => void>();
  const view = renderHook(({ pending }) => useSingleSubmission(send, pending), {
    initialProps: { pending: false },
  });

  return { ...view, send };
}

describe("useSingleSubmission", () => {
  it("送信中でなければ、受け取った FormData をそのまま送る", () => {
    const { result, send } = renderSubmission();
    const formData = new FormData();

    act(() => result.current(formData));

    expect(send).toHaveBeenCalledExactlyOnceWith(formData);
  });

  it("送信中になったことが描かれる前に続けて送っても、1 回目だけを送る", () => {
    const { result, send } = renderSubmission();
    const first = new FormData();

    act(() => {
      result.current(first);
      result.current(new FormData());
    });

    expect(send.mock.calls).toEqual([[first]]);
    expect(send.mock.calls[0]?.[0]).toBe(first);
  });

  it("送信中は次の送信を捨て、応答が返った後の送信は送る", () => {
    const { rerender, result, send } = renderSubmission();

    act(() => result.current(new FormData()));
    rerender({ pending: true });
    act(() => result.current(new FormData()));

    expect(send).toHaveBeenCalledOnce();

    rerender({ pending: false });
    const resent = new FormData();
    act(() => result.current(resent));

    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]?.[0]).toBe(resent);
  });

  it("応答が画面に出たその時点の送信も送る", () => {
    const send = vi.fn<(formData: FormData) => void>();
    const { rerender } = renderHook(
      ({ pending }) => {
        const submit = useSingleSubmission(send, pending);

        useLayoutEffect(() => {
          submit(new FormData());
        });
      },
      { initialProps: { pending: false } },
    );

    rerender({ pending: true });

    expect(send).toHaveBeenCalledOnce();

    rerender({ pending: false });

    expect(send).toHaveBeenCalledTimes(2);
  });
});
