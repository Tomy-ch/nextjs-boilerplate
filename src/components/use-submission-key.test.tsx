// @vitest-environment jsdom

import { act, render, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ErrorKind } from "@/errors/error-kind";
import {
  type ActionState,
  failedActionState,
  idleActionState,
  succeededActionState,
} from "@/model/action-state";
import type { ConflictMeaning } from "@/model/idempotency-key";

import { useSubmissionKey } from "./use-submission-key";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = {
  state: ActionState<unknown>;
  conflict?: ConflictMeaning;
};

function renderKey(initial: Props) {
  return renderHook(({ state, ...options }: Props) => useSubmissionKey(state, options), {
    initialProps: initial,
  });
}

function KeyForm({ state, onKey }: Props & { onKey?: (key: string) => void }) {
  const { idempotencyKey, keyRef } = useSubmissionKey(state);
  onKey?.(idempotencyKey);

  return (
    <form>
      <input name="idempotencyKey" ref={keyRef} type="hidden" value={idempotencyKey} />
    </form>
  );
}

function hydrateKeyForm() {
  const container = document.createElement("div");
  const markup = renderToString(<KeyForm state={idleActionState()} />);
  container.append(...new DOMParser().parseFromString(markup, "text/html").body.childNodes);
  document.body.append(container);
  const field = container.querySelector("input");

  if (field === null) {
    throw new Error("鍵の欄がありません。");
  }

  const served = field.value;
  const onKey = vi.fn();
  // アプリが使う React は hydration で欄に書かない。テストの React は書くので、そのあいだだけ止める。
  Object.defineProperty(field, "defaultValue", { configurable: true, set: () => undefined });
  const { rerender } = render(<KeyForm state={idleActionState()} onKey={onKey} />, {
    container,
    hydrate: true,
  });
  Reflect.deleteProperty(field, "defaultValue");

  return { field, onKey, rerender, served };
}

