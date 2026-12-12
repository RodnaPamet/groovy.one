import { sessionHeaders } from "./session-headers";
import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { newToken, totp } from "../../src/server/credentials";

test.use({ trace: "off", screenshot: "off" });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
test("owner approves support on a phone and revocation clears a separate read-only session", async ({
  page,
  browser,
  baseURL,
}, info) => {
  const directory = dirname(info.project.use.storageState as string);
  const code = execFileSync(
    process.execPath,
    ["--import", "tsx", "scripts/setup.mts", "--support"],
    { env: { ...process.env, GROOVY_DATA_DIR: directory }, encoding: "utf8" },
  ).split("\n")[1];
  const operator = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  const email = "operator-" + randomUUID() + "@example.test";
  try {
    const viewer = await operator.newPage();
    await viewer.goto("/");
    await button(viewer, "Use a setup or invitation code").click();
    await viewer.getByLabel("Setup or invitation code").fill(code);
    await button(viewer, "Continue").click();
    await expect(
      viewer.getByRole("heading", { name: "Set up your support account" }),
    ).toBeVisible();
    await expect(viewer.getByLabel("Agency name")).toHaveCount(0);
    await viewer.getByLabel("Email").fill(email);
    await viewer.getByLabel("New password").fill(newToken());
    const secret = await viewer.getByTestId("authenticator-secret").innerText();
    await viewer
      .getByLabel("Authenticator code")
      .fill(totp(secret, Math.floor(Date.now() / 30000)));
    await button(viewer, "Create account").click();
    await expect(viewer.getByText("No active approvals.")).toBeVisible();
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/?workspace=studio");
    await button(page, "Open navigation").click();
    await button(page, "Team").click();
    await button(page, "Temporary support").click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Operator email").fill(email);
    await sheet.getByLabel("Reason").fill("Ticket 752");
    await expect(sheet.getByLabel("Duration")).toHaveValue("30");
    await expect(button(page, "Approve read-only")).toBeInViewport();
    await button(page, "Approve read-only").click();
    await expect(sheet.getByText(email)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
    await button(viewer, "Refresh").click();
    await button(viewer, "Open Forma Studio").click();
    await expect(
      viewer.getByRole("heading", { name: "Contacts and deals" }),
    ).toBeVisible();
    await expect(viewer.getByText(/remaining/)).toBeVisible();
    await expect(button(viewer, "Add contact")).toHaveCount(0);
    await expect(viewer.getByRole("listitem").first()).toBeVisible();
    await viewer.setViewportSize({ width: 360, height: 800 });
    expect(
      await viewer.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
    expect(
      (
        await viewer.request.get("/api/crm?workspace=studio", {
          headers: await sessionHeaders(viewer),
        })
      ).status(),
    ).toBe(403);
    await button(page, "Revoke access").click();
    await expect(sheet.getByRole("status")).toContainText("Access revoked");
    await expect(viewer.getByText("No active approvals.")).toBeVisible();
    await expect(viewer.getByRole("listitem")).toHaveCount(0);
    await viewer.reload();
    await expect(viewer.getByText("No active approvals.")).toBeVisible();
    expect(await viewer.pageErrors()).toEqual([]);
  } finally {
    await operator.close();
  }
});
