import fs from "node:fs/promises";
import { expect, test } from "@playwright/test";

const RUN_API_E2E = process.env.VEYRO_RUN_API_E2E === "1";

test.describe("Stage 3 Driver Real Browser Journey & Isolation (API Mode)", () => {
  test.skip(
    !RUN_API_E2E,
    "Set VEYRO_RUN_API_E2E=1 when running Next.js in NEXT_PUBLIC_VEYRO_DATA_SOURCE=api against live NestJS + PostgreSQL.",
  );

  test("Driver signs in, adds encrypted-VIN vehicle, runs simulator scan, reloads, opens saved scan, exports JSON report, submits manual DTC, and isolates Driver 2", async ({
    page,
  }) => {
    const rawVin = "JM1BN1U7X12345678";
    const drv1Email = `e2e.stage3.d1.${Date.now()}@veyro.demo`;
    const drv2Email = `e2e.stage3.d2.${Date.now()}@veyro.demo`;

    // 1. Register & sign in as Driver 1
    await page.goto("/en/auth?mode=register");
    await page.getByPlaceholder("Full Name").fill("Stage3 Driver One");
    await page.getByPlaceholder("Email").fill(drv1Email);
    await page.getByPlaceholder("Password (min 8 chars)").fill("Stage3Pass!2026");
    await page.getByRole("button", { name: "Register" }).click();
    await page.waitForURL("**/en/driver");

    // 2. Add a vehicle with a full VIN and verify masked VIN display
    await page.goto("/en/driver/vehicles/new");
    await page.locator("#veh-make").fill("Mazda");
    await page.locator("#veh-model").fill("3 Sedan");
    await page.locator("#veh-year").fill("2022");
    await page.locator("#veh-mileage").fill("31500");
    await page.locator("#veh-vin").fill(rawVin);
    await page.getByRole("button", { name: /Add to Garage/i }).click();
    await page.waitForURL(/\/en\/driver\/vehicles\/(?!new$)[^/?#]+/);

    const vehicleUrl = page.url();
    const vehicleId = vehicleUrl.split("/").pop() ?? "";
    expect(vehicleId.length).toBeGreaterThan(5);
    await expect(page.getByText("Mazda 3 Sedan")).toBeVisible();
    await expect(page.getByText("JM1B-****-5678")).toBeVisible();
    await expect(page.getByText(rawVin)).toHaveCount(0);

    // 3. Complete a simulated OBD-II scan, reload page, and reopen saved scan
    await page.goto("/en/driver/scans");
    await page.getByRole("button", { name: "Tools & Upload" }).click();
    await page.getByRole("button", { name: "Start Simulation" }).click();
    await expect(
      page
        .getByText(/Simulation complete — 1 simulated scan snapshot saved/i)
        .first(),
    ).toBeVisible({ timeout: 10000 });

    // Refresh browser cleanly and verify saved scan persists in history
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Saved scan history" }),
    ).toBeVisible();
    await page
      .getByRole("link", { name: /VEYRO Simulator \(Simulated\)/i })
      .first()
      .click();
    await page.waitForURL(/\/en\/driver\/scans\/[^/?#]+/);

    const scanUrl = page.url();
    const scanId = scanUrl.split("/").pop() ?? "";
    expect(scanId.length).toBeGreaterThan(5);

    // 4. Reopen saved scan in printable report view and export JSON
    await page.goto(`/en/driver/reports/${scanId}`);
    await expect(page.getByText("Mazda 3 Sedan").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Print/i })).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /Download JSON/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(`veyro-report-${scanId}.json`);
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const exportedRaw = await fs.readFile(downloadPath!, "utf8");
    const exportedJson = JSON.parse(exportedRaw) as {
      vehicle: { makeModel: string; vinMasked: string };
      scan: { id: string; sourceType: string; verificationStatus: string };
    };
    expect(exportedJson.vehicle.makeModel).toBe("Mazda 3 Sedan");
    expect(exportedJson.vehicle.vinMasked).toBe("JM1B-****-5678");
    expect(exportedJson.scan.id).toBe(scanId);
    expect(exportedJson.scan.sourceType).toBe("simulator");
    expect(exportedJson.scan.verificationStatus).toBe("simulated");

    // 5. Also verify Manual DTC entry persists through API
    await page.goto("/en/driver/scans");
    await page.getByRole("button", { name: "Tools & Upload" }).click();
    await page.getByRole("button", { name: /Manual & File Import/i }).click();
    await page.getByPlaceholder("e.g. P0300").fill("P0300");
    await page.getByRole("button", { name: "Add Code" }).click();
    await page.getByRole("button", { name: "Save Manual DTC Set" }).click();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: /Manual DTC Entry/i })
        .first(),
    ).toBeVisible();

    // 6. Verify Driver 2 cannot view Driver 1's vehicle, scan, or report
    await page.goto("/en/driver/account");
    await page
      .getByRole("button", { name: /Log out|Sign Out/i })
      .first()
      .click();
    await page.waitForURL("**/en/auth?signedOut=1");

    await page.getByRole("button", { name: "Sign Up" }).click();
    await page.getByPlaceholder("Full Name").fill("Stage3 Driver Two");
    await page.getByPlaceholder("Email").fill(drv2Email);
    await page.getByPlaceholder("Password (min 8 chars)").fill("Stage3Pass!2026");
    await page.getByRole("button", { name: "Register" }).click();
    await page.waitForURL("**/en/driver");

    await page.goto(vehicleUrl);
    await expect(
      page.getByText(/Vehicle Not Accessible|Access Restricted|not belong/i).first(),
    ).toBeVisible();

    await page.goto(scanUrl);
    await expect(page.getByText("Scan Not Accessible")).toBeVisible();

    await page.goto(`/en/driver/reports/${scanId}`);
    await expect(page.getByText(/Not Accessible|cannot be viewed/i).first()).toBeVisible();
  });
});
