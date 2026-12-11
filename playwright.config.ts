import fs from "node:fs";
import { defineConfig } from "@playwright/test";

const DEFAULT_WINDOWS_CHROME =
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const chromeExecutable =
  process.env.PLAYWRIGHT_CHROME_PATH ||
  (fs.existsSync(DEFAULT_WINDOWS_CHROME) ? DEFAULT_WINDOWS_CHROME : undefined);

const testPort = Number(process.env.VEYRO_TEST_WEB_PORT ?? 3100);
const testOrigin = "http://127.0.0.1:" + testPort;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [["list"]],
  use: {
    baseURL: testOrigin,
    headless: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    launchOptions: {
      ...(chromeExecutable ? { executablePath: chromeExecutable } : {}),
    },
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p " + testPort,
    url: testOrigin + "/en/auth",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
