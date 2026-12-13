import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Never use an operator's configured root key for a disposable test database.
delete process.env.GROOVY_MASTER_KEY_FILE;
delete process.env.GROOVY_APP_URL;
delete process.env.GROOVY_IDENTITY_URL;
delete process.env.GROOVY_RUNWAY_WORKSPACE;
delete process.env.GROOVY_RUNWAY_SLOT;
delete process.env.RUNWAYML_API_SECRET;

const baseURL = "http://127.0.0.1:3219";
// The runner and Playwright workers each evaluate this config. Keep their
// database and cookie paths stable for this run, even if a worker restarts.
const runId = (process.env.GROOVY_E2E_ID ||= randomUUID());
const directory = join(tmpdir(), "groovy-e2e-" + runId);
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined);

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/setup.ts",
  timeout: 55_000,
  expect: { timeout: 15_000 },
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: [["list"], ["json", { outputFile: "test-results/browser.json" }]],
  use: {
    baseURL,
    storageState: join(directory, "session.json"),
    launchOptions: { executablePath },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run start -- --port 3219",
    url: baseURL,
    timeout: 90_000,
    reuseExistingServer: false,
    env: {
      GROOVY_DATA_DIR: directory,
      GROOVY_DEMO_ORIGIN: baseURL,
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
