import { expect, test } from "@playwright/test";

for (const locale of ["en", "ar"] as const) {
  test("Accessible " + locale + " sign-in on mobile and desktop", async ({ page }) => {
    const arabic = locale === "ar";
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      for (const portal of ["auth", "admin/login"]) {
        await page.goto("/" + locale + "/" + portal);
        const password = page.getByLabel(arabic ? "كلمة المرور" : "Password", { exact: true });
        await expect(password).toHaveAttribute("autocomplete", "current-password");
        const username = page.locator('input[autocomplete="username"]');
        await expect(username).toBeVisible();
        expect(await username.evaluate((element: HTMLInputElement) => element.labels?.length)).toBe(1);
        await username.focus();
        if (portal === "auth") await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        await expect(password).toBeFocused();
        await expect(page.locator("html")).toHaveAttribute("dir", arabic ? "rtl" : "ltr");
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
    }
  });
}
