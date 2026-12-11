import { expect, test } from "@playwright/test";

const RUN_API_E2E = process.env.VEYRO_RUN_API_E2E === "1";

test.describe("Stage 6 AI Chatbot Real API Integration (Stub Upstream + PostgreSQL)", () => {
  test.skip(
    !RUN_API_E2E,
    "Set VEYRO_RUN_API_E2E=1 when running Next.js in NEXT_PUBLIC_VEYRO_DATA_SOURCE=api against live NestJS + stub AI upstream.",
  );

  test("covers ordinary EN/AR chat, Ask AI from saved scan, unauthorized scan rejection, and upstream error + retry cleanly", async ({
    page,
  }) => {
    const drv1Email = `e2e.stage6.d1.${Date.now()}@veyro.demo`;
    const drv2Email = `e2e.stage6.d2.${Date.now()}@veyro.demo`;

    // 1. Register Driver 1, add encrypted-VIN vehicle, run Simulator Misfire scan
    await page.goto("/en/auth?mode=register");
    await page.getByPlaceholder("Full Name").fill("Stage6 Driver One");
    await page.getByPlaceholder("Email").fill(drv1Email);
    await page.getByPlaceholder("Password (min 8 chars)").fill("Stage6Pass!2026");
    await page.getByRole("button", { name: "Register" }).click();
    await page.waitForURL("**/en/driver");

    await page.goto("/en/driver/vehicles/new");
    await page.locator("#veh-make").fill("Toyota");
    await page.locator("#veh-model").fill("Corolla");
    await page.locator("#veh-year").fill("2022");
    await page.locator("#veh-mileage").fill("42000");
    await page.locator("#veh-vin").fill("JTDBR32E820123456");
    await page.getByRole("button", { name: /Add to Garage/i }).click();
    await page.waitForURL(/\/en\/driver\/vehicles\/(?!new$)[^/?#]+/);

    await page.goto("/en/driver/scans");
    await page.getByRole("button", { name: "Tools & Upload" }).click();
    await page.getByRole("button", { name: "Start Simulation" }).click();
    await expect(
      page
        .getByText(/Simulation complete — 1 simulated scan snapshot saved/i)
        .first(),
    ).toBeVisible({ timeout: 10000 });

    await page
      .getByRole("link", { name: /VEYRO Simulator \(Simulated\)/i })
      .first()
      .click();
    await page.waitForURL(/\/en\/driver\/scans\/[^/?#]+/);
    const scanId = page.url().split("/").pop() ?? "";
    expect(scanId.length).toBeGreaterThan(5);

    // 2. Click Ask AI About This Scan -> grounded chat in English
    await page.getByRole("link", { name: /Ask AI About This Scan/i }).click();
    await page.waitForURL(new RegExp(`/en/driver/assistant\\?scanId=${scanId}`));
    await expect(page.getByText("Server Gateway Ready")).toBeVisible();
    await expect(page.getByText(/Toyota Corolla/i).first()).toBeVisible();

    await page.getByRole("button", { name: "Send" }).click();
    await expect(
      page.getByText(/Stub diagnostic guidance/i).first(),
    ).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Probable causes:/i)).toBeVisible();
    await expect(page.getByText(/advisory only/i).first()).toBeVisible();
    await expect(page.getByText("JTDBR32E820123456")).toHaveCount(0);

    // 3. Test ordinary Arabic chat on /ar/driver/assistant
    await page.goto("/ar/driver/assistant");
    await expect(page.getByText("متصل عبر الخادم")).toBeVisible();
    await page
      .getByPlaceholder("اكتب سؤالك حول الأعطال أو الصيانة...")
      .fill("ما سبب اهتزاز المحرك؟");
    await page.getByRole("button", { name: "إرسال" }).click();
    await expect(page.getByText(/توجيه تشخيصي تجريبي عبر الخادم/i).first()).toBeVisible({
      timeout: 10000,
    });

    // 4. Test upstream error distinction + Retry recovery using special prompt trigger
    await page.goto("/en/driver/assistant");
    await page
      .getByPlaceholder("Ask about a fault code or symptom...")
      .fill("TRIGGER_UPSTREAM_TIMEOUT");
    await page.getByRole("button", { name: "Send" }).click();

    await expect(
      page.getByRole("alert").filter({ hasText: /AI Chatbot Service Error/i }),
    ).toBeVisible({ timeout: 10000 });
    await expect(
      page.getByRole("button", { name: /Retry Request/i }),
    ).toBeVisible();

    // Retry triggers the same prompt cleanly and succeeds once stub accepts retry!
    await page.getByRole("button", { name: /Retry Request/i }).click();
    await expect(
      page.getByText(/Stub diagnostic guidance/i).first(),
    ).toBeVisible({ timeout: 10000 });

    // 5. Verify Driver 2 opening Driver 1's scanId sees explicit error banner instead of attaching scan
    await page.goto("/en/driver/account");
    await page
      .getByRole("button", { name: /Log out|Sign Out/i })
      .first()
      .click();
    await page.waitForURL("**/en/auth?signedOut=1");

    await page.getByRole("button", { name: "Sign Up" }).click();
    await page.getByPlaceholder("Full Name").fill("Stage6 Driver Two");
    await page.getByPlaceholder("Email").fill(drv2Email);
    await page.getByPlaceholder("Password (min 8 chars)").fill("Stage6Pass!2026");
    await page.getByRole("button", { name: "Register" }).click();
    await page.waitForURL("**/en/driver");

    await page.goto(`/en/driver/assistant?scanId=${scanId}`);
    await expect(
      page.getByRole("alert").filter({ hasText: /not belong|forbidden|Access|attach/i }).first(),
    ).toBeVisible();
  });
});
