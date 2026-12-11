import { expect, test } from "@playwright/test";

const RUN_API_E2E = process.env.VEYRO_RUN_API_E2E === "1";

/**
 * Installs a synthetic in-browser Web Bluetooth GATT peripheral for Playwright tests
 * (`navigator.bluetooth`) so `WebBluetoothObdAdapter` runs its real selection,
 * GATT connect, notification streaming, command write, disconnect, and error paths.
 */
function buildMockWebBluetoothInitScript(mode: "happy" | "permission_denied" | "mid_scan_disconnect" | "incomplete_ecu") {
  return `
    (() => {
      const MODE = ${JSON.stringify(mode)};
      const FFF0 = "0000fff0-0000-1000-8000-00805f9b34fb";
      const FFF1 = "0000fff1-0000-1000-8000-00805f9b34fb";
      const FFF2 = "0000fff2-0000-1000-8000-00805f9b34fb";

      const responses = {
        ATZ: ["ELM327 v1.5\\r\\r>"],
        ATE0: ["OK\\r>"],
        ATL0: ["OK\\r>"],
        ATS0: ["OK\\r>"],
        ATH0: ["OK\\r>"],
        ATSP0: ["OK\\r>"],
        ATRV: ["13.9V\\r>"],
        "0100": MODE === "incomplete_ecu" ? ["SEARCHING...\\r", "UNABLE TO CONNECT\\r>"] : ["410080100000\\r>"],
        "010C": ["41 0C 0C ", "D0\\r>"], // 820 rpm
        "0105": ["NO DATA\\r>"], // Unavailable coolant sensor
        "03": ["43020300", "0420\\r>"] // P0300 + P0420
      };

      const valueListeners = new Set();
      const disconnectListeners = new Set();
      let connected = false;

      const rxChar = {
        uuid: FFF1,
        properties: { notify: true },
        value: null,
        async startNotifications() { return rxChar; },
        async stopNotifications() { return rxChar; },
        addEventListener(type, fn) { if (type === "characteristicvaluechanged") valueListeners.add(fn); },
        removeEventListener(type, fn) { if (type === "characteristicvaluechanged") valueListeners.delete(fn); },
      };

      const emitChunk = (str) => {
        const bytes = new TextEncoder().encode(str);
        rxChar.value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        for (const fn of [...valueListeners]) {
          fn({ target: rxChar });
        }
      };

      const dropUnexpected = () => {
        connected = false;
        for (const fn of [...disconnectListeners]) {
          fn({ target: device });
        }
      };

      const txChar = {
        uuid: FFF2,
        properties: { writeWithoutResponse: true, write: true },
        async writeValueWithoutResponse(buf) {
          const text = new TextDecoder().decode(buf).replace(/[\\r\\n\\s]+/g, "").toUpperCase();
          if (MODE === "mid_scan_disconnect" && text === "010C") {
            setTimeout(dropUnexpected, 25);
            return;
          }
          const chunks = responses[text] || ["?\\r>"];
          chunks.forEach((chunk, idx) => {
            setTimeout(() => {
              if (connected) emitChunk(chunk);
            }, 15 * (idx + 1));
          });
        },
      };

      const gatt = {
        get connected() { return connected; },
        async connect() { connected = true; return gatt; },
        disconnect() { connected = false; },
        async getPrimaryService(uuid) {
          if (uuid !== FFF0) throw new Error("Service not found");
          return {
            uuid: FFF0,
            async getCharacteristic(cid) {
              if (cid === FFF1) return rxChar;
              if (cid === FFF2) return txChar;
              throw new Error("Characteristic not found");
            },
          };
        },
      };

      const device = {
        id: "pw-veepeak-ble-1",
        name: "Veepeak OBDCheck BLE+",
        gatt,
        addEventListener(type, fn) { if (type === "gattserverdisconnected") disconnectListeners.add(fn); },
        removeEventListener(type, fn) { if (type === "gattserverdisconnected") disconnectListeners.delete(fn); },
      };

      Object.defineProperty(navigator, "bluetooth", {
        configurable: true,
        value: {
          async requestDevice() {
            if (MODE === "permission_denied") {
              const e = new Error("User denied Bluetooth permission");
              e.name = "NotAllowedError";
              throw e;
            }
            return device;
          },
        },
      });
    })();
  `;
}

