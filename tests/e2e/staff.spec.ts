import { sessionHeaders } from "./session-headers";
import { test, expect, type Page } from "@playwright/test";
import { randomUUID, randomBytes } from "node:crypto";

// Keep transient codes and passwords out of Playwright artifacts.
test.use({ trace: "off", screenshot: "off" });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("agency roles on a phone and direct invitations on desktop stay independent", async ({
  page,
  browser,
  baseURL,
}) => {
  const email = "staff-" + randomUUID() + "@example.test";
  const owner = page;
  await owner.setViewportSize({ width: 360, height: 800 });
  const headers = await sessionHeaders(owner);
  const agency = await owner.request.post("/api/portfolio", {
    headers,
    data: {
      action: "agency",
      requestId: randomUUID(),
      agencyName: "Independent " + randomUUID(),
      clientName: "Studio East",
    },
  });
  expect(agency.status()).toBe(201);
  const { agencyId } = await agency.json();
  await owner.goto("/?workspace=studio");
  await button(owner, "Open navigation").click();
  await button(owner, "Clients").click();
  const open = button(owner, "Staff access");
  await open.click();
  const sheet = owner.getByRole("dialog");
  await expect(sheet).toHaveAccessibleName("Staff access");
  await button(owner, "Assign staff").click();
  await expect(sheet).toHaveAccessibleName("Assign staff");
  await sheet.getByLabel("Staff email").fill(email);
  const save = button(owner, "Save assignments");
  await expect(save).toBeDisabled();
  await sheet
    .getByLabel("Forma Studio", { exact: true })
    .selectOption("editor");
  await sheet
    .getByLabel("Harbor Dental", { exact: true })
    .selectOption("viewer");
  await expect(save).toBeInViewport({ ratio: 0.99 });
  expect(
    await owner.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await save.click();
  const code = await sheet.getByTestId("invitation-code").innerText();
  await button(owner, "Done").click();
  const row = sheet.getByRole("button", {
    name: new RegExp(email.replaceAll(".", "\\.")),
  });
  await expect(row).toContainText("pending");
  const ctx = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const member = await ctx.newPage();
    await member.goto("/");
    await button(member, "Use a setup or invitation code").click();
    await member.getByLabel("Setup or invitation code").fill(code);
    await button(member, "Continue").click();
    await expect(member.getByLabel("Email")).toHaveValue(email);
    await member
      .getByLabel("New password")
      .fill(randomBytes(24).toString("base64url"));
    await button(member, "Create account").click();
    await expect(button(member, "Add contact")).toBeVisible();
    await expect(button(member, "Team")).toHaveCount(0);
    await button(member, "Clients").click();
    await expect(button(member, "Staff access")).toHaveCount(0);
    await expect(
      member.getByRole("button", { name: /Harbor Dental/ }),
    ).toContainText("viewer");
    const activeClient = member.getByLabel("Client workspace", { exact: true });
    await activeClient.selectOption("harbor");
    await expect(member.getByText("Emma Rose", { exact: true })).toBeVisible();
    await expect(button(member, "Add contact")).toHaveCount(0);
    await activeClient.selectOption("studio");
    await expect(button(member, "Add contact")).toBeVisible();
    await expect(member.getByText("Emma Rose", { exact: true })).toHaveCount(0);
    await button(member, "Clients").click();
    const direct = await owner.request.post("/api/team?workspace=studio", {
      headers,
      data: { action: "invite", email, role: "viewer" },
    });
    expect(direct.status()).toBe(200);
    // Redemption advanced the revision while the owner's sheet remained open.
    await row.click();
    await button(owner, "Replace invitation").click();
    await expect(sheet.getByRole("alert")).toContainText(
      "Staff access changed",
    );
    await button(owner, "Reload staff").click();
    await expect(row).toContainText("active");
    await row.click();
    await expect(sheet.getByText("Forma Studio · viewer")).toBeVisible();
    await button(owner, "Remove assignments").click();
    await button(owner, "Confirm removal").click();
    await expect(row).toContainText("revoked");
    expect(
      (
        await member.request.get("/api/crm?workspace=harbor", {
          headers: await sessionHeaders(member),
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await member.request.post("/api/crm?workspace=studio", {
          headers: await sessionHeaders(member),
          data: { name: "Blocked" },
        })
      ).status(),
    ).toBe(403);
    await member.reload();
    await expect(
      member.getByRole("heading", { name: "Clients" }),
    ).toBeVisible();
    await expect(
      member.getByRole("button", { name: /Harbor Dental/ }),
    ).toHaveCount(0);
    await button(member, "Overview").click();
    await expect(button(member, "Add contact")).toHaveCount(0);
    await expect(
      member.getByLabel("Client workspace", { exact: true }).locator("option"),
    ).toHaveCount(1);

    await row.click();
    await expect(save).toBeDisabled();
    await sheet
      .getByLabel("Harbor Dental", { exact: true })
      .selectOption("editor");
    await save.click();
    await expect(row).toContainText("1 client");
    const agencySelect = sheet.getByRole("combobox", { name: "Agency" });
    await agencySelect.selectOption(agencyId);
    await expect(sheet.getByText("No staff assigned yet")).toBeVisible();
    await expect(row).toHaveCount(0);
    await agencySelect.selectOption("primary");
    await expect(row).toContainText("1 client");
    await owner.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await owner.setViewportSize({ width: 1280, height: 850 });
    await owner
      .getByLabel("Client workspace", { exact: true })
      .selectOption("harbor");
    await button(owner, "Team").click();
    await expect(
      owner.getByRole("region", { name: "Agency assignments" }),
    ).toContainText(email);
    await member.reload();
    await member
      .getByLabel("Client workspace", { exact: true })
      .selectOption("harbor");
    await expect(button(member, "Add contact")).toBeVisible();
    expect(await member.pageErrors()).toEqual([]);
    expect(await owner.pageErrors()).toEqual([]);
  } finally {
    await ctx.close();
  }
});
