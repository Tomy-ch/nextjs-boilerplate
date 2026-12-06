// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ADMIN_CAMPAIGN_LIST_PATH } from "../../paths";
import { BulkIssueBreadcrumbContent } from "./breadcrumb-content";

describe("BulkIssueBreadcrumbContent", () => {
  it("販促から一括発行への階層を示す", () => {
    render(<BulkIssueBreadcrumbContent />);
    expect(screen.getByRole("link", { name: "販促" })).toHaveAttribute(
      "href",
      ADMIN_CAMPAIGN_LIST_PATH,
    );
    expect(screen.getByText("クーポン一括発行")).toBeInTheDocument();
  });
});
