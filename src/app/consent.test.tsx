// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { CONSENT_BANNER_COPY } from "@/components/shell/consent-banner/consent-banner.definition";
import { CONSENT_COOKIE_NAME } from "@/model/consent";

/**
 * ゲートの先に置く資材。同意が無い間は DOM に現れてはならない。
 *
 * @remarks
 * **`async` を付けない。** React 19 は `async` の付いた `<script src>` を資源として `<head>` へ
 * 巻き上げ、**unmount しても外さない**。付けるとこの木から消えたことを見られなくなる。
 */
const GATED = <script data-testid="gated" src="https://analytics.example.com/tag.js" />;

/**
 * 島を読み込み直す。
 *
 * @remarks
 * module の読み込みで同意ストアを初期化し、ブラウザで mount した後に cookie を読む。
 * 読み込み直して、前のケースで更新したストアの値を次へ持ち越さない。
 */
async function loadIsland() {
  vi.resetModules();

  return (await import("./consent")).Consent;
}

afterEach(() => {
  document.cookie = `${CONSENT_COOKIE_NAME}=; max-age=0; path=/`;
});

describe("Consent", () => {
  it("まだ選ばれていなければ尋ねる", async () => {
    const Consent = await loadIsland();

    render(<Consent />);

    expect(screen.getByRole("dialog", { name: CONSENT_BANNER_COPY.title })).toBeVisible();
  });

  // sample:begin
  it("同梱サンプルではプライバシーポリシーを参照できる", async () => {
    const Consent = await loadIsland();

    render(<Consent />);

    expect(screen.getByRole("link", { name: CONSENT_BANNER_COPY.policy })).toHaveAttribute(
      "href",
      "/privacy",
    );
  });
  // sample:end

  it("同意が無い間は、ゲートの先の資材を DOM へ置かない", async () => {
    const Consent = await loadIsland();

    render(<Consent>{GATED}</Consent>);

    expect(document.querySelector('[data-testid="gated"]')).toBeNull();
  });

  it("同意すると、ゲートの先の script 要素を DOM へ置く", async () => {
    const Consent = await loadIsland();
    render(<Consent>{GATED}</Consent>);

    await userEvent.click(screen.getByRole("button", { name: CONSENT_BANNER_COPY.accept }));

    expect(document.querySelector('[data-testid="gated"]')).not.toBeNull();
  });

  it("拒否すると、尋ねるのをやめて script 要素も置かない", async () => {
    const Consent = await loadIsland();
    render(<Consent>{GATED}</Consent>);

    await userEvent.click(screen.getByRole("button", { name: CONSENT_BANNER_COPY.reject }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.querySelector('[data-testid="gated"]')).toBeNull();
  });

  it("a11y 違反を持たない", async () => {
    const Consent = await loadIsland();

    const { container } = render(<Consent>{GATED}</Consent>);

    expect(
      (await axe(container, { rules: { "color-contrast": { enabled: false } } })).violations,
    ).toEqual([]);
  });

  it("同意状態を知らないサーバ側では、尋ねも読み込みもしない", async () => {
    const Consent = await loadIsland();

    expect(renderToStaticMarkup(<Consent>{GATED}</Consent>)).toBe("");
  });
});