async function registerDriverAndVehicle(
  page: import("@playwright/test").Page,
  suffix: string,
) {
  const email = `e2e.stage5.${suffix}.${Date.now()}@veyro.demo`;
  await page.goto("/en/auth?mode=register");
  await page.getByPlaceholder("Full Name").fill(`Stage5 Driver ${suffix}`);
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder("Password (min 8 chars)").fill("Stage5Pass!2026");
  await page.getByRole("button", { name: "Register" }).click();
  await page.waitForURL("**/en/driver");

  await page.goto("/en/driver/vehicles/new");
  await page.locator("#veh-make").fill("Kia");
  await page.locator("#veh-model").fill("Sportage");
  await page.locator("#veh-year").fill("2023");
  await page.locator("#veh-mileage").fill("19000");
  await page.getByRole("button", { name: /Add to Garage/i }).click();
  await page.waitForURL(/\/en\/driver\/vehicles\/(?!new$)[^/?#]+/);
}

test.describe("Stage 5 Live BLE OBD-II Integration (API + Browser Fixture Modes)", () => {
  test.skip(
    !RUN_API_E2E,
    "Set VEYRO_RUN_API_E2E=1 when running Next.js in NEXT_PUBLIC_VEYRO_DATA_SOURCE=api against live NestJS + PostgreSQL.",
  );

  test("handles unsupported browser state and exposes Simulator / Manual alternatives cleanly", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    await context.addInitScript(`
      Object.defineProperty(navigator, "bluetooth", {
        configurable: true,
        value: undefined,
      });
    `);
    const page = await context.newPage();

    await registerDriverAndVehicle(page, "unsup");
    await page.goto("/en/driver/scans");
    await page.getByRole("button", { name: "Tools & Upload" }).click();
    await page.getByRole("button", { name: /Web Bluetooth \(BLE\)/i }).click();

    await expect(page.getByText("Unsupported Browser")).toBeVisible();
    await page.getByRole("button", { name: /Use OBD Simulator/i }).click();
    await expect(
      page.getByRole("heading", { name: "OBD-II Telemetry Simulator" }),
    ).toBeVisible();

    await page.getByRole("button", { name: /Web Bluetooth \(BLE\)/i }).click();
    await page.getByRole("button", { name: /Use Manual \/ File Import/i }).click();
    await expect(
      page.getByRole("heading", { name: "Manual DTC Entry" }),
    ).toBeVisible();

    await context.close();
  });

  test("handles permission denial, mid-scan disconnect, and incomplete ECU without saving partial scans", async ({
    browser,
  }) => {
    // 1. Permission denial
    const deniedCtx = await browser.newContext();
    await deniedCtx.addInitScript(buildMockWebBluetoothInitScript("permission_denied"));
    const deniedPage = await deniedCtx.newPage();
    await registerDriverAndVehicle(deniedPage, "denied");
    await deniedPage.goto("/en/driver/scans");
    await deniedPage.getByRole("button", { name: "Tools & Upload" }).click();
    await deniedPage.getByRole("button", { name: /Web Bluetooth \(BLE\)/i }).click();
    await deniedPage.getByRole("button", { name: /Select Adapter & Connect/i }).click();
    await expect(
      deniedPage.getByRole("alert").filter({ hasText: /Bluetooth permission was denied/i }),
    ).toBeVisible();
    await deniedCtx.close();

    // 2. Mid-scan disconnect -> failed state + 0 scans in history
    const dropCtx = await browser.newContext();
    await dropCtx.addInitScript(buildMockWebBluetoothInitScript("mid_scan_disconnect"));
    const dropPage = await dropCtx.newPage();
    await registerDriverAndVehicle(dropPage, "drop");
    await dropPage.goto("/en/driver/scans");
    await dropPage.getByRole("button", { name: "Tools & Upload" }).click();
    await dropPage.getByRole("button", { name: /Web Bluetooth \(BLE\)/i }).click();
    await dropPage.getByRole("button", { name: /Select Adapter & Connect/i }).click();
    await expect(
      dropPage.getByText("Veepeak OBDCheck BLE+", { exact: true }),
    ).toBeVisible();
    await dropPage.getByRole("button", { name: /Start Read-Only Scan/i }).click();
    await expect(
      dropPage
        .getByRole("alert")
        .filter({ hasText: /disconnected unexpectedly|No incomplete scan was saved/i }),
    ).toBeVisible();
    await expect(dropPage.getByText("No scans recorded yet.")).toBeVisible();
    await dropCtx.close();

    // 3. Incomplete ECU -> error banner + 0 scans in history
    const ecuCtx = await browser.newContext();
    await ecuCtx.addInitScript(buildMockWebBluetoothInitScript("incomplete_ecu"));
    const ecuPage = await ecuCtx.newPage();
    await registerDriverAndVehicle(ecuPage, "ecu");
    await ecuPage.goto("/en/driver/scans");
    await ecuPage.getByRole("button", { name: "Tools & Upload" }).click();
    await ecuPage.getByRole("button", { name: /Web Bluetooth \(BLE\)/i }).click();
    await ecuPage.getByRole("button", { name: /Select Adapter & Connect/i }).click();
    await expect(
      ecuPage.getByText("Veepeak OBDCheck BLE+", { exact: true }),
    ).toBeVisible();
    await ecuPage.getByRole("button", { name: /Start Read-Only Scan/i }).click();
    await expect(
      ecuPage.getByRole("alert").filter({ hasText: /UNABLE TO CONNECT/i }),
    ).toBeVisible();
    await expect(ecuPage.getByText("No scans recorded yet.")).toBeVisible();
    await ecuCtx.close();
  });

  test("completes real-path Web Bluetooth ELM327 read from Veepeak fixture, saves once to PostgreSQL, reloads, and labels unavailable coolant accurately", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    await context.addInitScript(buildMockWebBluetoothInitScript("happy"));
    const page = await context.newPage();

    await registerDriverAndVehicle(page, "happy");
    await page.goto("/en/driver/scans");
    await page.getByRole("button", { name: "Tools & Upload" }).click();
    await page.getByRole("button", { name: /Web Bluetooth \(BLE\)/i }).click();

    await page.getByRole("button", { name: /Select Adapter & Connect/i }).click();
    await expect(
      page.getByText("Veepeak OBDCheck BLE+", { exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: /Start Read-Only Scan/i }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /Live BLE Adapter · 2 DTCs/i }).first(),
    ).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Live Hardware Telemetry (Unsaved)")).toBeVisible();
    await expect(page.getByText("Saved Historical Snapshot")).toBeVisible();

    // Reload browser and reopen saved scan directly from PostgreSQL history
    await page.reload();
    const savedHistoryLink = page
      .getByRole("link", { name: /Veepeak OBDCheck BLE\+.*2 DTCs/i })
      .first();
    await expect(savedHistoryLink).toBeVisible();
    await savedHistoryLink.click();
    await page.waitForURL(/\/en\/driver\/scans\/[^/?#]+/);

    await expect(page.getByText(/Live BLE Adapter/i).first()).toBeVisible();
    await expect(
      page.getByText("Veepeak OBDCheck BLE+", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("820 rpm", { exact: true })).toBeVisible();
    await expect(page.getByText("13.9 V", { exact: true })).toBeVisible();
    await expect(page.getByText("Unavailable", { exact: true })).toBeVisible();
    await expect(page.getByText("P0300")).toBeVisible();
    await expect(page.getByText("P0420")).toBeVisible();

    await context.close();
  });
});
