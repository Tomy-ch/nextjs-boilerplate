// @vitest-environment jsdom

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import {
  MypageSkeleton,
  PLACEHOLDER_ACTIONS,
  PLACEHOLDER_CARDS,
  PLACEHOLDER_ROWS,
  PLACEHOLDER_SUMMARY_ROWS,
} from "./skeleton";

describe("MypageSkeleton", () => {
  it("指定した枚数のカードの枠を同時に出す", () => {
    const { container } = render(<MypageSkeleton />);

    expect(container.querySelectorAll("[data-slot=card]")).toHaveLength(PLACEHOLDER_CARDS);
  });

  it("カードごとに見出しと操作、項目ぶんの枠を並べる", () => {
    const { container } = render(<MypageSkeleton />);

    // 見出しと操作が各カードに 1 つずつ、プロフィールは項目ごとにラベルと値、サマリは行ごとに 1 つ。
    expect(container.querySelectorAll("[data-slot=skeleton]")).toHaveLength(
      PLACEHOLDER_CARDS * 2 + PLACEHOLDER_ROWS * 2 + PLACEHOLDER_SUMMARY_ROWS + PLACEHOLDER_ACTIONS,
    );
  });

  it("項目一覧と区切りを一つずつ出す", () => {
    const { container } = render(<MypageSkeleton />);

    expect(container.querySelectorAll("[data-slot=key-value-list]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-slot=separator]")).toHaveLength(1);
  });

  it("待機表示そのものを読み上げから外す", () => {
    const { container } = render(<MypageSkeleton />);

    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("待機表示の枠に本文を表示しない", () => {
    const { container } = render(<MypageSkeleton />);

    expect(container.textContent).toBe("");
  });

  it("a11y 自動検査に違反しない", async () => {
    const { container } = render(<MypageSkeleton />);

    expect((await axe(container)).violations).toEqual([]);
  });
});
