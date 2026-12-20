// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { CartSkeleton } from "./skeleton";

describe("CartSkeleton", () => {
  it("明細の枠を 3 件出す", () => {
    render(<CartSkeleton />);

    expect(screen.getAllByRole("listitem", { hidden: true })).toHaveLength(3);
  });

  it("表示領域 1 画面分の最小高さを指定する", () => {
    const { container } = render(<CartSkeleton />);

    expect(container.firstChild).toHaveClass("min-h-svh");
  });

  it("読み上げの対象にしない", () => {
    const { container } = render(<CartSkeleton />);

    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("a11y 自動検査に違反しない", async () => {
    const { container } = render(<CartSkeleton />);

    expect(
      (await axe(container, { rules: { "color-contrast": { enabled: false } } })).violations,
    ).toEqual([]);
  });
});
