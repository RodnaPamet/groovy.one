import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseURL = "http://127.0.0.1:3219";
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined);

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 55_000,
  expect: { timeout: 15_000 },
  workers: 1,
  use: {
    baseURL,
    launchOptions: { executablePath },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run start -- --port 3219",
    url: baseURL + "/api/crm",
    timeout: 90_000,
    reuseExistingServer: false,
    env: {
      GROOVY_DATA_DIR: join(tmpdir(), "groovy-e2e-" + randomUUID()),
      GROOVY_DEMO_ORIGIN: baseURL,
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
