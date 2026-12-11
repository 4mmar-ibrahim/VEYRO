import { expect, Page, test } from "@playwright/test";

const RUN_API_E2E = process.env.VEYRO_RUN_API_E2E === "1";
const DEV_PASSWORD = process.env.DEV_SEED_PASSWORD ?? "VeyroDev!2026";

async function signOutCurrent(page: Page) {
  const signOutBtn = page.locator("button:visible", {
    hasText: /Log out|Sign Out/i,
  });
  if ((await signOutBtn.count()) === 0) {
    await page.goto("/en/driver/account");
  }
  await page
    .locator("button:visible", { hasText: /Log out|Sign Out/i })
    .first()
    .click();
  await page.waitForURL(/\/en\/(auth|admin\/login)\?signedOut=1/);
}

async function signInUser(
  page: Page,
  email: string,
  password: string,
  nextPath: string,
) {
  await page.goto(`/en/auth?next=${encodeURIComponent(nextPath)}`);
  await page.getByPlaceholder("name@example.com").fill(email);
  await page.getByPlaceholder("Enter password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL(`**${nextPath}`, { timeout: 15000 });
}

async function signInAdmin(page: Page, email: string, nextPath: string) {
  await page.goto(`/en/admin/login?next=${encodeURIComponent(nextPath)}`);
  await page.getByPlaceholder("staff@veyro.admin").fill(email);
  await page.getByPlaceholder("Enter password").fill(DEV_PASSWORD);
  await page.getByRole("button", { name: "Sign in to Admin Portal" }).click();
  await page.waitForURL(`**${nextPath}`, { timeout: 15000 });
}

test.describe("Stage 4 & Final Acceptance End-to-End Browser Journey (API Mode + PostgreSQL)", () => {
  test.skip(
    !RUN_API_E2E,
    "Set VEYRO_RUN_API_E2E=1 when running Next.js in NEXT_PUBLIC_VEYRO_DATA_SOURCE=api against live NestJS + PostgreSQL.",
  );

  test("Full lifecycle: Provider registers & applies -> Admin approves -> Provider submits -> Admin requests changes -> Provider resubmits -> Admin publishes -> Driver discovers on List & Map -> Revision v3 isolation -> Withdrawal -> AR error & deep refresh", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const suffix = Date.now();
    const provEmail = `e2e.s4.prov.${suffix}@veyro.demo`;
    const workshopEn = `Atlas OBD Lab ${suffix}`;
    const workshopAr = `مختبر أطلس ${suffix}`;
    const serviceEn = `Full Hybrid Inverter Scan ${suffix}`;
    const serviceAr = `فحص شامل لانفرتر الهايبرد ${suffix}`;

    // 1. Register a fresh Provider onboarding application in browser
    await page.goto("/en/auth?mode=register");
    await page.getByRole("button", { name: "Provider", exact: true }).click();
    await page.getByPlaceholder("Full Name").fill(`Hossam Provider ${suffix}`);
    await page.getByPlaceholder("Email").fill(provEmail);
    await page.getByPlaceholder("Password (min 8 chars)").fill("Stage4Prov!2026");
    await page.getByPlaceholder("Workshop Name (English)").fill(workshopEn);
    await page.getByPlaceholder("Workshop Name (Arabic)").fill(workshopAr);
    await page.getByPlaceholder("Workshop Address").fill("Maadi Autostrad 19");
    await page
      .getByPlaceholder("Commercial Reg (e.g. CR-CAI-9001)")
      .fill(`CR-E2E-${suffix}`);
    await page
      .getByPlaceholder("Diagnostic capabilities")
      .fill("Full CAN bus and hybrid inverter diagnostics");
    await page.getByRole("button", { name: "Register" }).click();
    await page.waitForURL("**/en/provider");

    await expect(
      page.getByRole("heading", { name: workshopEn }),
    ).toBeVisible();
    await expect(page.getByText("Submitted").first()).toBeVisible();

    // Unapproved provider cannot submit a service for review
    await page.goto("/en/provider/services/new");
    await expect(
      page.getByRole("button", { name: "Submit for Review" }),
    ).toBeDisabled();

    // 2. Sign out Provider, sign in as Admin (Nadia), and approve Provider onboarding
    await signOutCurrent(page);
    await signInAdmin(page, "nadia@veyro.admin", "/en/admin/applications");

    const appRow = page
      .locator("tr, article")
      .filter({ hasText: workshopEn })
      .first();
    await expect(appRow).toBeVisible({ timeout: 10000 });
    await appRow.getByRole("link", { name: "Inspect" }).click();
    await page.waitForURL("**/en/admin/applications/**");

    await page
      .locator("#application-reviewer-feedback")
      .fill("Bays and commercial registration verified.");
    await page.getByRole("button", { name: "Approve Application" }).click();
    await expect(page.getByText("Approved").first()).toBeVisible({
      timeout: 10000,
    });

    // 3. Approved Provider signs in, creates & submits v1 service
    await signOutCurrent(page);
    await signInUser(page, provEmail, "Stage4Prov!2026", "/en/provider/services/new");

    await page.locator("#service-category").click();
    await page.getByRole("option").first().click();
    await page.locator("#service-title-en").fill(serviceEn);
    await page.locator("#service-title-ar").fill(serviceAr);
    await page
      .locator("#service-desc-en")
      .fill("Initial ECU and battery pack scan");
    await page
      .locator("#service-desc-ar")
      .fill("فحص مبدئي لوحدة التحكم والبطارية");
    await page.locator("#service-price-egp").fill("680");
    await page.locator("#service-estimated-minutes").fill("45");

    await page.getByRole("button", { name: "Submit for Review" }).click();
    await page.waitForURL(/\/en\/provider\/services\/([^/]+)\/review/, {
      timeout: 15000,
    });
    const serviceMatch = page
      .url()
      .match(/\/en\/provider\/services\/([^/]+)\/review/);
    const serviceId = serviceMatch?.[1] ?? "";
    expect(serviceId.length).toBeGreaterThan(5);

    // 4. Admin requests changes with feedback note
    await signOutCurrent(page);
    await signInAdmin(
      page,
      "nadia@veyro.admin",
      `/en/admin/moderation/${serviceId}`,
    );

    await page
      .locator("#moderation-decision-note")
      .fill("Clarify warranty period in service description.");
    await page.getByRole("button", { name: "Request Changes" }).click();
    await expect(page.getByText("Changes Requested").first()).toBeVisible({
      timeout: 10000,
    });

    // 5. Provider resubmits v2 (720 EGP), Admin publishes v2
    await signOutCurrent(page);
    await signInUser(
      page,
      provEmail,
      "Stage4Prov!2026",
      `/en/provider/services/${serviceId}/edit`,
    );

    await page
      .locator("#service-desc-en")
      .fill("Full ECU and battery pack scan with 6-month written warranty.");
    await page.locator("#service-price-egp").fill("720");
    await page.getByRole("button", { name: "Submit for Review" }).click();
    await page.waitForURL(`**/en/provider/services/${serviceId}/review`, {
      timeout: 15000,
    });

    await signOutCurrent(page);
    await signInAdmin(
      page,
      "nadia@veyro.admin",
      `/en/admin/moderation/${serviceId}`,
    );

    await page
      .locator("#moderation-decision-note")
      .fill("Warranty clarified; approved to publish v2.");
    await page.getByRole("button", { name: "Approve & Publish" }).click();
    await expect(page.getByText("Published").first()).toBeVisible({
      timeout: 10000,
    });

    // Refresh deep route in Admin to confirm PostgreSQL persistence
    await page.reload();
    await expect(page.getByText("720 EGP").filter({ visible: true }).first()).toBeVisible();

    // 6. Driver discovers published v2 in Directory (Search + Map + Detail View)
    await signOutCurrent(page);
    await signInUser(
      page,
      "karim@veyro.demo",
      DEV_PASSWORD,
      "/en/driver/workshops",
    );

    await page.getByPlaceholder(/Search by service/i).fill(serviceEn);
    await expect(page.getByText("720 EGP").filter({ visible: true }).first()).toBeVisible({
      timeout: 10000,
    });
    await page.getByRole("button", { name: "Map" }).click();
    await expect(page.getByText(workshopEn).first()).toBeVisible();

    await page.goto(`/en/driver/workshops/${serviceId}`);
    await expect(page.getByText("720 EGP").filter({ visible: true }).first()).toBeVisible();
    await page.reload();
    await expect(page.getByText(serviceEn).first()).toBeVisible();

    // 7. Provider submits edit revision v3 (990 EGP), then Driver STILL sees v2 (720 EGP) until v3 is approved
    await signOutCurrent(page);
    await signInUser(
      page,
      provEmail,
      "Stage4Prov!2026",
      `/en/provider/services/${serviceId}/edit`,
    );

    await page.locator("#service-price-egp").fill("990");
    await page.getByRole("button", { name: "Submit for Review" }).click();
    await page.waitForURL(`**/en/provider/services/${serviceId}/review`, {
      timeout: 15000,
    });

    await signOutCurrent(page);
    await signInUser(
      page,
      "karim@veyro.demo",
      DEV_PASSWORD,
      `/en/driver/workshops/${serviceId}`,
    );
    await expect(page.getByText("720 EGP").filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText("990 EGP")).toHaveCount(0);

    // 8. Admin approves v3 -> Driver verifies 990 EGP -> Admin withdraws listing -> Driver sees 404 Not Found
    await signOutCurrent(page);
    await signInAdmin(
      page,
      "nadia@veyro.admin",
      `/en/admin/moderation/${serviceId}`,
    );

    await page
      .locator("#moderation-decision-note")
      .fill("Approved revision v3 pricing update.");
    await page.getByRole("button", { name: "Approve & Publish" }).click();
    await expect(page.getByText("990 EGP").filter({ visible: true }).first()).toBeVisible({
      timeout: 10000,
    });

    await signOutCurrent(page);
    await signInUser(
      page,
      "karim@veyro.demo",
      DEV_PASSWORD,
      `/en/driver/workshops/${serviceId}`,
    );
    await expect(page.getByText("990 EGP").filter({ visible: true }).first()).toBeVisible();

    await signOutCurrent(page);
    await signInAdmin(
      page,
      "nadia@veyro.admin",
      `/en/admin/moderation/${serviceId}`,
    );
    await page
      .locator("#moderation-decision-note")
      .fill("Seasonal takedown requested for acceptance verification.");
    await page
      .getByRole("button", { name: "Withdraw Published Service" })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Withdraw Published Service" })
      .click();
    await expect(page.getByText("Unpublished").first()).toBeVisible({
      timeout: 10000,
    });

    await signOutCurrent(page);
    await signInUser(
      page,
      "karim@veyro.demo",
      DEV_PASSWORD,
      `/en/driver/workshops/${serviceId}`,
    );
    await expect(
      page
        .getByText(/Service Not Available|not available|not found|غير موجود/i)
        .first(),
    ).toBeVisible({ timeout: 10000 });

    // 9. Arabic invalid login error feedback check
    await signOutCurrent(page);
    await page.goto("/ar/auth");
    await page.getByPlaceholder("name@example.com").fill("karim@veyro.demo");
    await page.getByPlaceholder("أدخل كلمة المرور").fill("WrongPass123!");
    await page.getByRole("button", { name: "تسجيل الدخول" }).click();
    await expect(
      page.getByText(/بيانات الدخول غير صحيحة|غير صالحة|غير صحيحة/i).first(),
    ).toBeVisible({ timeout: 10000 });
  });

  test("Shows explicit localized error state when API backend is unavailable in API mode", async ({
    page,
  }) => {
    await signInUser(page, "karim@veyro.demo", DEV_PASSWORD, "/en/driver");
    await page.route("**/api/v1/public/services**", (route) => route.abort());
    await page.goto("/en/driver/workshops");
    await expect(
      page.getByRole("button", { name: /Retry/i }).first(),
    ).toBeVisible({ timeout: 10000 });
  });
});
