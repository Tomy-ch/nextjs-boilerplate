// @vitest-environment jsdom

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useCallback, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from "./dialog";

function DialogFixture({
  defaultOpen = false,
  showCloseButton = true,
}: {
  defaultOpen?: boolean;
  showCloseButton?: boolean;
}) {
  return (
    <Dialog defaultOpen={defaultOpen}>
      <DialogTrigger>詳細を見る</DialogTrigger>
      <DialogContent showCloseButton={showCloseButton}>
        <DialogHeader>
          <DialogTitle>表示条件</DialogTitle>
          <DialogDescription>条件を満たす項目だけを一覧に表示します。</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose>戻る</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TriggerlessDialogFixture() {
  const [open, setOpen] = useState(false);
  const [invokerShown, setInvokerShown] = useState(true);
  const openSurface = useCallback(() => setOpen(true), []);
  const hideInvoker = useCallback(() => setInvokerShown(false), []);

  return (
    <>
      <section aria-label="一覧" tabIndex={-1}>
        {invokerShown ? (
          <button onClick={openSurface} type="button">
            詳細を見る
          </button>
        ) : null}
      </section>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>表示条件</DialogTitle>
            <DialogDescription>条件を満たす項目だけを一覧に表示します。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose>戻る</DialogClose>
            <DialogClose onClick={hideInvoker}>適用</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Dialog", () => {
  it("開くまで内容を表示しない", () => {
    render(<DialogFixture />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("trigger の操作で modal を開き、title と説明を関連付ける", async () => {
    render(<DialogFixture />);

    await userEvent.click(screen.getByRole("button", { name: "詳細を見る" }));

    const content = screen.getByRole("dialog", { name: "表示条件" });

    expect(content).toHaveAttribute("data-slot", "dialog-content");
    expect(content).toHaveAccessibleDescription("条件を満たす項目だけを一覧に表示します。");
  });

  it("不可逆操作用ではないため alertdialog ではなく dialog の意味論を持つ", () => {
    render(<DialogFixture defaultOpen />);

    expect(screen.getByRole("dialog", { name: "表示条件" })).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("ページ内容へ重ねても背後が透けない不透明な面として描画する", () => {
    render(<DialogFixture defaultOpen />);

    expect(screen.getByRole("dialog", { name: "表示条件" })).toHaveClass(
      "bg-background",
      "text-foreground",
      "border-border",
    );
  });

  it("右上の閉じる操作は読み上げ可能な名前を持ち、押すと閉じる", async () => {
    render(<DialogFixture defaultOpen />);

    await userEvent.click(screen.getByRole("button", { name: "閉じる" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("showCloseButton を false にすると右上の閉じる操作を描画しない", () => {
    render(<DialogFixture defaultOpen showCloseButton={false} />);

    expect(screen.queryByRole("button", { name: "閉じる" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "表示条件" })).toBeInTheDocument();
  });

  it("DialogClose で内容側からも閉じられる", async () => {
    render(<DialogFixture defaultOpen />);

    await userEvent.click(screen.getByRole("button", { name: "戻る" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("開いている間は履歴を 1 件だけ持ち、戻る操作で閉じる", () => {
    const pushState = vi.spyOn(window.history, "pushState");

    render(<DialogFixture defaultOpen />);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(pushState).toHaveBeenCalledOnce();

    act(() => {
      window.history.replaceState(null, "");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Escape で閉じる", async () => {
    render(<DialogFixture defaultOpen />);

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("DialogPortal と DialogOverlay を直接指定して描画先と背面を差し替えられる", () => {
    render(
      <Dialog defaultOpen>
        <DialogTrigger>開く</DialogTrigger>
        <DialogPortal>
          <DialogOverlay data-testid="overlay" />
          <DialogContent showCloseButton={false}>
            <DialogTitle>差し替え</DialogTitle>
            <DialogDescription>背面と描画先を明示した場合の構成です。</DialogDescription>
          </DialogContent>
        </DialogPortal>
      </Dialog>,
    );

    expect(screen.getByTestId("overlay")).toHaveAttribute("data-slot", "dialog-overlay");
    expect(screen.getByRole("dialog", { name: "差し替え" })).toBeInTheDocument();
  });

  it("開いた状態で a11y 自動検査に違反しない", async () => {
    const { baseElement } = render(<DialogFixture defaultOpen />);

    const result = await axe(baseElement, { rules: { "color-contrast": { enabled: false } } });

    expect(result.violations).toEqual([]);
  });
});

describe("DialogTrigger", () => {
  it("開く操作として slot を持つ要素を描画する", () => {
    render(<DialogFixture />);

    expect(screen.getByRole("button", { name: "詳細を見る" })).toHaveAttribute(
      "data-slot",
      "dialog-trigger",
    );
  });

  it("押すと内容を開く", async () => {
    render(<DialogFixture />);

    await userEvent.click(screen.getByRole("button", { name: "詳細を見る" }));

    expect(screen.getByRole("dialog")).toBeVisible();
  });
});

describe("DialogPortal", () => {
  it("内容を呼び出し位置の外へ描画する", () => {
    const { container } = render(<DialogFixture defaultOpen />);

    expect(screen.getByRole("dialog")).toBeVisible();
    expect(container.querySelector('[data-slot="dialog-content"]')).toBeNull();
  });
});

describe("DialogOverlay", () => {
  it("開いている間だけ背面の覆いを描画する", () => {
    render(<DialogFixture defaultOpen />);

    expect(document.querySelector('[data-slot="dialog-overlay"]')).not.toBeNull();
  });

  it("閉じている間は背面の覆いを描画しない", () => {
    render(<DialogFixture />);

    expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeNull();
  });
});

describe("DialogContent", () => {
  it("開いた内容として slot を持つ要素を描画する", () => {
    render(<DialogFixture defaultOpen />);

    expect(screen.getByRole("dialog")).toHaveAttribute("data-slot", "dialog-content");
  });

  it("閉じている間は内容を描画しない", () => {
    render(<DialogFixture />);

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("trigger から開いたときは、閉じると trigger へ focus を戻す", async () => {
    render(<DialogFixture />);

    await userEvent.click(screen.getByRole("button", { name: "詳細を見る" }));
    await userEvent.click(screen.getByRole("button", { name: "戻る" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "詳細を見る" })).toHaveFocus());
  });

  it("trigger を持たないときは、閉じると開いたときに focus があった要素へ戻す", async () => {
    render(<TriggerlessDialogFixture />);

    await userEvent.click(screen.getByRole("button", { name: "詳細を見る" }));
    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.getByRole("button", { name: "詳細を見る" })).toHaveFocus());
  });

  it("開いたときに focus があった要素が閉じる間に消えたら、focus できる最も近い祖先へ戻す", async () => {
    render(<TriggerlessDialogFixture />);

    await userEvent.click(screen.getByRole("button", { name: "詳細を見る" }));
    await userEvent.click(screen.getByRole("button", { name: "適用" }));

    await waitFor(() => expect(screen.getByRole("region", { name: "一覧" })).toHaveFocus());
  });

  it("呼び出し側の onCloseAutoFocus が既定を止めたら、閉じても trigger へ focus を戻さない", async () => {
    const onCloseAutoFocus = vi.fn((event: Event) => event.preventDefault());

    render(
      <Dialog>
        <DialogTrigger>詳細を見る</DialogTrigger>
        <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
          <DialogTitle>表示条件</DialogTitle>
          <DialogDescription>条件を満たす項目だけを一覧に表示します。</DialogDescription>
          <DialogClose>戻る</DialogClose>
        </DialogContent>
      </Dialog>,
    );

    await userEvent.click(screen.getByRole("button", { name: "詳細を見る" }));
    await userEvent.click(screen.getByRole("button", { name: "戻る" }));

    await waitFor(() => expect(onCloseAutoFocus).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "詳細を見る" })).not.toHaveFocus();
  });
});

describe("DialogHeader", () => {
  it("見出し枠として slot を持つ要素を描画する", () => {
    render(<DialogFixture defaultOpen />);

    expect(document.querySelector('[data-slot="dialog-header"]')).not.toBeNull();
  });
});

describe("DialogFooter", () => {
  it("操作枠として slot を持つ要素を描画する", () => {
    render(<DialogFixture defaultOpen />);

    expect(document.querySelector('[data-slot="dialog-footer"]')).not.toBeNull();
  });
});

describe("DialogTitle", () => {
  it("題名として slot を持つ要素を描画する", () => {
    render(<DialogFixture defaultOpen />);

    expect(screen.getByText("表示条件")).toHaveAttribute("data-slot", "dialog-title");
  });
});

describe("DialogDescription", () => {
  it("補足として slot を持つ要素を描画する", () => {
    render(<DialogFixture defaultOpen />);

    expect(screen.getByText("条件を満たす項目だけを一覧に表示します。")).toHaveAttribute(
      "data-slot",
      "dialog-description",
    );
  });
});

describe("DialogClose", () => {
  it("閉じる操作として slot を持つ要素を描画する", () => {
    render(<DialogFixture defaultOpen />);

    expect(screen.getByRole("button", { name: "戻る" })).toHaveAttribute(
      "data-slot",
      "dialog-close",
    );
  });

  it("押すと内容を閉じる", async () => {
    render(<DialogFixture defaultOpen />);

    await userEvent.click(screen.getByRole("button", { name: "戻る" }));

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
