import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";

interface HealthLog {
  consoleErrors: string[];
  pageErrors: string[];
  failedResponses: string[];
  allowed404Urls: Set<string>;
}

function attachHealthMonitor(page: Page): HealthLog {
  const log: HealthLog = {
    consoleErrors: [],
    pageErrors: [],
    failedResponses: [],
    allowed404Urls: new Set<string>(),
  };

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      // Browser-native HTTP status logs for intentional 404 probes
      if (text.includes("404 (Not Found)") && log.allowed404Urls.size > 0) {
        return;
      }
      log.consoleErrors.push(text);
    }
  });

  page.on("pageerror", (err) => {
    log.pageErrors.push(err.message);
  });

  page.on("response", (res) => {
    const status = res.status();
    if (status >= 400) {
      const url = res.url();
      if (status === 404 && [...log.allowed404Urls].some((p) => url.includes(p))) {
        return;
      }
      log.failedResponses.push(`${status} ${url}`);
    }
  });

  return log;
}

function assertCleanHealth(log: HealthLog) {
  expect(log.consoleErrors, `Console errors: ${log.consoleErrors.join(" | ")}`).toEqual([]);
  expect(log.pageErrors, `Page errors: ${log.pageErrors.join(" | ")}`).toEqual([]);
  expect(log.failedResponses, `Failed HTTP responses: ${log.failedResponses.join(" | ")}`).toEqual([]);
}

async function clearAndResetToCleanSeed(page: Page) {
  await page.goto("/en/auth");
  await page.evaluate(async () => {
    window.localStorage.clear();
    document.cookie = "veyro_demo_session=; Max-Age=0; path=/";
    document.cookie = "veyro_locale=; Max-Age=0; path=/";
  });
  await page.reload();
  await expect(page.getByText("Karim Mansour")).toBeVisible();
}

