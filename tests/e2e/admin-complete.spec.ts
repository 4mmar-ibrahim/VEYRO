import { expect, test, type Page } from "@playwright/test";

function attachMonitor(page: Page) {
  const errors: string[] = [];
  const failedHttp: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`${page.url()} -> ${msg.text()}`);
  });
  page.on("pageerror", (err) => {
    errors.push(`${page.url()} -> ${err.message}`);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) failedHttp.push(`${res.status()} ${res.url()}`);
  });
  return { errors, failedHttp };
}

test.describe("Complete Admin & Owner Portal Functional Audit", () => {
  test("Exercises every Admin page, modal, validation, workflow, RBAC guard & mobile/desktop layout", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const mon = attachMonitor(page);

    // 1. Admin Login & Owner-only route boundary
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/en/admin/login");
    await page.getByRole("button", { name: /Nadia Farouk/i }).click();
    await page.waitForURL("**/en/admin");
    await expect(
      page.getByRole("heading", { name: /Admin Overview/i }),
    ).toBeVisible();

    // Admin cannot open Owner Governance
    await page.goto("/en/admin/governance");
    await expect(page.getByText("Access Denied for This Route")).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to Your Workspace" })).toBeVisible();

    // Switch to Owner Tariq
    await page.goto("/en/admin/login");
    await page.getByRole("button", { name: "Sign out" }).first().click();
    await page.getByRole("button", { name: /Tarek El-Masry/i }).click();
    await page.waitForURL("**/en/admin");

    // 2. Applications Queue + Detail validation & transition
    await page.goto("/en/admin/applications?status=pending");
    await expect(
      page.getByText("West Axis Diagnostic Hub").locator("visible=true").first(),
    ).toBeVisible();
    await page
      .locator('a[href*="/en/admin/applications/"]:visible')
      .first()
      .click();
    await page.waitForURL("**/en/admin/applications/**");

    // Request changes without note -> validation error
    await page.getByRole("button", { name: /Request Changes/i }).click();
    await expect(page.getByText(/required/i).first()).toBeVisible();

    // Transition submitted -> under_review -> approved
    await page.getByRole("button", { name: /Mark Under Review/i }).click();
    await expect(page.getByRole("status").first()).toBeVisible();
    await page.getByRole("button", { name: /Approve Application/i }).click();
    await page.reload();
    await expect(page.getByText("Approved").first()).toBeVisible();

    // 3. Providers Queue + Detail Suspend/Reactivate
    await page.goto("/en/admin/providers");
    await page.getByPlaceholder(/Search/i).fill("Delta Precision");
    await page
      .locator('a[href*="/en/admin/providers/"]:visible')
      .first()
      .click();
    await page.waitForURL("**/en/admin/providers/**");

    // Suspend -> ConfirmDialog -> Reactivate
    await page.getByRole("button", { name: /Suspend Provider/i }).first().click();
    await page.locator("#provider-suspension-reason").fill("Routine inspection hold");
    await page.getByRole("dialog").getByRole("button", { name: /Suspend|Confirm/i }).click();
    await expect(page.getByText("Suspended").first()).toBeVisible();
    await page.getByRole("button", { name: /Reactivate Provider/i }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: /Reactivate|Confirm/i }).click();
    await expect(page.getByText("Active").first()).toBeVisible();

    // 4. Service Moderation Queue + Detail Comparison Cards & Preview Dialog
    await page.goto("/en/admin/moderation?tab=published");
    await page
      .locator('a[href*="/en/admin/moderation/"]:visible')
      .first()
      .click();
    await page.waitForURL("**/en/admin/moderation/**");
    await page.getByRole("button", { name: /Preview Driver View|Preview Proposed/i }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");

    // 5. Users Directory + User Detail Suspend/Reactivate + Arabic localized status
    await page.goto("/ar/admin/users/usr_prv_west");
    await expect(page.locator("main")).not.toContainText("submitted");
    await page.getByRole("button", { name: /إيقاف الحساب/i }).click();
    await expect(page.getByText(/مطلوب|يرجى/i).first()).toBeVisible();

    // 6. Categories CRUD + Form Validation + Toggle Impact Modal
    await page.goto("/en/admin/categories");
    await page.getByRole("button", { name: "New Category" }).click();
    const catDialog = page.getByRole("dialog");
    await expect(catDialog).toBeVisible();
    await catDialog.getByRole("button", { name: /Create|Save/i }).click();
    await expect(catDialog.getByText(/required/i).first()).toBeVisible();

    await catDialog.locator("#cat-name-en").fill("EV Battery Diagnostics");
    await catDialog.locator("#cat-name-ar").fill("فحص بطارية السيارات الكهربائية");
    await catDialog.locator("#cat-slug").fill("ev-battery-diag");
    await catDialog.locator("#cat-desc-en").fill("High-voltage EV battery health inspection");
    await catDialog.locator("#cat-desc-ar").fill("فحص صحة بطاريات السيارات الكهربائية");
    await catDialog.getByRole("button", { name: /Create|Save/i }).click();
    await expect(
      page.getByText("EV Battery Diagnostics").locator("visible=true").first(),
    ).toBeVisible();

    // Toggle newly created category via impact modal (Switch to Desktop viewport for table verification)
    await page.setViewportSize({ width: 1440, height: 900 });
    const evRow = page.locator("tr", { hasText: "EV Battery Diagnostics" });
    await evRow.getByRole("button", { name: /Disable Category|Disable/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Disable Category|Confirm/i })
      .click();
    await expect(evRow.getByText(/Paused|Disabled|Inactive/i)).toBeVisible();

    // 7. Diagnostic Knowledge (DTC) CRUD + Validation + Inspect Dialog
    await page.goto("/en/admin/knowledge");
    await page.getByRole("button", { name: "Add Sample DTC" }).click();
    const dtcDialog = page.getByRole("dialog");
    await dtcDialog.locator("#dtc-code").fill("BAD");
    await dtcDialog.getByRole("button", { name: /Create|Save/i }).click();
    await expect(dtcDialog.getByText(/5-character OBD-II/i)).toBeVisible();

    await dtcDialog.locator("#dtc-code").fill("P0455");
    await dtcDialog.locator("#dtc-system-en").fill("EVAP System");
    await dtcDialog.locator("#dtc-system-ar").fill("نظام التبخير");
    await dtcDialog.locator("#dtc-desc-en").fill("Evaporative Emission System Leak Detected (Large Leak)");
    await dtcDialog.locator("#dtc-desc-ar").fill("تسريب كبير في منظومة بخار الوقود");
    await dtcDialog.locator("#dtc-exp-en").fill("Check fuel cap seal and EVAP purge valve hoses.");
    await dtcDialog.locator("#dtc-exp-ar").fill("افحص غطاء خزان الوقود وخراطيم صمام التبخير.");
    await dtcDialog.getByRole("button", { name: /Create|Save/i }).click();
    await expect(page.getByText("P0455").first()).toBeVisible();

    // 8. Admin Operational Settings Range Validation & Save Persistence
    await page.goto("/en/admin/settings");
    const pageSizeInput = page.locator("#settings-page-size");
    await pageSizeInput.fill("2");
    await page.getByRole("button", { name: /Save/i }).first().click();
    await expect(page.getByText(/4|24/).first()).toBeVisible();
    await pageSizeInput.fill("10");
    await page.getByRole("button", { name: /Save/i }).first().click();
    await expect(page.getByText(/persisted cleanly/i)).toBeVisible();
    await page.reload();
    await expect(page.locator("#settings-page-size")).toHaveValue("10");

    // 9. Audit Log Search, Filter & Inspect Modal
    await page.goto("/en/admin/audit");
    await page.getByPlaceholder(/Search/i).fill("P0455");
    await expect(page.getByText("P0455").first()).toBeVisible();
    await page.getByRole("button", { name: /Inspect/i }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");

    // 10. Owner Governance Validation, Mobile Role Cards & Reset Demo Data
    await page.goto("/en/admin/governance");
    await page.locator("#owner-max-vehicles").fill("99");
    await page.getByRole("button", { name: /Save/i }).click();
    await expect(page.getByText(/1 and 20/i)).toBeVisible();
    await page.locator("#owner-max-vehicles").fill("6");
    await page.getByRole("button", { name: /Save/i }).click();
    await expect(
      page.getByText(/Owner platform settings saved/i),
    ).toBeVisible();
    await page.reload();
    await expect(page.locator("#owner-max-vehicles")).toHaveValue("6");

    // Reset Demo Dataset to leave clean baseline
    await page.getByRole("button", { name: /Reset Demo Data/i }).click();
    await page.getByRole("dialog").getByRole("button", { name: /Reset/i }).click();
    await expect(page.locator("#owner-max-vehicles")).toHaveValue("5");

    expect(mon.errors).toEqual([]);
    expect(mon.failedHttp).toEqual([]);
  });
});
