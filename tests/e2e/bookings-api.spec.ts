import { expect, test } from "@playwright/test";

test.describe("Live booking journey", () => {
  test.skip(process.env.VEYRO_RUN_API_E2E !== "1", "Requires the NestJS API and seeded PostgreSQL");

  test("books an approved service, exchanges messages and persists workshop status after reload", async ({ browser, baseURL }) => {
    test.setTimeout(90_000);
    const driver = await browser.newContext({ baseURL, viewport: { width: 390, height: 850 } });
    const provider = await browser.newContext({ baseURL });
    try {
      const page = await driver.newPage();
      await page.goto("/en/auth");
      await page.getByLabel("Email or handle").fill("karim@veyro.demo");
      await page.getByLabel("Password", { exact: true }).fill(process.env.DEV_SEED_PASSWORD ?? "VeyroDev!2026");
      await page.getByRole("button", { name: "Sign In", exact: true }).click();
      await page.waitForURL("**/en/driver");
      await page.goto("/en/driver/workshops/svc_delta_1");
      await page.getByRole("link", { name: "Book service" }).click();
      for (let step = 0; step < 3; step++) {
        await page.getByRole("button", { name: "Continue", exact: true }).click();
      }
      await page.getByLabel("Address", { exact: true }).fill("15 Road 9, Maadi, Cairo");
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(page.getByRole("button", { name: /credit|add a card/i })).toHaveCount(0);
      await page.getByRole("button", { name: "Review booking" }).click();
      await page.getByRole("button", { name: "Confirm booking" }).click();
      await expect(page.getByRole("heading", { name: "Booking confirmed!" })).toBeVisible();
      const confirmation = page.getByRole("link", { name: "Track service" });
      const bookingPath = await confirmation.getAttribute("href");
      expect(bookingPath).toMatch(/\/driver\/bookings\/[^/?]+$/);
      await page.goto(bookingPath!);
      await expect(page.getByText("15 Road 9, Maadi, Cairo")).toBeVisible();

      await page.getByRole("button", { name: /message|chat/i }).click();
      const driverDialog = page.getByRole("dialog");
      await driverDialog.getByLabel("Message", { exact: true }).fill("Please bring the scanner.");
      await driverDialog.getByRole("button", { name: "Send" }).click();
      await expect(driverDialog.getByText("Please bring the scanner.")).toBeVisible();
      await driverDialog.getByRole("button", { name: "Close" }).click();

      const workshop = await provider.newPage();
      await workshop.goto("/en/auth");
      await workshop.getByLabel("Email or handle").fill("delta@veyro.demo");
      await workshop.getByLabel("Password", { exact: true }).fill(process.env.DEV_SEED_PASSWORD ?? "VeyroDev!2026");
      await workshop.getByRole("button", { name: "Sign In", exact: true }).click();
      await workshop.waitForURL("**/en/provider");

      const bookingNumber = await page.getByText(/^#VYR[A-F0-9]+$/).first().innerText();
      const request = workshop.locator("div.rounded-2xl").filter({ hasText: bookingNumber }).filter({
        has: workshop.getByRole("button", { name: "Message driver" }),
      }).last();
      await request.getByRole("button", { name: "Message driver" }).click();
      const providerDialog = workshop.getByRole("dialog");
      await expect(providerDialog.getByText("Please bring the scanner.")).toBeVisible();
      await providerDialog.getByLabel("Message", { exact: true }).fill("We have it ready.");
      await providerDialog.getByRole("button", { name: "Send" }).click();
      await expect(providerDialog.getByText("We have it ready.")).toBeVisible();
      await providerDialog.getByRole("button", { name: "Close" }).click();
      await request.getByRole("button", { name: "On the way" }).click();
      await expect(request.getByRole("button", { name: "Start work" })).toBeVisible();
      await request.getByRole("button", { name: "Start work" }).click();
      await expect(request.getByRole("button", { name: "Complete" })).toBeVisible();
      await request.getByRole("button", { name: "Complete" }).click();
      await expect(request.getByText("completed", { exact: true })).toBeVisible();

      await page.reload();
      await expect(page.getByText(bookingNumber).first()).toBeVisible();
      await expect(page.getByRole("button", { name: /download|print/i }).first()).toBeVisible();
      await page.getByRole("button", { name: /message|chat/i }).click();
      await expect(page.getByRole("dialog").getByText("We have it ready.")).toBeVisible();
    } finally {
      await driver.close();
      await provider.close();
    }
  });
});

