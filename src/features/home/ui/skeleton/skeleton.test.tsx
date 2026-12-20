// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { HomeSkeleton } from "./skeleton";

describe("HomeSkeleton", () => {
  it("節の見出しは枠にせず、そのまま出す", () => {
    render(<HomeSkeleton />);

    expect(screen.getByText("新着商品")).toBeInTheDocument();
    expect(screen.getByText("売れ筋ランキング")).toBeInTheDocument();
  });

  it("静的な分類の導線をこの待機表示には含めない", () => {
    render(<HomeSkeleton />);

    expect(screen.queryByText("カテゴリから探す")).not.toBeInTheDocument();
  });

  it("読み上げの対象から外す", () => {
    const { container } = render(<HomeSkeleton />);

    expect(container.querySelector("[aria-hidden='true']")).toBeInTheDocument();
  });

  it("a11y 自動検査に違反しない", async () => {
    const { container } = render(<HomeSkeleton />);

    expect((await axe(container)).violations).toEqual([]);
  });
});
