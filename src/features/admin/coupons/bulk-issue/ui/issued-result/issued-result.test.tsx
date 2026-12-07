// @vitest-environment jsdom

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ADMIN_CAMPAIGN_LIST_PATH } from "../../../../paths";
import { BulkIssuedResult } from "./issued-result";

const result = {
  issuedAt: "2026-12-07T03:00:00Z",
  expiresAt: "2030-12-31T23:00:00Z",
  recipientCount: 1204,
  issuedCouponCount: 1204,
};
const summary = [{ term: "値引き", detail: "5 ドル引き" }];

describe("BulkIssuedResult", () => {
  it("応答の件数と日時、送った条件を結果として示す", () => {
    render(<BulkIssuedResult result={result} summary={summary} onIssueAnother={vi.fn()} />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("一括発行が完了しました");
    expect(within(alert).getByText("1,204 人")).toBeInTheDocument();
    expect(within(alert).getByText("1,204 枚")).toBeInTheDocument();
    expect(alert).toHaveTextContent("2026/12/07");
    expect(alert).toHaveTextContent("5 ドル引き");
    expect(alert).toHaveTextContent("読み込み直すと消えます");
  });

  it("日本時間の確定期限と端末の時間帯で入力した期限を区別して示す", () => {
    render(
      <BulkIssuedResult
        result={{ ...result, expiresAt: "2030-12-31T12:00:00Z" }}
        summary={[{ term: "入力した有効期限（端末の時間帯）", detail: "2030/12/31 12:00" }]}
        onIssueAnother={vi.fn()}
      />,
    );
    const terms = screen.getAllByRole("term");
    const details = screen.getAllByRole("definition");
    const rows = terms.map((term, index) => [term.textContent, details[index]?.textContent]);
    expect(rows).toContainEqual(["有効期限（日本時間）", expect.stringContaining("21:00")]);
    expect(rows).toContainEqual(["入力した有効期限（端末の時間帯）", "2030/12/31 12:00"]);
  });

  it("0人でも0枚の結果を示す", () => {
    render(
      <BulkIssuedResult
        result={{ ...result, recipientCount: 0, issuedCouponCount: 0 }}
        summary={[]}
        onIssueAnother={vi.fn()}
      />,
    );
    expect(screen.getByText("0 人")).toBeInTheDocument();
    expect(screen.getByText("0 枚")).toBeInTheDocument();
  });

  it("新しい発行を明示してから始められ、一覧へ戻れる", async () => {
    const onIssueAnother = vi.fn();
    render(<BulkIssuedResult result={result} summary={summary} onIssueAnother={onIssueAnother} />);
    await userEvent.click(screen.getByRole("button", { name: "新しく一括発行する" }));
    expect(onIssueAnother).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "キャンペーン一覧へ戻る" })).toHaveAttribute(
      "href",
      ADMIN_CAMPAIGN_LIST_PATH,
    );
  });
});
