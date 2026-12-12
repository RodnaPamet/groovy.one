import { chromium, expect, type FullConfig, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { dirname } from "node:path";
import { randomBytes } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { totp } from "../../src/server/credentials";

export async function registerOwner(
  page: Page,
  storageState: string,
  agency?: { name: string; firstClient: string; email: string },
) {
  // Use the operator CLI so the browser never needs a special auth path.
  const output = execFileSync(
    process.execPath,
    ["--import", "tsx", "scripts/setup.mts", ...(agency ? ["--agency"] : [])],
    {
      env: { ...process.env, GROOVY_DATA_DIR: dirname(storageState) },
      encoding: "utf8",
    },
  );
  const code = output
    .split(/\r?\n/)
    .find((line) => /^[A-Za-z0-9_-]{43}$/.test(line));
  if (!code) throw Error("The local setup CLI did not issue a code.");
  expect((await page.request.get("/api/session")).status()).toBe(401);
  await page.goto("/");
  await page
    .getByRole("button", { name: "Use a setup or invitation code" })
    .click();
  await page.getByLabel("Setup or invitation code").fill(code);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Email").fill(agency?.email ?? "owner@example.test");
  await page
    .getByLabel("New password")
    .fill(randomBytes(32).toString("base64url"));
  // A real installation starts blank. The original CRM journeys explicitly
  // opt in to the two synthetic workspaces used by this disposable run.
  const samples = page.getByRole("checkbox", {
    name: "Include sample clients",
    exact: true,
  });

  await expect(page.getByLabel("Agency name")).toBeVisible();
  await expect(page.getByLabel("Client name")).toBeVisible();
  if (agency) {
    await expect(samples).toHaveCount(0);
    await page.getByLabel("Agency name").fill(agency.name);
    await page.getByLabel("Client name").fill(agency.firstClient);
  } else {
    await expect(samples).not.toBeChecked();
    await samples.check();
  }
  const secret = await page.getByTestId("authenticator-secret").innerText();
  await page
    .getByLabel("Authenticator code")
    .fill(totp(secret, Math.floor(Date.now() / 30_000)));
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { name: "Sales overview" }),
  ).toBeVisible({ timeout: 30_000 });
  expect((await page.request.get("/api/session")).status()).toBe(200);
}

// Register once against the run's disposable database. Each test receives a
// new browser context, sharing only the owner's session cookie.
export default async function setup(config: FullConfig) {
  const { baseURL, storageState, launchOptions } = config.projects[0].use;
  if (!baseURL || typeof storageState !== "string") {
    throw new Error("Missing isolated Playwright session configuration.");
  }
  const browser = await chromium.launch(launchOptions);
  try {
    const page = await browser.newPage({ baseURL });
    await registerOwner(page, storageState);
    expect(await page.pageErrors()).toEqual([]);
    const cookies = (await page.context().cookies()).filter(
      (cookie) => cookie.name === "groovy_session",
    );
    expect(cookies).toHaveLength(1);
    expect(cookies[0].httpOnly).toBe(true);
    expect(cookies[0].sameSite).toBe("Strict");
    await writeFile(storageState, JSON.stringify({ cookies, origins: [] }), {
      mode: 0o600,
      flag: "wx",
    });
  } finally {
    await browser.close();
  }
  return async () => unlink(storageState);
}