describe("useSubmissionKey", () => {
  // ----- 正常系 -----
  it("mount するたびに別の鍵を作る", () => {
    const { result: first } = renderKey({ state: idleActionState() });
    const { result: second } = renderKey({ state: idleActionState() });

    expect(second.current.idempotencyKey).toMatch(UUID);
    expect(second.current.idempotencyKey).not.toBe(first.current.idempotencyKey);
  });

  it("指定を渡さなければ、mount のときに鍵を作る", () => {
    const { result } = renderHook(() => useSubmissionKey(idleActionState()));

    expect(result.current.idempotencyKey).toMatch(UUID);
    expect(result.current.outcomeOpen).toBe(false);
  });

  it("送信の結果が届かないまま描き直しても、mount のときの鍵を使い続ける", () => {
    const { result, rerender } = renderKey({ state: idleActionState() });
    const first = result.current.idempotencyKey;

    rerender({ state: idleActionState() });

    expect(result.current.idempotencyKey).toBe(first);
  });

  it("ブラウザーで描き始めると、欄に載せた鍵のまま描き直さない", () => {
    const onKey = vi.fn();
    const { container } = render(<KeyForm state={idleActionState()} onKey={onKey} />);

    expect(onKey).toHaveBeenCalledExactlyOnceWith(container.querySelector("input")?.value);
  });

  it("サーバーの描画から始めると、HTML に載った鍵を引き継ぐ", () => {
    const { field, onKey, served } = hydrateKeyForm();

    expect(served).toMatch(UUID);
    expect(field).toHaveValue(served);
    expect(onKey).toHaveBeenLastCalledWith(served);
  });

  it("サーバーの描画から始めて結果が定まらなければ、HTML に載った鍵のまま送り直させる", () => {
    const { field, rerender, served } = hydrateKeyForm();

    rerender(<KeyForm state={failedActionState({ kind: ErrorKind.UNAVAILABLE })} />);

    expect(field).toHaveValue(served);
  });

  it("サーバーの描画から始めても、結果が定まれば鍵を作り直す", () => {
    const { field, rerender, served } = hydrateKeyForm();

    rerender(<KeyForm state={succeededActionState(undefined)} />);

    expect(field.value).toMatch(UUID);
    expect(field).not.toHaveValue(served);
  });

  it("成功したら鍵を作り直す", () => {
    const { result, rerender } = renderKey({ state: idleActionState() });
    const first = result.current.idempotencyKey;

    rerender({ state: succeededActionState(undefined) });

    expect(result.current.idempotencyKey).toMatch(UUID);
    expect(result.current.idempotencyKey).not.toBe(first);
    expect(result.current.outcomeOpen).toBe(false);
  });

  it("結果が定まらない失敗のあとに成功したら、鍵を作り直し、結果が定まっていないとは返さない", () => {
    const { result, rerender } = renderKey({ state: idleActionState() });
    const first = result.current.idempotencyKey;

    rerender({ state: failedActionState({ kind: ErrorKind.UNAVAILABLE }) });
    rerender({ state: succeededActionState(undefined) });

    expect(result.current.idempotencyKey).not.toBe(first);
    expect(result.current.outcomeOpen).toBe(false);
  });

  it("結果が未確定でも送信を明示的にやり直すと鍵を変更できる", () => {
    const { result, rerender } = renderKey({ state: idleActionState() });
    const first = result.current.idempotencyKey;
    rerender({ state: failedActionState({ kind: ErrorKind.UNAVAILABLE }) });
    expect(result.current.outcomeOpen).toBe(true);
    expect(result.current.idempotencyKey).toBe(first);

    act(() => result.current.startNewSubmission());

    expect(result.current.outcomeOpen).toBe(false);
    expect(result.current.idempotencyKey).not.toBe(first);
  });

  it("同じ結果のまま描き直しても、鍵を作り直さない", () => {
    const settled = succeededActionState(undefined);
    const { result, rerender } = renderKey({ state: idleActionState() });

    rerender({ state: settled });
    const renewed = result.current.idempotencyKey;
    rerender({ state: settled });

    expect(result.current.idempotencyKey).toBe(renewed);
  });

  // ----- 異常系 -----
  it("結果の定まった拒否のあとは鍵を作り直す", () => {
    const { result, rerender } = renderKey({ state: idleActionState() });
    const first = result.current.idempotencyKey;

    rerender({ state: failedActionState({ kind: ErrorKind.VALIDATION }) });

    expect(result.current.idempotencyKey).not.toBe(first);
    expect(result.current.outcomeOpen).toBe(false);
  });

  it("分類を持たない失敗は送る前に止めたものとして、同じ鍵のまま結果が定まっていないとは返さない", () => {
    const { result, rerender } = renderKey({ state: idleActionState() });
    const first = result.current.idempotencyKey;

    rerender({ state: failedActionState({ formError: "送れません。" }) });

    expect(result.current.idempotencyKey).toBe(first);
    expect(result.current.outcomeOpen).toBe(false);
  });

  it("結果が定まらない失敗では、同じ鍵のまま結果が定まっていないと返す", () => {
    const { result, rerender } = renderKey({ state: idleActionState() });
    const first = result.current.idempotencyKey;

    rerender({ state: failedActionState({ kind: ErrorKind.UNAVAILABLE }) });

    expect(result.current.idempotencyKey).toBe(first);
    expect(result.current.outcomeOpen).toBe(true);
  });

  it("競合を処理中に充てる送信先では、競合のあとも同じ鍵のまま結果が定まっていないと返す", () => {
    const conflict = "in-progress" satisfies ConflictMeaning;
    const { result, rerender } = renderKey({ state: idleActionState(), conflict });
    const first = result.current.idempotencyKey;

    rerender({ state: failedActionState({ kind: ErrorKind.CONFLICT }), conflict });

    expect(result.current.idempotencyKey).toBe(first);
    expect(result.current.outcomeOpen).toBe(true);
  });

  it("競合の意味を宣言しなければ、競合は結果の定まった拒否として鍵を作り直す", () => {
    const { result, rerender } = renderKey({ state: idleActionState() });
    const first = result.current.idempotencyKey;

    rerender({ state: failedActionState({ kind: ErrorKind.CONFLICT }) });

    expect(result.current.idempotencyKey).not.toBe(first);
    expect(result.current.outcomeOpen).toBe(false);
  });

  it("結果が定まらない失敗のあとに分類を持たない失敗が返っても、同じ鍵のまま結果が定まっていないと返す", () => {
    const { result, rerender } = renderKey({ state: idleActionState() });
    const first = result.current.idempotencyKey;

    rerender({ state: failedActionState({ kind: ErrorKind.UNAVAILABLE }) });
    rerender({ state: failedActionState({ formError: "送れません。" }) });

    expect(result.current.idempotencyKey).toBe(first);
    expect(result.current.outcomeOpen).toBe(true);
    expect(result.current.conflictOpen).toBe(false);
  });

  it("初回の送信に実装が無いと返ったら、結果の定まった拒否として鍵を作り直す", () => {
    const { result, rerender } = renderKey({ state: idleActionState() });
    const first = result.current.idempotencyKey;

    rerender({ state: failedActionState({ kind: ErrorKind.UNIMPLEMENTED }) });

    expect(result.current.idempotencyKey).not.toBe(first);
    expect(result.current.outcomeOpen).toBe(false);
  });

  it("結果が定まらない失敗の送り直しに実装が無いと返っても、同じ鍵のまま結果が定まっていないと返す", () => {
    const { result, rerender } = renderKey({ state: idleActionState() });
    const first = result.current.idempotencyKey;

    rerender({ state: failedActionState({ kind: ErrorKind.UNAVAILABLE }) });
    rerender({ state: failedActionState({ kind: ErrorKind.UNIMPLEMENTED }) });

    expect(result.current.idempotencyKey).toBe(first);
    expect(result.current.outcomeOpen).toBe(true);
    expect(result.current.conflictOpen).toBe(false);
  });

  it("結果が定まらない失敗を持って mount したら、最初から結果が定まっていないと返す", () => {
    const { result } = renderKey({ state: failedActionState({ kind: ErrorKind.UNAVAILABLE }) });

    expect(result.current.outcomeOpen).toBe(true);
    expect(result.current.conflictOpen).toBe(false);
  });

  describe("送り直しへの競合だけを処理中と読む送信先", () => {
    const conflict = "in-progress-on-resend" satisfies ConflictMeaning;
    const conflicted = () => failedActionState({ kind: ErrorKind.CONFLICT });
    const unavailable = () => failedActionState({ kind: ErrorKind.UNAVAILABLE });

    it("初回の送信への競合では、鍵を作り直す", () => {
      const { result, rerender } = renderKey({ state: idleActionState(), conflict });
      const first = result.current.idempotencyKey;

      rerender({ state: conflicted(), conflict });

      expect(result.current.idempotencyKey).not.toBe(first);
      expect(result.current.outcomeOpen).toBe(false);
      expect(result.current.conflictOpen).toBe(false);
    });

    it("結果が定まらない失敗の送り直しが競合なら、続けて競合しても同じ鍵のまま、競合の結果が定まっていないと返す", () => {
      const { result, rerender } = renderKey({ state: idleActionState(), conflict });
      const first = result.current.idempotencyKey;

      rerender({ state: unavailable(), conflict });
      expect(result.current.conflictOpen).toBe(false);

      for (const state of [conflicted(), conflicted()]) {
        rerender({ state, conflict });

        expect(result.current.idempotencyKey).toBe(first);
        expect(result.current.outcomeOpen).toBe(true);
        expect(result.current.conflictOpen).toBe(true);
      }
    });

    it("分類を持たない失敗を挟んでも、送り直しへの競合では同じ鍵のまま送り直させる", () => {
      const { result, rerender } = renderKey({ state: idleActionState(), conflict });
      const first = result.current.idempotencyKey;

      rerender({ state: unavailable(), conflict });
      rerender({ state: failedActionState({ formError: "送れません。" }), conflict });
      rerender({ state: conflicted(), conflict });

      expect(result.current.idempotencyKey).toBe(first);
      expect(result.current.conflictOpen).toBe(true);
    });

    it("初回の分類を持たない失敗のあとの競合では、鍵を作り直す", () => {
      const { result, rerender } = renderKey({ state: idleActionState(), conflict });
      const first = result.current.idempotencyKey;

      rerender({ state: failedActionState({ formError: "送れません。" }), conflict });
      rerender({ state: conflicted(), conflict });

      expect(result.current.idempotencyKey).not.toBe(first);
      expect(result.current.conflictOpen).toBe(false);
    });

    it("送り直しが定まったあとの競合では、新しい鍵の初回の送信として鍵を作り直す", () => {
      const { result, rerender } = renderKey({ state: idleActionState(), conflict });
      const first = result.current.idempotencyKey;

      rerender({ state: unavailable(), conflict });
      rerender({ state: failedActionState({ kind: ErrorKind.VALIDATION }), conflict });
      const renewed = result.current.idempotencyKey;

      expect(renewed).not.toBe(first);
      expect(result.current.outcomeOpen).toBe(false);

      rerender({ state: conflicted(), conflict });

      expect(result.current.idempotencyKey).not.toBe(renewed);
      expect(result.current.outcomeOpen).toBe(false);
      expect(result.current.conflictOpen).toBe(false);
    });

    it("送信を明示的にやり直すと鍵が替わり、描き直しても次の競合でも、前の送信の続きには戻らない", () => {
      const { result, rerender } = renderKey({ state: idleActionState(), conflict });
      const state = conflicted();

      rerender({ state: unavailable(), conflict });
      rerender({ state, conflict });
      const before = result.current.idempotencyKey;
      act(() => result.current.startNewSubmission());
      const renewed = result.current.idempotencyKey;
      rerender({ state, conflict });

      expect(renewed).not.toBe(before);
      expect(result.current.idempotencyKey).toBe(renewed);
      expect(result.current.outcomeOpen).toBe(false);
      expect(result.current.conflictOpen).toBe(false);

      rerender({ state: conflicted(), conflict });

      expect(result.current.idempotencyKey).not.toBe(renewed);
      expect(result.current.conflictOpen).toBe(false);
    });
  });
});
