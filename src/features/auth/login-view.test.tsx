// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";
import { toSafeReturnUrl } from "@/model/return-url";

import { LOGIN_NOTICE } from "./facade/login-notice";
import { LoginView } from "./login-view";

describe("LoginView", () => {
  it("認証を始める操作を出す", () => {
    render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={null} />);

    expect(screen.getByRole("button", { name: "ログインへ進む" })).toBeVisible();
  });

  it("認証の開始を BFF の口へ送る", () => {
    const { container } = render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={null} />);

    expect(container.querySelector("form")).toHaveAttribute("action", "/api/auth/login");
  });

  it("復帰先を送信内容に含める", () => {
    const { container } = render(
      <LoginView returnUrl={toSafeReturnUrl("/account")} notice={null} />,
    );

    expect(container.querySelector('input[name="returnUrl"]')).toHaveValue("/account");
  });

  it("画面の名前を見出しに出す", () => {
    render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={null} />);

    expect(screen.getByText("ログイン")).toBeVisible();
  });

  it("認証後に元の操作へ戻ることを伝える", () => {
    render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={null} />);

    expect(screen.getByText(/元の操作に戻ります/)).toBeVisible();
  });

  it("押した先がこのアプリの外であることを、押す前に伝える", () => {
    render(<LoginView notice={null} returnUrl={toSafeReturnUrl("/")} />);

    expect(screen.getByText(/このアプリの外にある認証基盤/)).toBeVisible();
  });

  it("この画面がアカウントを作らないことを伝える", () => {
    render(<LoginView notice={null} returnUrl={toSafeReturnUrl("/")} />);

    expect(screen.getByText(/アカウントを作りません/)).toBeVisible();
  });

  it("ADR 0006 が例示する認証基盤の名前を出さない", () => {
    const { container } = render(<LoginView notice={null} returnUrl={toSafeReturnUrl("/")} />);

    for (const name of ["Cognito", "Keycloak"]) {
      expect(container.textContent).not.toContain(name);
    }
  });

  it("資格情報の入力欄を持たない", () => {
    const { container } = render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={null} />);

    expect(container.querySelector('input[type="password"]')).toBeNull();
    expect(container.querySelector('input[type="email"]')).toBeNull();
  });

  it("リンクで認証を始めない", () => {
    render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={null} />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("認証の開始を安全なメソッドの範囲に収める", () => {
    const { container } = render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={null} />);

    expect(container.querySelector("form")).toHaveAttribute("method", "get");
  });

  it("始められなかった理由を、支援技術へ伝わる形で出す", () => {
    render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={LOGIN_NOTICE.UNAVAILABLE} />);

    expect(screen.getByRole("alert")).toHaveTextContent("認証を始められませんでした");
  });

  it("もう一度試せることを案内に書く", () => {
    render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={LOGIN_NOTICE.UNAVAILABLE} />);

    expect(screen.getByRole("alert")).toHaveTextContent("もう一度お試しください");
  });

  it("案内を出しても、認証を始める操作は残す", () => {
    render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={LOGIN_NOTICE.UNAVAILABLE} />);

    expect(screen.getByRole("button", { name: "ログインへ進む" })).toBeVisible();
  });

  it("案内を、認証を始める操作より前に置く", () => {
    render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={LOGIN_NOTICE.UNAVAILABLE} />);

    const button = screen.getByRole("button", { name: "ログインへ進む" });

    expect(screen.getByRole("alert").compareDocumentPosition(button)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("理由が無ければ案内を出さない", () => {
    render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={null} />);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("a11y 違反を持たない", async () => {
    const { container } = render(<LoginView returnUrl={toSafeReturnUrl("/")} notice={null} />);

    expect(
      (await axe(container, { rules: { "color-contrast": { enabled: false } } })).violations,
    ).toEqual([]);
  });

  it("案内を出した状態でも a11y 違反を持たない", async () => {
    const { container } = render(
      <LoginView returnUrl={toSafeReturnUrl("/")} notice={LOGIN_NOTICE.UNAVAILABLE} />,
    );

    expect(screen.getByRole("alert")).toBeVisible();
    expect(
      (await axe(container, { rules: { "color-contrast": { enabled: false } } })).violations,
    ).toEqual([]);
  });
  it("所有ログインを始めるフォームには入力と検証済みの復帰先を置く", async () => {
    const { container } = render(
      <LoginView
        notice={null}
        returnUrl={toSafeReturnUrl("/account/settings")}
        owned={{ stage: "idle", formKey: "fixture-key" }}
      />,
    );

    const button = screen.getByRole("button", { name: "ログインする" });
    const form = button.closest("form");
    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/api/auth/login");
    expect(form?.querySelector('[name="intent"]')).toHaveValue("start");
    expect(form?.querySelector('[name="returnUrl"]')).toHaveValue("/account/settings");
    expect(screen.getByLabelText("ログイン ID")).toBeVisible();
    expect(screen.getByLabelText("パスワード")).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "連携先でログインする" })).toBeVisible();
    expect(
      (await axe(container, { rules: { "color-contrast": { enabled: false } } })).violations,
    ).toEqual([]);
  });

  it("復帰先のない所有ログインでは送信に復帰先を含めない", () => {
    render(<LoginView notice={null} owned={{ stage: "idle", formKey: "fixture-key" }} />);

    expect(
      screen
        .getByRole("button", { name: "ログインする" })
        .closest("form")
        ?.querySelector('[name="returnUrl"]'),
    ).toBeNull();
  });

  it("追加入力では認証コードを確認するか、最初からやり直せる", async () => {
    const { container } = render(
      <LoginView notice={null} owned={{ stage: "totp", formKey: "current" }} />,
    );

    const verification = screen.getByRole("button", { name: "確認する" }).closest("form");
    expect(verification).toHaveAttribute("action", "/api/auth/login");
    expect(verification?.querySelector('[name="intent"]')).toHaveValue("continue");
    expect(screen.getByRole("textbox", { name: "認証コード" })).toHaveAttribute(
      "autocomplete",
      "one-time-code",
    );
    expect(
      screen
        .getByRole("button", { name: "最初からやり直す" })
        .closest("form")
        ?.querySelector('[name="intent"]'),
    ).toHaveValue("reset");
    expect(screen.queryByLabelText("パスワード")).not.toBeInTheDocument();
    expect(
      (await axe(container, { rules: { "color-contrast": { enabled: false } } })).violations,
    ).toEqual([]);
  });

  it("準備に進むときは同じサイトに準備の操作を送る", () => {
    render(<LoginView notice={null} needsPreparation />);
    const form = screen.getByRole("button", { name: "ログインを始める" }).closest("form");
    expect(form).toHaveAttribute("action", "/api/auth/login");
    expect(form?.querySelector('[name="prepare"]')).toHaveValue("1");
  });

  it("認証の処理中には開始の入力を出し直さず、やり直せる", () => {
    render(<LoginView notice={null} owned={{ stage: "running", formKey: "current" }} />);
    expect(screen.getByRole("button", { name: "最初からやり直す" })).toBeVisible();
    expect(screen.queryByLabelText("パスワード")).not.toBeInTheDocument();
  });

  it.each([
    { stage: "pending", href: "/onboarding", returnUrl: toSafeReturnUrl("/account/settings") },
    { stage: "active", href: "/account/settings", returnUrl: toSafeReturnUrl("/account/settings") },
    { stage: "active", href: "/mypage", returnUrl: undefined },
  ] as const)(
    "$stage で続ける操作を $href に送り、ログアウトには現行のフォーム鍵を使う",
    ({ stage, href, returnUrl }) => {
      render(
        <LoginView notice={null} owned={{ stage, formKey: "current" }} returnUrl={returnUrl} />,
      );
      expect(screen.getByRole("button", { name: "続ける" }).closest("form")).toHaveAttribute(
        "action",
        href,
      );
      const logout = screen.getByRole("button", { name: "ログアウトする" }).closest("form");
      expect(logout).toHaveAttribute("action", "/api/auth/logout");
      expect(logout?.querySelector('[name="formKey"]')).toHaveValue("current");
    },
  );
});