async function signInFromAuthPage(
  page: Page,
  locale: "en" | "ar",
  displayName: string,
) {
  const portal = /Nadia Farouk|Tarek El-Masry/.test(displayName) ? "admin/login" : "auth";
  await page.goto(`/${locale}/${portal}`);
  await page
    .getByRole("button", { name: new RegExp(displayName) })
    .first()
    .click();
  await page.waitForURL((url) => !url.pathname.endsWith("/" + portal));
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow on ${contextLabel}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

test.describe("VEYRO Final Frontend Acceptance Pass", () => {
  test("1. All 4 roles sign in, persist across refresh, handle wrong-role direct URLs safely, and sign out", async ({
    page,
  }) => {
    const health = attachHealthMonitor(page);
    await clearAndResetToCleanSeed(page);

    const roleChecks = [
      { name: "Karim Mansour", expectedUrl: "/en/driver", wrongUrl: "/en/admin" },
      { name: "Eng. Mahmoud Lotfy", expectedUrl: "/en/provider", wrongUrl: "/en/driver" },
      { name: "Nadia Farouk", expectedUrl: "/en/admin", wrongUrl: "/en/admin/governance" },
      { name: "Tarek El-Masry", expectedUrl: "/en/admin", wrongUrl: "/en/provider" },
    ];

    for (const check of roleChecks) {
      await signInFromAuthPage(page, "en", check.name);
      await page.waitForURL(`**${check.expectedUrl}`);
      await page.reload();
      await expect(page).toHaveURL(new RegExp(`${check.expectedUrl}$`));

      // Wrong-role direct URL displays safe role-boundary card + recovery link
      await page.goto(check.wrongUrl);
      await expect(page.getByText(/Access Denied for This Route|Owner Role Required/i)).toBeVisible();
      await expect(page.getByRole("link", { name: /Go to Your Workspace|Return to Admin Panel/i })).toBeVisible();

      // Each role signs out through its own login portal.
      const portal = check.expectedUrl.endsWith("/admin") ? "admin/login" : "auth";
      await page.goto("/en/" + portal);
      await page.getByRole("button", { name: /^Sign out$/i }).click();
      await page.waitForURL("**/en/" + portal + "?signedOut=1");
      await expect(page.getByText(/signed out/i).first()).toBeVisible();

      // Protected URL redirects back with ?next= after sign out
      await page.goto(check.expectedUrl);
      await page.waitForURL(/\/en\/(auth|admin\/login)\?next=/);
    }

    assertCleanHealth(health);
  });

  test("2. Driver vehicle CRUD, active switch, ownership isolation, cancellation vs removal cascade", async ({
    page,
  }) => {
    const health = attachHealthMonitor(page);
    await clearAndResetToCleanSeed(page);
    await signInFromAuthPage(page, "en", "Karim Mansour");
    await page.waitForURL("**/en/driver");

    // Add vehicle with invalid input first -> preserves input & shows validation alerts
    await page.goto("/en/driver/vehicles/new");
    await page.locator("#veh-make").fill("K");
    await page.locator("#veh-model").fill("Cerato");
    await page.locator("#veh-year").fill("2021");
    await page.locator("#veh-mileage").fill("32500");
    await page.getByRole("button", { name: /Add to Garage/i }).click();
    await expect(page.locator("[role='alert']").first()).toBeVisible();
    await expect(page.locator("#veh-model")).toHaveValue("Cerato");

    // Fix make & submit cleanly -> redirects to created vehicle detail page
    await page.locator("#veh-make").fill("Kia");
    await page.locator("#veh-nickname").fill("Accept Cerato");
    await page.getByRole("button", { name: /Add to Garage/i }).click();
    await page.waitForURL(/\/en\/driver\/vehicles\/veh_/);

    // Navigate back to garage list, switch active vehicle & verify persistence across reload
    await page.goto("/en/driver/vehicles");
    await expect(page.getByText("Accept Cerato")).toBeVisible();
    const sunnyCard = page
      .locator("div.rounded-\\[var\\(--radius-lg\\)\\]", {
        hasText: "Nissan Sunny",
      })
      .first();
    await sunnyCard.getByRole("button", { name: "Set Active" }).click();
    await expect(sunnyCard.getByText("Active Vehicle")).toBeVisible();
    await page.reload();
    await expect(
      page
        .locator("div.rounded-\\[var\\(--radius-lg\\)\\]", {
          hasText: "Nissan Sunny",
        })
        .first()
        .getByText("Active Vehicle"),
    ).toBeVisible();
    await expect(page.getByText("Accept Cerato")).toBeVisible();

    // Open vehicle detail URL to test edit & Salma cross-account isolation
    const createdCard = page
      .locator("div.rounded-\\[var\\(--radius-lg\\)\\]", {
        hasText: "Accept Cerato",
      })
      .first();
    const detailLink = createdCard
      .locator('a[href*="/driver/vehicles/veh_"]')
      .first();
    const href = await detailLink.getAttribute("href");
    expect(href).toBeTruthy();

    await page.goto(`${href}/edit`);
    await page.locator("#veh-mileage").fill("33100");
    await page.getByRole("button", { name: /Save Changes/i }).click();
    await page.waitForURL(`**${href}`);
    await expect(page.getByText("33,100 km")).toBeVisible();

    // Switch to second Driver (Salma) -> direct URL shows Forbidden / Not Accessible
    await signInFromAuthPage(page, "en", "Salma Hassan");
    await page.goto(href!);
    await expect(page.getByText(/Vehicle Not Accessible|Access Denied/i)).toBeVisible();

    // Switch back to Karim, cancel remove once (keeps vehicle), then confirm removal
    await signInFromAuthPage(page, "en", "Karim Mansour");
    await page.goto("/en/driver/vehicles");
    await page.getByText("Accept Cerato").waitFor();

    const removeBtn = page
      .locator("div.rounded-\\[var\\(--radius-lg\\)\\]", { hasText: "Accept Cerato" })
      .first()
      .getByRole("button", { name: /Remove/i });
    await removeBtn.click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("Accept Cerato")).toBeVisible();

    await removeBtn.click();
    await page.getByRole("dialog").getByRole("button", { name: /Remove/i }).click();
    await expect(page.getByText("Accept Cerato")).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Accept Cerato")).toHaveCount(0);

    assertCleanHealth(health);
  });

  test("3 & 4. Diagnostics Simulator, Manual DTC, JSON/CSV upload, cancel/retry/repeat clicks, BLE state transitions", async ({
    page,
  }) => {
    const health = attachHealthMonitor(page);
    await clearAndResetToCleanSeed(page);
    await signInFromAuthPage(page, "en", "Karim Mansour");
    await page.waitForURL("**/en/driver");

    await page.goto("/en/driver/scans");
    const historyCards = page.locator("section").filter({ has: page.getByRole("heading", { name: "Saved scan history" }) }).locator("a[href*='/driver/scans/scn_']");
    await expect(historyCards.first()).toBeVisible();
    const initialCount = await historyCards.count();
    const countStoredScans = () => page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem("veyro:demo-db:v2") ?? "{}") as {
        scans?: { ownerUserId: string }[];
      };
      return data.scans?.filter((scan) => scan.ownerUserId === "usr_drv_karim").length ?? 0;
    });
    const initialStoredCount = await countStoredScans();

    // Simulator: start then cancel -> no scan saved
    await page.getByRole("button", { name: "Tools & Upload" }).click();
    await page.getByRole("button", { name: "Start Simulation" }).click();
    await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(
      page.getByText("Simulation cancelled — no scan record was saved."),
    ).toBeVisible();
    expect(await historyCards.count()).toBe(initialCount);

    // Retry Simulator -> wait for completion -> saved once in history across reload
    await page.getByRole("button", { name: "Retry Scenario" }).click();
    await expect(
      page.getByRole("status").getByText("Simulation complete — 1 simulated scan snapshot saved.").first(),
    ).toBeVisible({ timeout: 15_000 });
    await expect(historyCards).toHaveCount(initialCount + 1, { timeout: 15_000 });
    await page.reload();
    await expect(historyCards).toHaveCount(initialCount + 1);

    // Manual & Upload tab
    await page.getByRole("button", { name: "Tools & Upload" }).click();
    await page.getByRole("button", { name: "Manual & File Import" }).click();

    // Invalid manual DTC format check
    await page.locator("#manual-dtc-code").fill("INVALID99");
    await page.getByRole("button", { name: "Add Code" }).click();
    await expect(page.getByText(/Invalid DTC format/i)).toBeVisible();

    // Valid manual DTC submit + repeat click safety
    await page.locator("#manual-dtc-code").fill("P0420");
    await page.getByRole("button", { name: "Add Code" }).click();
    const saveManualBtn = page.getByRole("button", { name: "Save Manual DTC Set" });
    await saveManualBtn.dblclick();
    await expect(historyCards).toHaveCount(initialCount + 2);

    // Invalid upload then valid JSON and CSV uploads
    const uploadInput = page.locator("#diag-upload-input");
    await uploadInput.setInputFiles({
      name: "bad.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not valid diagnostic payload"),
    });
    await expect(page.locator("[role='alert']").first()).toBeVisible();

    await uploadInput.setInputFiles({
      name: "valid-scan.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          rpm: 810,
          coolantTempC: 89,
          batteryVoltage: "12.6 V",
          codes: [{ code: "P0171", severity: "warning" }],
        }),
      ),
    });
    await expect(page.getByText(/File parsed cleanly/i)).toBeVisible();
    await page.getByRole("button", { name: "Save Uploaded Report" }).click();
    await expect(historyCards).toHaveCount(initialCount + 3);

    await uploadInput.setInputFiles({
      name: "valid-scan.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("code,severity,description\nP0128,warning,Coolant thermostat\n"),
    });
    await expect(page.getByText(/File parsed cleanly/i)).toBeVisible();
    await page.getByRole("button", { name: "Save Uploaded Report" }).click();
    await expect(historyCards).toHaveCount(initialCount + 4);

    await page.reload();
    await expect(historyCards).toHaveCount(initialCount + 4);

    // BLE tab: support communication, simulated demo, failure retry, cancel & read-only check
    await page.getByRole("button", { name: "Tools & Upload" }).click();
    await page.getByRole("button", { name: "Web Bluetooth (BLE)" }).click();
    await expect(page.getByText("Read-Only", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Use Simulated BLE Demo" }).click();
    await expect(page.getByText(/Running Simulated BLE Demo/i)).toBeVisible();

    // Trigger failure then retry without simulated failure
    await page.getByLabel("Simulate connection failure (for Retry test)").check();
    await page.getByRole("button", { name: "Select Adapter & Connect" }).click();
    await expect(page.getByText("Connection Failed")).toBeVisible();

    await page.getByLabel("Simulate connection failure (for Retry test)").uncheck();
    await page.getByRole("button", { name: "Retry Connection" }).click();
    await expect(page.getByText("Connected (Read-Only)")).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "Start Read-Only Scan" }).click();
    await expect.poll(countStoredScans, { timeout: 15_000 }).toBe(initialStoredCount + 5);
    await expect(historyCards).toHaveCount(Math.min(initialCount + 5, 6));

    assertCleanHealth(health);
  });

  test("5. Maintenance CRUD/reminders persistence, JSON export validation & EN/AR print view readability", async ({
    page,
  }) => {
    const health = attachHealthMonitor(page);
    await clearAndResetToCleanSeed(page);
    await signInFromAuthPage(page, "en", "Karim Mansour");
    await page.waitForURL("**/en/driver");

    await page.goto("/en/driver/maintenance");

    // Add Maintenance Record
    await page.getByRole("button", { name: "Add Record" }).click();
    await page.locator("#mnt-rec-title").fill("Acceptance Brake Pads");
    await page.locator("#mnt-rec-date").fill("2026-12-01");
    await page.locator("#mnt-rec-mileage").fill("55200");
    await page.locator("#mnt-rec-cost").fill("1850");
    await page.getByRole("button", { name: "Save Record" }).click();
    await expect(
      page.getByRole("heading", { name: "Acceptance Brake Pads" }),
    ).toBeVisible();

    // Edit Record
    const recCard = page.locator("div.rounded-\\[var\\(--radius-lg\\)\\]", {
      hasText: "Acceptance Brake Pads",
    }).first();
    await recCard.getByRole("button", { name: "Edit" }).click();
    await page.locator("#mnt-rec-title").fill("Acceptance Brake Pads Updated");
    await page.getByRole("button", { name: "Update Record" }).click();
    await expect(
      page.getByRole("heading", { name: "Acceptance Brake Pads Updated" }),
    ).toBeVisible();

    // Add Reminder & Mark Complete
    await page.getByRole("button", { name: "Add Reminder" }).click();
    await page.locator("#mnt-rem-title").fill("Acceptance 60k Flush");
    await page.locator("#mnt-rem-target-mileage").fill("60000");
    await page.getByRole("button", { name: "Save Reminder" }).click();
    await expect(
      page.getByRole("heading", { name: "Acceptance 60k Flush" }),
    ).toBeVisible();

    const remCard = page.locator("div.rounded-\\[var\\(--radius-lg\\)\\]", {
      hasText: "Acceptance 60k Flush",
    }).first();
    await remCard.getByRole("button", { name: "Mark Complete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Complete Reminder" }).click();
    await expect(remCard.getByText("Completed", { exact: true })).toBeVisible();

    // Reload verifies persistence of record & completed reminder
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Acceptance Brake Pads Updated" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Acceptance 60k Flush" }),
    ).toBeVisible();

    // Delete Record with confirmation
    const reloadedRecCard = page.locator("div.rounded-\\[var\\(--radius-lg\\)\\]", {
      hasText: "Acceptance Brake Pads Updated",
    }).first();
    await reloadedRecCard.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete Record" }).click();
    await expect(
      page.getByRole("heading", { name: "Acceptance Brake Pads Updated" }),
    ).toHaveCount(0);

    // Reports & JSON Download + Print Layout (EN & AR)
    await page.goto("/en/driver/reports");
    await expect(page.getByRole("link", { name: "Open Printable Report" }).first()).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download JSON" }).first().click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^veyro-report-.*\.json$/);
    const dlPath = await download.path();
    expect(dlPath).toBeTruthy();
    const parsed = JSON.parse(fs.readFileSync(dlPath!, "utf8"));
    expect(parsed.reportVersion).toBe("1.0");
    expect(parsed.scan?.id).toBeTruthy();
    expect(Array.isArray(parsed.findings)).toBe(true);

    // Inspect printable report in EN and AR with print media emulation
    for (const loc of ["en", "ar"] as const) {
      await page.goto(`/${loc}/driver/reports/scn_drv1_1`);
      await expect(page.getByText(/VEYRO Diagnostic Report|تقرير VEYRO التشخيصي/)).toBeVisible();
      await page.emulateMedia({ media: "print" });
      await assertNoHorizontalOverflow(page, `${loc}-report-print`);
      const navHidden = await page.evaluate(() => {
        const aside = document.querySelector("aside");
        return aside ? getComputedStyle(aside).display === "none" : true;
      });
      expect(navHidden).toBe(true);
      await page.emulateMedia({ media: "screen" });
    }

    assertCleanHealth(health);
  });

  test("6, 7 & 8. Full Provider -> Admin -> Owner -> Driver service lifecycle, isolation, directory integrity & governance", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const health = attachHealthMonitor(page);
    await clearAndResetToCleanSeed(page);

    // 1. New Provider Onboarding submission
    await page.goto("/en/auth?mode=provider");
    await page.getByPlaceholder("Full Name").fill("Eng. Rami Saber");
    await page.getByPlaceholder("Email").fill("rami.acceptance@veyro.demo");
    await page.getByLabel("Password", { exact: true }).fill("DemoPass!2026");
    await page.getByPlaceholder("Workshop Name (English)").fill("Maadi Pro Scan");
    await page.getByPlaceholder("Workshop Name (Arabic)").fill("معادي برو سكان");
    await page.getByPlaceholder("Workshop Address").fill("14 Road 9, Maadi, Cairo");
    await page.getByPlaceholder("Commercial Reg (e.g. CR-CAI-9001)").fill("CR-CAI-77410");
    await page.getByPlaceholder("Diagnostic capabilities").fill("ECU diagnostics and ABS service.");
    await page.getByRole("button", { name: "Register" }).click();
    await page.waitForURL("**/en/provider");
    await expect(page.getByRole("heading", { name: "Maadi Pro Scan" })).toBeVisible();
    await expect(page.getByText("Submitted", { exact: true }).first()).toBeVisible();

    // 2. Admin approves the onboarding application
    await signInFromAuthPage(page, "en", "Nadia Farouk");
    await page.waitForURL("**/en/admin");
    await page.getByRole("link", { name: "Open Application Queue" }).click();
    await page.waitForURL(/\/en\/admin\/applications/);
    await page.locator("tr", { hasText: "Maadi Pro Scan" }).getByRole("link", { name: /Inspect|Review/i }).first().click();
    await page.waitForURL(/\/en\/admin\/applications\/prv_app_/);

    // Request Changes with empty feedback is blocked
    await page.getByRole("button", { name: "Request Changes" }).click();
    await expect(page.getByText(/Reviewer feedback is required/i)).toBeVisible();

    await page.locator("#application-reviewer-feedback").fill("Commercial registration verified cleanly.");
    await page.getByRole("button", { name: "Approve Application" }).click();
    await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();

    // 3. New Provider creates draft, previews, tests unsaved guard, saves & submits
    await signInFromAuthPage(page, "en", "Eng. Rami Saber");
    await page.goto("/en/provider/services/new");
    await page.locator("#service-title-en").fill("Maadi Cooling Check");
    await page.locator("#service-title-ar").fill("فحص تبريد المعادي");
    await page.locator("#service-desc-en").fill("Pressure test, thermostat check, and OBD coolant sensor sweep.");
    await page.locator("#service-desc-ar").fill("اختبار ضغط التبريد وفحص الثرموستات وحساس الحرارة.");
    await page.locator("#service-price-egp").fill("600");
    await page.locator("#service-estimated-minutes").fill("45");

    // Unsaved-changes guard when pressing Cancel
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("Discard Unsaved Changes?")).toBeVisible();
    await page.getByRole("button", { name: "Keep Editing" }).click();

    await page.getByRole("button", { name: "Preview Listing" }).click();
    await expect(page.getByText("Driver Directory Preview")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Submit for Review" }).click();
    await page.waitForURL(/\/en\/provider\/services\/svc_.*\/review/);
    const createdServicePathMatch = page.url().match(/\/en\/provider\/services\/([^/]+)\/review/);
    const createdServiceId = createdServicePathMatch?.[1];
    expect(createdServiceId).toBeTruthy();

    // Two-Provider Isolation UI check
    await signInFromAuthPage(page, "en", "Ahmed El-Gammal");
    await page.goto(`/en/provider/services/${createdServiceId}/edit`);
    await expect(page.getByText("Access Denied — Not Your Service")).toBeVisible();

    // 4. Admin requests changes -> Provider inspects reason & resubmits -> Admin publishes
    await signInFromAuthPage(page, "en", "Nadia Farouk");
    await page.goto(`/en/admin/moderation/${createdServiceId}`);
    await page.locator("#moderation-decision-note").fill("Clarify radiator cap check in description.");
    await page.getByRole("button", { name: "Request Changes" }).click();
    await expect(page.getByText("Revision returned with feedback")).toBeVisible();

    await signInFromAuthPage(page, "en", "Eng. Rami Saber");
    await page.goto(`/en/provider/services/${createdServiceId}/review`);
    await expect(page.getByText("Clarify radiator cap check in description.").first()).toBeVisible();
    await page.locator("#resubmit-desc-en").fill("Pressure test, radiator cap verification, and OBD coolant sensor sweep.");
    await page.getByRole("button", { name: "Resubmit Revision for Review" }).click();
    await expect(page.getByText("Pending Review").first()).toBeVisible();

    await signInFromAuthPage(page, "en", "Nadia Farouk");
    await page.goto(`/en/admin/moderation/${createdServiceId}`);
    await page.getByRole("button", { name: "Approve & Publish" }).click();
    await expect(page.getByText("Published").first()).toBeVisible();

    // 5. Driver finds approved service AND confirms Delta's returned 999 EGP revision did NOT leak over live 450 EGP
    await signInFromAuthPage(page, "en", "Karim Mansour");
    await page.goto("/en/driver/workshops");
    await page.getByRole("button", { name: "Packages", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Maadi Cooling Check" }),
    ).toBeVisible();
    await expect(page.getByText("450 EGP").filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText("999 EGP")).toHaveCount(0);

    // 6. Provider updates published service -> Driver still sees 600 EGP while v3 pending -> Admin publishes 720 EGP -> Withdraw hides listing
    await signInFromAuthPage(page, "en", "Eng. Rami Saber");
    await page.goto(`/en/provider/services/${createdServiceId}/edit`);
    await page.locator("#service-price-egp").fill("720");
    await page.getByRole("button", { name: "Submit for Review" }).click();
    await page.waitForURL(new RegExp(`/en/provider/services/${createdServiceId}/review`));

    await signInFromAuthPage(page, "en", "Karim Mansour");
    await page.goto(`/en/driver/workshops/${createdServiceId}`);
    await expect(page.getByText("600 EGP").filter({ visible: true }).first()).toBeVisible();

    await signInFromAuthPage(page, "en", "Nadia Farouk");
    await page.goto(`/en/admin/moderation/${createdServiceId}`);
    await expect(page.getByText("600 EGP").filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText("720 EGP").filter({ visible: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Approve & Publish" }).click();
    await expect(page.getByText("Service approved & published")).toBeVisible();

    await signInFromAuthPage(page, "en", "Karim Mansour");
    await page.goto(`/en/driver/workshops/${createdServiceId}`);
    await expect(page.getByText("720 EGP").filter({ visible: true }).first()).toBeVisible();

    // Admin withdraws listing -> Driver can neither find in directory nor open detail link
    await signInFromAuthPage(page, "en", "Nadia Farouk");
    await page.goto(`/en/admin/moderation/${createdServiceId}`);
    await page.locator("#moderation-decision-note").fill("Withdrawn during quality audit.");
    await page.getByRole("button", { name: "Withdraw Published Service" }).click();
    await page.getByRole("dialog").getByRole("button", { name: /Withdraw|Confirm/i }).click();
    await expect(page.getByText("Service withdrawn from directory")).toBeVisible();

    await signInFromAuthPage(page, "en", "Karim Mansour");
    await page.goto("/en/driver/workshops");
    await page.getByRole("button", { name: "Packages", exact: true }).click();
    await expect(page.getByText("Maadi Cooling Check")).toHaveCount(0);
    await page.goto(`/en/driver/workshops/${createdServiceId}`);
    await expect(page.getByText("Service Not Available")).toBeVisible();

    // 7. Admin audit, ?from= filter preservation, Owner governance & Owner-only boundaries
    await signInFromAuthPage(page, "en", "Nadia Farouk");
    await page.goto("/en/admin/settings");
    await expect(page.getByText(/Owner-only switches are displayed read-only/i)).toBeVisible();

    await page.goto("/en/admin/providers");
    await page.getByPlaceholder(/Search/i).fill("Delta");
    await page.locator("a[href*='/admin/providers/prv_prof_delta']").first().click();
    await page.waitForURL(/\/en\/admin\/providers\/prv_prof_delta\?from=/);
    const deltaDetailUrl = page.url();

    // Provider suspend & reactivate hides then restores approved listing cleanly
    await page.getByRole("button", { name: "Suspend Provider" }).click();
    await page.locator("#provider-suspension-reason").fill("Acceptance compliance check.");
    await page.getByRole("dialog").getByRole("button", { name: "Suspend Provider" }).click();
    await expect(page.getByText("Suspended").first()).toBeVisible();

    await signInFromAuthPage(page, "en", "Karim Mansour");
    await page.goto("/en/driver/workshops");
    await page.getByRole("button", { name: "Packages", exact: true }).click();
    await expect(page.getByText("Delta Precision Auto Care")).toHaveCount(0);

    await signInFromAuthPage(page, "en", "Nadia Farouk");
    await page.goto(deltaDetailUrl);
    await page.getByRole("button", { name: "Reactivate Provider" }).click();
    await page.locator("#provider-suspension-reason").fill("Acceptance compliance cleared.");
    await page.getByRole("dialog").getByRole("button", { name: "Reactivate Provider" }).click();
    await expect(page.getByText("Active").first()).toBeVisible();

    await page.getByRole("link", { name: /Back to List/i }).click();
    await expect(page.getByPlaceholder(/Search/i)).toHaveValue("Delta");

    await page.goto("/en/admin/audit");
    await expect(
      page.getByText(/Withdrew published service "Maadi Cooling Check"/i).first(),
    ).toBeVisible();

    // Owner updates governance settings cleanly & respects last-Owner guard
    await signInFromAuthPage(page, "en", "Tarek El-Masry");
    await page.goto("/en/admin/governance");
    await expect(page.getByText(/Owner Governance/i).first()).toBeVisible();
    const tarekRow = page.locator("tr", { hasText: "Tarek El-Masry" });
    await expect(tarekRow.locator("button[role='combobox']")).toBeDisabled();

    assertCleanHealth(health);
  });

  test("9, 10 & 11. EN/AR responsive phone+desktop overflow, preferences reload, AI Chat context & retry, Map & PWA", async ({
    page,
  }) => {
    const health = attachHealthMonitor(page);
    await clearAndResetToCleanSeed(page);
    await signInFromAuthPage(page, "en", "Karim Mansour");
    await page.waitForURL("**/en/driver");

    // 10. AI Chat from Scan Detail & direct nav
    await page.goto("/en/driver/scans/scn_drv1_1");
    await page.getByRole("link", { name: "Ask AI About This Scan" }).click();
    await page.waitForURL(/\/en\/driver\/assistant\?scanId=scn_drv1_1/);
    await expect(page.getByRole("heading", { name: "VEYRO AI Assistant" })).toBeVisible();
    await expect(page.getByText(/P0300/).first()).toBeVisible();

    await page.getByPlaceholder("Type a message...").fill("What should I check first?");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText(/Demo Guidance/i).last()).toBeVisible();

    await page.goto("/en/driver/workshops");
    await page.getByRole("button", { name: "Packages", exact: true }).click();
    await page.getByPlaceholder(/Search for mechanics or workshops/i).fill("Delta");
    await expect(page.getByText("Delta Precision Auto Care").filter({ visible: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Map", exact: true }).click();
    await expect(page.getByRole("region", { name: /interactive pin map/i })).toBeVisible();

    // 9. Preferences & locale survival across reload
    await page.goto("/en/driver/account?section=appearance");
    await page.locator("#pref-distance").click();
    await page.getByRole("option", { name: "mi", exact: true }).click();
    await page.getByRole("button", { name: /Save Preferences/i }).click();
    await expect(page.getByText(/Preferences saved/i).first()).toBeVisible();
    await page.reload();
    await expect(page.locator("#pref-distance")).toHaveText("mi");

    // Check Phone (375x812) and Desktop (1440x900) horizontal overflow & mobile drawer in EN and AR
    const routesToCheck = [
      "/en",
      "/ar",
      "/en/auth",
      "/ar/auth",
      "/en/driver",
      "/ar/driver",
      "/en/driver/scans",
      "/ar/driver/scans",
      "/en/driver/maintenance",
      "/ar/driver/maintenance",
      "/en/driver/workshops",
      "/ar/driver/workshops",
      "/en/driver/assistant?scanId=scn_drv1_1",
      "/ar/driver/assistant?scanId=scn_drv1_1",
    ];

    for (const vp of [
      { width: 375, height: 812, label: "phone" },
      { width: 1440, height: 900, label: "desktop" },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of routesToCheck) {
        await page.goto(route);
        await assertNoHorizontalOverflow(page, `${vp.label}:${route}`);
      }
    }

    // Verify Arabic bottom navigation and validation survive reload
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/ar/driver");
    await expect(page.getByRole("navigation", { name: "التنقل السفلي" }).filter({ visible: true }).first()).toBeVisible();

    // Verify Arabic form validation error & RTL direction persistence across reload
    await page.goto("/ar/driver/vehicles/new");
    await page.locator("#veh-make").fill("ك");
    await page.getByRole("button", { name: /إضافة للمرآب/i }).click();
    await expect(page.locator("[role='alert']").first()).toBeVisible();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

    // Verify PWA endpoints live responses
    for (const asset of ["/manifest.webmanifest", "/sw.js", "/offline.html"]) {
      const res = await page.request.get(asset);
      expect(res.status(), `PWA asset ${asset}`).toBe(200);
    }

    // Verify intentional 404 route behaves safely
    health.allowed404Urls.add("/en/nonexistent-check");
    const r404 = await page.goto("/en/nonexistent-check");
    expect(r404?.status()).toBe(404);
    await expect(page.getByText("404")).toBeVisible();

    assertCleanHealth(health);
  });
});
