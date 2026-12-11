import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("records expenses, filters totals, downloads CSV, and persists edits and deletions", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/en/auth");
  if (process.env.VEYRO_RUN_API_E2E === "1") {
    await page.getByLabel("Email or handle").fill("karim@veyro.demo");
    await page.getByLabel("Password", { exact: true }).fill(process.env.DEV_SEED_PASSWORD ?? "VeyroDev!2026");
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
  } else {
    await page.getByRole("button", { name: /Karim Mansour/ }).click();
  }
  await page.waitForURL("**/en/driver");
  await page.getByRole("navigation", { name: "Mobile bottom navigation" }).getByRole("link", { name: "Expenses" }).click();
  await expect(page.getByRole("heading", { name: "Expenses", exact: true })).toBeVisible();

  const suffix = Date.now();
  const fuel = "Fuel test " + suffix;
  const oil = "Oil test " + suffix;
  async function create(title: string, amount: string, category: string) {
    await page.getByRole("button", { name: "Add expense" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Category").selectOption(category);
    await dialog.getByLabel("Description").fill(title);
    await dialog.getByLabel("Amount (EGP)").fill(amount);
    await dialog.getByRole("button", { name: "Save expense" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  }
  await create(fuel, "١٥٠٫٢٥", "fuel");
  await create(oil, "205.50", "oil");
  await page.reload();
  await expect(page.getByText(oil, { exact: true })).toBeVisible();

  const filters = page.getByRole("region", { name: "Report filters" });
  await filters.getByLabel("Category").selectOption("oil");
  await expect(page.getByText(fuel, { exact: true })).toHaveCount(0);
  const report = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download report" }).click();
  const csv = await readFile((await (await report).path())!, "utf8");
  expect(csv).toContain(oil);
  expect(csv).toContain('"Total","205.50"');
  expect(csv).not.toContain(fuel);

  await page.getByRole("button", { name: "Edit " + oil }).click();
  await page.getByRole("dialog").getByLabel("Amount (EGP)").fill("202.10");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByText(/202.10/).first()).toBeVisible();
  for (const title of [oil, fuel]) {
    await filters.getByLabel("Category").selectOption("");
    await page.getByRole("button", { name: "Delete " + title }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete expense" }).click();
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  }
  await page.reload();
  await expect(page.getByText(oil, { exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto("/ar/driver/expenses");
  await expect(page.getByRole("heading", { name: "المصاريف", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
