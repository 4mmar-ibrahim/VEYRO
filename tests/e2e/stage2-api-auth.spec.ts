import { expect, test } from "@playwright/test";

const RUN_API_E2E = process.env.VEYRO_RUN_API_E2E === "1";
const DEV_PASSWORD = process.env.DEV_SEED_PASSWORD || "VeyroDev!2026";

test.describe("Stage 2 Real Auth & Account Flows (API Mode)", () => {
  test.skip(
    !RUN_API_E2E,
    "Set VEYRO_RUN_API_E2E=1 when running Next.js in NEXT_PUBLIC_VEYRO_DATA_SOURCE=api against live NestJS + PostgreSQL.",
  );

  test("enforces deep links, credentials, suspension, role access, profile sync, session expiration/revocation, and recovery state", async ({
    page,
  }) => {
    // 1. Deep-link redirect when unauthenticated
    await page.goto("/en/driver/account");
    await page.waitForURL("**/en/auth?next=%2Fen%2Fdriver%2Faccount");

    // Verify demo shortcuts are hidden in API mode & recovery reflects unavailable delivery channel
    await expect(page.getByText("Quick Demo Login")).toHaveCount(0);
    await page.getByRole("button", { name: "Forgot Password?" }).click();
    await expect(
      page.getByRole("status").getByText(/no (email or SMS delivery provider|delivery channel) is configured/i),
    ).toBeVisible();
    await page.getByRole("button", { name: "Back to Sign In" }).click();

    // 2. Invalid credentials error
    await page.getByPlaceholder("name@example.com").fill("karim@veyro.demo");
    await page.getByPlaceholder("Enter password").fill("WrongPass999!");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: /Invalid email\/handle or password/i })
        .first(),
    ).toBeVisible();

    // 3. Suspended account blocked at sign-in
    await page
      .getByPlaceholder("name@example.com")
      .fill("suspended@veyro.demo");
    await page.getByPlaceholder("Enter password").fill(DEV_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /suspended/i }).first(),
    ).toBeVisible();

    // 4. Register new Driver & honor ?next=/en/driver/account deep link
    const regEmail = `e2e.driver.${Date.now()}@veyro.demo`;
    await page.getByRole("button", { name: "Sign Up" }).click();
    await page.getByPlaceholder("Full Name").fill("Hossam Driver");
    await page.getByPlaceholder("Email").fill(regEmail);
    await page.getByPlaceholder("Password (min 8 chars)").fill("DriverPass!2026");
    await page.getByRole("button", { name: "Register" }).click();
    await page.waitForURL("**/en/driver/account");

    await expect(
      page.getByRole("heading", { name: "Hossam Driver" }),
    ).toBeVisible();

    // Reload restores real session via GET /auth/me + HttpOnly cookie
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Hossam Driver" }),
    ).toBeVisible();

    // Edit profile persists through PATCH /auth/me across reload
    await page.getByRole("button", { name: "Edit profile", exact: true }).click();
    await page.getByRole("dialog").locator("input").first().fill("Hossam Edited");
    await page.getByRole("button", { name: /Save/i }).click();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Hossam Edited" }),
    ).toBeVisible();

    // 5. Wrong-role access denied for Driver on Provider and Admin routes
    await page.goto("/en/provider");
    await expect(
      page.getByRole("heading", { name: "Access Denied for This Route" }),
    ).toBeVisible();
    await expect(page.getByText("Switch Demo Account")).toHaveCount(0);

    await page.goto("/en/admin");
    await expect(
      page.getByRole("heading", { name: "Access Denied for This Route" }),
    ).toBeVisible();

    // 6. Expired/revoked session token triggers visible session-expired redirect banner
    await page.context().addCookies([
      {
        name: "veyro_access_token",
        value: "revoked.invalid.token",
        domain: "127.0.0.1",
        path: "/",
      },
      {
        name: "veyro_refresh_token",
        value: "revoked.invalid.refresh",
        domain: "127.0.0.1",
        path: "/",
      },
    ]);
    await page.goto("/en/driver/account");
    await page.waitForURL("**/en/auth?next=%2Fen%2Fdriver%2Faccount&reason=expired");
    await expect(
      page.getByRole("alert").filter({ hasText: /expired|revoked/i }).first(),
    ).toBeVisible();

    // Sign back in cleanly as registered driver then verify Sign Out
    await page.getByPlaceholder("name@example.com").fill(regEmail);
    await page.getByPlaceholder("Enter password").fill("DriverPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/en/driver/account");
    await page
      .getByRole("button", { name: /Log out|Sign Out/i })
      .first()
      .click();
    await page.waitForURL("**/en/auth?signedOut=1");
    await page.goto("/en/driver");
    await page.waitForURL("**/en/auth?next=%2Fen%2Fdriver");

    // 7. Unapproved Provider (west@veyro.demo -> submitted) signs in cleanly
    await page.getByPlaceholder("name@example.com").fill("west@veyro.demo");
    await page.getByPlaceholder("Enter password").fill(DEV_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/en/provider");
    await expect(
      page.getByRole("heading", { name: "West Axis Diagnostic Hub" }),
    ).toBeVisible();
    await expect(page.getByText("Submitted")).toBeVisible();
    await page
      .getByRole("button", { name: /Log out|Sign Out/i })
      .first()
      .click();
    await page.waitForURL("**/en/auth?signedOut=1");

    // 8. Admin sign in & Owner-only governance denial
    await page.goto("/en/admin/governance");
    await page.waitForURL("**/en/admin/login?next=%2Fen%2Fadmin%2Fgovernance");
    await expect(page.getByText("Staff Demo Accounts")).toHaveCount(0);

    await page.getByPlaceholder("staff@veyro.admin").fill("nadia@veyro.admin");
    await page.getByPlaceholder("Enter password").fill(DEV_PASSWORD);
    await page.getByRole("button", { name: "Sign in to Admin Portal" }).click();
    await page.waitForURL("**/en/admin/governance");
    await expect(
      page.getByRole("heading", { name: "Access Denied for This Route" }),
    ).toBeVisible();

    // 9. Sign out Admin, sign in as Owner, verify deep link into /en/admin/governance succeeds
    await page
      .getByRole("button", { name: /Log out|Sign Out/i })
      .first()
      .click();
    await page.waitForURL("**/en/admin/login?signedOut=1");
    await page.getByPlaceholder("staff@veyro.admin").fill("tarek@veyro.admin");
    await page.getByPlaceholder("Enter password").fill(DEV_PASSWORD);
    await page.getByRole("button", { name: "Sign in to Admin Portal" }).click();
    await page.waitForURL("**/en/admin");
    await page.goto("/en/admin/governance");
    await expect(page.getByRole("heading", { name: /Owner Governance/i }).first()).toBeVisible();
  });
});
