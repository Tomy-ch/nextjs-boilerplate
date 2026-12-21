// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("./ui/conversation/conversation", () => ({
  InquiryConversation: () => <p>やり取り</p>,
}));

import { HISTORY } from "../inquiry.fixture";
import { InquiryThreadView } from "./view";

describe("InquiryThreadView", () => {
  it("やり取りを画面の本体として出す", () => {
    render(<InquiryThreadView history={HISTORY} />);

    expect(screen.getByText("やり取り")).toBeVisible();
  });

  it("画面の名前を、見えない見出しとして置く", () => {
    render(<InquiryThreadView history={HISTORY} />);

    expect(screen.getByRole("heading", { level: 1, name: "お問い合わせ" })).toHaveClass("sr-only");
  });

  it("表示領域からヘッダーと上下余白を引いた高さを指定する", () => {
    const { container } = render(<InquiryThreadView history={HISTORY} />);

    const height = container.firstElementChild?.getAttribute("style") ?? "";

    expect(height).toContain("100dvh");
    expect(height).toContain("57px");
    expect(height).toContain("2rem");
  });

  it("a11y 自動検査に違反しない", async () => {
    const { container } = render(<InquiryThreadView history={HISTORY} />);

    expect((await axe(container)).violations).toEqual([]);
  });
});
