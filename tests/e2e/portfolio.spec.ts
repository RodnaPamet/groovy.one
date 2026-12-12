import { sessionHeaders } from "./session-headers";
import { expect, test, type Page } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import type { CrmData } from "../../src/server/types";
import { registerOwner } from "./setup";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function activeWorkspace(page: Page, name: string) {
  const selector = page.getByLabel("Client workspace");
  await expect(selector.locator("option:checked")).toContainText(name);
  const id = await selector.inputValue();
  expect(new URL(page.url()).searchParams.get("workspace")).toBe(id);
  const response = await page.request.get("/api/crm", {
    headers: await sessionHeaders(page),
    params: { workspace: id },
  });
  expect(response.status()).toBe(200);
  const data: CrmData = await response.json();
  expect(data.workspaceId).toBe(id);
  expect(data.stages.length).toBeGreaterThan(0);
  return data;
}

async function addContact(page: Page, name: string, address: string) {
  await button(page, "Add contact").click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Full name").fill(name);
  await sheet.getByLabel("Email").fill(address);
  await sheet.getByLabel("Company").fill("Example Printing");
  await sheet.getByLabel("Deal name").fill("Print design");
  await sheet.getByLabel("Value (USD)").fill("318.25");
  await button(page, "Create contact").click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

// Avoid recording transient invitation codes and passwords in test artifacts.
test.use({ trace: "off", screenshot: "off" });

test.describe("agency permissions", () => {
  test("new clients have independent contacts and grants within one agency", async ({
    page,
    browser,
    baseURL,
  }) => {
    const suffix = randomUUID().slice(0, 8);
    const agency = "Ink Collective " + suffix;
    const first = "West Press " + suffix;
    const second = "East Press " + suffix;
    const contactEmail = `client-${suffix}@example.test`;
    const email = `press-editor-${suffix}@example.test`;
    await page.goto("/?workspace=studio");
    const headers = { Origin: new URL(page.url()).origin };
    await button(page, "Clients").click();
    await button(page, "New agency").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Agency name").fill(agency);
    await dialog.getByLabel("Client name").fill(first);
    await button(page, "Create agency").click();
    const west = await activeWorkspace(page, first);
    expect(west.contacts).toEqual([]);
    expect(west.workspaces).toContainEqual(
      expect.objectContaining({
        name: first,
        id: west.workspaceId,
        agency,
        role: "admin",
      }),
    );
    await addContact(page, "Jo West", contactEmail);

    // Invite an editor before provisioning the next client. The new client
    // must inherit neither the first client's contacts nor its memberships.
    const invitation = await page.request.post("/api/team", {
      params: { workspace: west.workspaceId },
      headers: await sessionHeaders(page),
      data: { action: "invite", email, role: "editor" },
    });
    expect(invitation.status()).toBe(200);
    const { code } = await invitation.json();
    const isolated = await browser.newContext({
      baseURL,
      storageState: { cookies: [], origins: [] },
    });
    try {
      const member = await isolated.newPage();
      const registration = await member.request.post("/api/session", {
        headers,
        data: {
          action: "register",
          email,
          code,
          password: randomBytes(32).toString("base64url"),
        },
      });
      expect(registration.status()).toBe(200);
      await button(page, "Clients").click();
      await button(page, "New client").click();
      const agencySelect = dialog.getByLabel("Agency", { exact: true });
      await expect(agencySelect.locator("option:checked")).toContainText(
        agency,
      );
      const agencyId = await agencySelect.inputValue();
      await dialog.getByLabel("Client name").fill(second);
      await button(page, "Create workspace").click();
      const east = await activeWorkspace(page, second);
      expect(east.workspaceId).not.toBe(west.workspaceId);
      expect(east.contacts).toEqual([]);
      expect(east.workspaces).toContainEqual(
        expect.objectContaining({
          id: east.workspaceId,
          name: second,
          agency,
          role: "admin",
        }),
      );
      await addContact(page, "Lee East", contactEmail);
      await page.reload();
      expect(
        (await activeWorkspace(page, second)).contacts.map((c) => c.name),
      ).toEqual(["Lee East"]);
      await page.getByLabel("Client workspace").selectOption(west.workspaceId);
      const restored = await activeWorkspace(page, first);
      expect(restored.contacts).toMatchObject([
        {
          name: "Jo West",
          email: contactEmail,
          opportunity: { title: "Print design", value: 318.25 },
        },
      ]);
      await expect(page.getByText("Lee East", { exact: true })).toHaveCount(0);

      await member.goto("/");
      const scope = await activeWorkspace(member, first);
      expect(scope.workspaces.map((w) => w.id)).toEqual([west.workspaceId]);
      await button(member, "Clients").click();
      await expect(member.getByLabel("Search clients")).toBeVisible();
      await expect(button(member, "New client")).toHaveCount(0);
      await expect(button(member, "New agency")).toHaveCount(0);
      await expect(member.getByText(second, { exact: true })).toHaveCount(0);
      const denied = await member.request.post("/api/portfolio", {
        headers: await sessionHeaders(member),
        data: {
          action: "client",
          agencyId,
          clientName: "Blocked " + suffix,
          requestId: randomUUID(),
        },
      });
      expect(denied.status()).toBe(403);
      expect(await denied.json()).toMatchObject({ code: "ACCESS_DENIED" });
      expect(
        (
          await member.request.get("/api/crm", {
            headers: await sessionHeaders(member),
            params: { workspace: east.workspaceId },
          })
        ).status(),
      ).toBe(403);
      await member.goto("/?workspace=" + encodeURIComponent(east.workspaceId));
      await expect(
        member.getByRole("heading", { name: "No workspace access" }),
      ).toBeVisible();
      await expect(member.getByText("Lee East", { exact: true })).toHaveCount(
        0,
      );
      expect(await member.pageErrors()).toEqual([]);
    } finally {
      await isolated.close();
    }
  });
});

test.describe("phone onboarding", () => {
  test.use({
    viewport: { width: 360, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  test("an independent owner signs up and adds a second empty client on a phone", async ({
    page,
    storageState,
  }) => {
    const suffix = randomUUID().slice(0, 8);
    const name = "Pocket Studio " + suffix;
    const agency = {
      name: "Studio Circle " + suffix,
      firstClient: "Pocket Books " + suffix,
      email: `agency-${suffix}@example.test`,
    };
    if (typeof storageState !== "string")
      throw Error("Expected run-specific session file.");
    await page.context().clearCookies();
    await registerOwner(page, storageState, agency);
    const initial = await activeWorkspace(page, agency.firstClient);
    expect(initial.contacts).toEqual([]);
    expect(initial.workspaces).toMatchObject([
      { name: agency.firstClient, agency: agency.name, role: "admin" },
    ]);
    const unrelated = await page.request.get("/api/crm?workspace=studio", {
      headers: await sessionHeaders(page),
    });
    expect(unrelated.status()).toBe(403);
    await button(page, "Open navigation").tap();
    await button(page, "Clients").tap();
    await expect(page.getByRole("dialog")).toBeHidden();
    await button(page, "New client").tap();
    const dialog = page.getByRole("dialog");
    const select = dialog.getByLabel("Agency", { exact: true });
    await expect(select).toBeVisible();
    await dialog.getByLabel("Client name").fill(name);
    const create = button(page, "Create workspace");
    await create.scrollIntoViewIfNeeded();
    await expect(create).toBeInViewport({ ratio: 0.99 });
    await create.tap();
    const fresh = await activeWorkspace(page, name);
    expect(fresh.contacts).toEqual([]);
    expect(fresh.workspaceId).not.toBe(initial.workspaceId);
    expect(fresh.workspaces).toHaveLength(2);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
    await page.reload();
    expect((await activeWorkspace(page, name)).workspaceId).toBe(
      fresh.workspaceId,
    );
  });
});
