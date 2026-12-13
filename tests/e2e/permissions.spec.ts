import { sessionHeaders } from "./session-headers";
import { test, expect, type Page, type APIResponse } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";

// Avoid recording a one-time invitation or a typed password in a trace.
test.use({ trace: "off", screenshot: "off" });

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function denied(response: APIResponse) {
  expect(response.status()).toBe(403);
  expect(await response.json()).toMatchObject({ code: "ACCESS_DENIED" });
}

test("an invite grants access to one client, promotion enables edits and revocation blocks the active session", async ({
  page: owner,
  browser,
  baseURL,
}) => {
  const email = `viewer-${randomUUID()}@example.test`;
  const password = randomBytes(32).toString("base64url");
  await owner.goto("/");
  await button(owner, "Team").click();
  await expect(
    owner.getByRole("heading", { name: "Team access" }),
  ).toBeVisible();
  await button(owner, "Invite member").click();
  const sheet = owner.getByRole("dialog");
  await sheet.getByLabel("Email").fill(email);
  await sheet.getByLabel("Role").selectOption("viewer");
  await button(owner, "Create invitation").click();
  const code = await owner.getByTestId("invitation-code").innerText();
  await button(owner, "Done").click();
  await expect(sheet).toBeHidden();

  // Explicit empty storage prevents the invitee from inheriting the owner.
  const context = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const member = await context.newPage();
    await member.goto("/");
    await button(member, "Use a setup or invitation code").click();
    await member.getByLabel("Setup or invitation code").fill(code);
    await button(member, "Continue").click();
    const address = member.getByLabel("Email");
    await expect(address).toHaveValue(email);
    await expect(address).not.toBeEditable();
    await member.getByLabel("New password").fill(password);
    await button(member, "Create account").click();
    const overview = member.getByRole("heading", { name: "Sales overview" });
    await expect(overview).toBeVisible();

    await button(member, "Sign out").click();
    await expect(
      member.getByRole("heading", { name: "Sign in" }),
    ).toBeVisible();
    expect((await member.request.get("/api/session")).status()).toBe(401);
    await address.fill(email);
    await member.getByLabel("Password", { exact: true }).fill(password);
    await button(member, "Sign in").click();
    await expect(overview).toBeVisible();

    const adminRequests: string[] = [];
    member.on("request", (req) => {
      if (new URL(req.url()).pathname === "/api/team")
        adminRequests.push(req.url());
    });
    await member.goto("/?workspace=studio&view=team");
    await expect(overview).toBeVisible();
    await expect(member).toHaveURL("/?workspace=studio");
    expect(adminRequests).toEqual([]);
    await expect(button(member, "Team")).toHaveCount(0);
    await expect(button(member, "Integrations")).toHaveCount(0);
    await expect(button(member, "Add contact")).toHaveCount(0);
    await expect(
      member.getByLabel("Client workspace").locator('option[value="harbor"]'),
    ).toHaveCount(0);
    await button(member, "Contacts").click();
    await member.getByLabel("Filter contacts").fill("Maya Brooks");
    await member.getByText("Maya Brooks", { exact: true }).click();
    await expect(member.getByRole("dialog")).toHaveAccessibleName(
      "Contact details",
    );
    await expect(member.getByLabel("Full name")).toBeDisabled();
    await expect(button(member, "Save changes")).toHaveCount(0);

    await member.setViewportSize({ width: 360, height: 780 });
    await expect(member.getByRole("dialog")).toHaveAttribute(
      "data-sheet-direction",
      "bottom",
    );
    await expect(member.getByLabel("Full name")).toBeDisabled();
    await expect(button(member, "Save changes")).toHaveCount(0);
    await member.setViewportSize({ width: 1280, height: 820 });
    await member.goto("/?workspace=harbor");
    const noAccess = member.getByRole("heading", {
      name: "No workspace access",
    });
    await expect(noAccess).toBeVisible();
    await expect(member.getByText("Emma Rose", { exact: true })).toHaveCount(0);
    await button(member, "Open Forma Studio").click();
    await expect(overview).toBeVisible();

    const headers = await sessionHeaders(member);
    const studio = "/api/crm?workspace=studio";
    const snapshot = await member.request.get(studio, { headers });
    expect(snapshot.status()).toBe(200);
    expect(
      (await snapshot.json()).workspaces.map(
        (client: { id: string }) => client.id,
      ),
    ).toEqual(["studio"]);
    await denied(
      await member.request.get("/api/crm?workspace=harbor", { headers }),
    );
    await denied(
      await member.request.get("/api/team?workspace=studio", { headers }),
    );
    await denied(
      await member.request.get("/api/integrations?workspace=studio", {
        headers,
      }),
    );
    const submit = () =>
      member.request.post(studio, {
        headers,
        data: { name: "Member edit", title: "Test enquiry" },
      });
    await denied(await submit());

    await owner.reload();
    await button(owner, "Team").click();
    const row = owner.getByTestId("team-member").filter({ hasText: email });
    const manage = row.getByRole("button", { name: "Manage", exact: true });
    await manage.click();
    await sheet.getByLabel("Role").selectOption("editor");
    await button(owner, "Save role").click();
    await expect(sheet).toBeHidden();

    await member.reload();
    await expect(button(member, "Add contact")).toBeVisible();
    expect((await submit()).status()).toBe(201);
    await denied(
      await member.request.get("/api/team?workspace=studio", { headers }),
    );
    await denied(
      await member.request.get("/api/integrations?workspace=studio", {
        headers,
      }),
    );
    await member.reload();
    await button(member, "Contacts").click();
    await member.getByLabel("Filter contacts").fill("Member edit");
    await expect(
      member.getByRole("button", { name: /^Member edit/ }),
    ).toBeVisible();

    await member.getByRole("button", { name: /^Member edit/ }).click();
    await member.getByLabel("Notes").fill("Should never commit");
    await member.setViewportSize({ width: 360, height: 780 });
    await expect(member.getByRole("dialog")).toHaveAttribute(
      "data-sheet-direction",
      "bottom",
    );
    await expect(member.getByLabel("Notes")).toHaveValue("Should never commit");
    await manage.click();
    await button(owner, "Revoke access").click();

    // Hold the editor's submit until revocation has committed. The UI must
    // drop the stale sheet and records without a manual reload.
    await member.route(
      "**/api/crm?workspace=studio",
      async (route) => {
        expect(route.request().method()).toBe("PATCH");
        await button(owner, "Confirm revocation").click();
        await expect(sheet).toBeHidden();
        await route.continue();
      },
      { times: 1 },
    );
    const rejected = member.waitForResponse(
      (res) => res.url().endsWith(studio) && res.request().method() === "PATCH",
    );
    await button(member, "Save changes").click();
    expect((await rejected).status()).toBe(403);
    await expect(noAccess).toBeVisible();
    await expect(member.getByRole("dialog")).toHaveCount(0);
    await expect(member.getByText("Member edit", { exact: true })).toHaveCount(
      0,
    );
    // Check access using the same logged-in session before navigating away.
    await denied(await submit());
    await denied(await member.request.get(studio, { headers }));
    await member.reload();
    await expect(noAccess).toBeVisible();
    await expect(member.getByText("Member edit", { exact: true })).toHaveCount(
      0,
    );
    // Restore the linked grant without a new code, cookie or database edit.
    await manage.click();
    await button(owner, "Restore access").click();
    await button(owner, "Confirm restore").click();
    await expect(sheet).toBeHidden();
    await button(member, "Try again").click();
    await expect(button(member, "Add contact")).toBeVisible();
    await expect(
      member.getByLabel("Client workspace", { exact: true }).locator("option"),
    ).toHaveCount(1);
    const restored = await member.request.get(studio, { headers });
    expect(restored.status()).toBe(200);
    expect(await restored.text()).not.toContain("Should never commit");
    await denied(
      await member.request.get("/api/crm?workspace=harbor", { headers }),
    );
    expect(await member.pageErrors()).toEqual([]);
    expect(await owner.pageErrors()).toEqual([]);
  } finally {
    await context.close();
  }
});
