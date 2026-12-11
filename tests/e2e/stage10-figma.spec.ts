import { expect, test, type Page } from "@playwright/test";

function attachMonitor(page: Page) {
  const errors: string[] = [];
  const failedHttp: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    errors.push(err.message);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) failedHttp.push(`${res.status()} ${res.url()}`);
  });
  return { errors, failedHttp };
}

test.describe("Stage 10 Cross-Device Responsive & Auth Navigation Verification", () => {
  test("Mobile & Desktop adaptive UI, Register/OTP, Sign In, Booking, Scan, Chat, and Admin Login", async ({
    page,
  }) => {
    const mon = attachMonitor(page);

    // 1. Mobile 390x844: Splash Loading -> 3 Onboarding Slides -> Auth -> Register -> OTP -> Driver Home
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en");
    await expect(page.getByText("Loading...")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Professional Car Care" }),
    ).toBeVisible({ timeout: 5000 });
    await page.getByRole("button", { name: /Next/i }).click();
    await expect(
      page.getByRole("heading", { name: "Find a Mechanic Near You" }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Next/i }).click();
    await expect(
      page.getByRole("heading", { name: "Track Your Service in Real-Time" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Get Started" }).click();
    await page.waitForURL("**/en/auth");

    await page.getByRole("button", { name: "Sign Up" }).click();
    await page.getByPlaceholder("Full Name").fill("Omar Tester");
    await page.getByPlaceholder("Email").fill("omar.test@veyro.demo");
    await page.getByPlaceholder("Password").fill("Secret123!");
    await page.getByRole("button", { name: "Register" }).click();
    await expect(
      page.getByRole("heading", { name: "Verification Code" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Verify & Continue" }).click();
    await page.waitForURL("**/en/driver");

    await expect(page.getByText("Popular Services")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Mobile bottom navigation" }),
    ).toBeVisible();
    const mobOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(mobOverflow).toBe(true);

    // 2. Desktop 1440x900: Adaptive Full Web Layout (Top Nav visible, Mobile Bottom Bar hidden)
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(
      page.getByRole("navigation", { name: "Primary navigation" }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Mobile bottom navigation" }),
    ).toBeHidden();
    const deskOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(deskOverflow).toBe(true);

    // 3. Re-sign in as seeded Driver Karim -> Map -> Booking -> Scan -> Chat
    await page.goto("/en/auth");
    await page.getByRole("button", { name: /Karim Mansour/i }).click();
    await page.waitForURL("**/en/driver");

    await page.getByRole("link", { name: /Find mechanics/i }).click();
    await page.waitForURL("**/en/driver/workshops**");
    await page.getByRole("button", { name: "Map", exact: true }).click();
    await page.getByRole("button", { name: "View Profile" }).click();
    await page.getByRole("link", { name: "Book a service" }).first().click();
    await page.waitForURL("**/en/driver/bookings/new**");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Review booking" }).click();
    await page.getByRole("button", { name: "Confirm booking" }).click();
    await expect(
      page.getByRole("heading", { name: "Booking confirmed!" }),
    ).toBeVisible();

    await page.goto("/en/driver/scans");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Connect & start scan" }).click();
    await expect(
      page.getByText("Scan results", { exact: true }),
    ).toBeVisible({ timeout: 8000 });

    await page.goto("/en/driver/assistant");
    await page.getByPlaceholder("Type a message...").fill("Check status please");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Check status please")).toBeVisible();

    // 4. Verify Arabic Admin Portal Sign-In & Existing Session Enter Button NEVER Stall
    await page.goto("/ar/admin/login");
    await expect(page.getByText("دخول لوحة الإدارة").first()).toBeVisible();
    // Sign in via form button (nadia@veyro.admin prefilled)
    await page
      .locator("form")
      .getByRole("button", { name: "دخول لوحة الإدارة" })
      .click();
    await page.waitForURL("**/ar/admin");
    await expect(page.getByText("نادية فاروق").first()).toBeVisible();

    // Return to /ar/admin/login while signed in -> click banner "دخول لوحة الإدارة" button -> navigates cleanly
    await page.goto("/ar/admin/login");
    await page
      .getByRole("button", { name: "دخول لوحة الإدارة" })
      .first()
      .click();
    await page.waitForURL("**/ar/admin");

    expect(mon.errors).toEqual([]);
    expect(mon.failedHttp).toEqual([]);
  });
});
