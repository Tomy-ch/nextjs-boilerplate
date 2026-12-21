// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { PrintButton } from "./print-button";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PrintButton", () => {
  it("押すと window.print を呼ぶ", async () => {
    const print = vi.fn();

    vi.stubGlobal("print", print);
    render(<PrintButton />);

    await userEvent.click(screen.getByRole("button", { name: "印刷する" }));

    expect(print).toHaveBeenCalledOnce();
  });

  it("押すまでは window.print を呼ばない", () => {
    const print = vi.fn();

    vi.stubGlobal("print", print);
    render(<PrintButton />);

    expect(print).not.toHaveBeenCalled();
  });

  it("印刷時に自身を隠すクラスを持つ", () => {
    render(<PrintButton />);

    expect(screen.getByRole("button", { name: "印刷する" })).toHaveClass("print-hidden");
  });

  it("a11y 違反が無い", async () => {
    const { container } = render(<PrintButton />);

    expect((await axe(container)).violations).toEqual([]);
  });
});
