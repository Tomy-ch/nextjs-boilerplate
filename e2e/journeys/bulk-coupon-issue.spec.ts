import { expect, test } from "../lib/test";

test("管理の導線から一括発行し、確認した結果の人数と枚数を読む", async ({ page, signIn }) => {
  await signIn("admin");
  await page.goto("/admin/campaigns");
  await page.getByRole("link", { name: "クーポン一括発行" }).click();
  await expect(page).toHaveURL(/\/admin\/coupons\/bulk-issue$/);

  await page
    .getByRole("group", { name: "値引きの種類" })
    .getByText("定額", { exact: true })
    .click();
  await page.getByRole("textbox", { name: "値引き額（ドル）" }).fill("5.00");
  await page
    .getByRole("group", { name: "対象の範囲" })
    .getByText("全商品", { exact: true })
    .click();
  await page.getByLabel("有効期限", { exact: true }).fill("2030-12-31T23:00");
  await page.getByRole("button", { name: "内容を確認する" }).click();

  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("退会していない全員へ 1 枚ずつ発行します");
  await expect(dialog).toContainText("発行は取り消せません");
  await expect(dialog).toContainText("全員へもう 1 枚ずつ発行されます");
  await dialog.getByRole("button", { name: "全員へ発行する" }).click();

  await expect(page.getByText("一括発行が完了しました")).toBeVisible();
  await expect(page.getByText(/人$/)).toBeVisible();
  await expect(page.getByText(/枚$/)).toBeVisible();
  await expect(page.getByText("発行日時")).toBeVisible();
});
