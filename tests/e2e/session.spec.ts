import { test, expect, type Page } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { sessionHeaders } from "./session-headers";

test.use({ trace: "off", screenshot: "off" });

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("account replacement cannot submit a previous editor's form, even with identical roles", async ({
  page: owner,
  browser,
  baseURL,
}) => {
  const headers = await sessionHeaders(owner);
  const context = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const page = await context.newPage();
    const enroll = async () => {
      const email = randomUUID() + "@example.test";
      const invitation = await owner.request.post(
        "/api/team?workspace=studio",
        {
          headers,
          data: { action: "invite", role: "editor", email },
        },
      );
      expect(invitation.status()).toBe(200);
      const { code } = await invitation.json();
      const registration = await context.request.post("/api/session", {
        headers: { Origin: headers.Origin },
        data: {
          action: "register",
          email,
          code,
          password: randomBytes(32).toString("base64url"),
        },
      });
      expect(registration.status()).toBe(200);
      return email;
    };
    const first = await enroll();
    await page.goto("/?workspace=studio");
    await expect(page.getByText(first, { exact: true })).toBeVisible();
    await button(page, "Collapse sidebar").click();
    await button(page, "Add contact").click();
    const draft = "Unsubmitted " + randomUUID();
    await page.getByLabel("Full name").fill(draft);

    // Registration replaces the shared cookie without notifying this page.
    // The second editor could write to the same workspace with a fresh form.
    const second = await enroll();
    const rejected = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/crm?workspace=studio") &&
        r.request().method() === "POST",
    );
    await button(page, "Create contact").click();
    const response = await rejected;
    expect(response.status()).toBe(401);
    expect(await response.json()).toMatchObject({ code: "SESSION_CHANGED" });
    expect(response.headers()["cache-control"]).toContain("no-store");
    await expect(
      page.getByRole("heading", { name: /Your session changed/ }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText(first, { exact: true })).toHaveCount(0);
    await button(page, "Try again").click();
    await expect(page.getByText(second, { exact: true })).toBeVisible();
    await expect(button(page, "Collapse sidebar")).toBeVisible();
    await expect(button(page, "Add contact")).toBeVisible();
    const state = await page.evaluate(() =>
      JSON.stringify([
        localStorage,
        sessionStorage,
        history.state,
        location.href,
      ]),
    );
    const active = await sessionHeaders(page);
    expect(state).not.toContain(active["X-Groovy-Session"]);
    const snapshot = await page.request.get("/api/crm?workspace=studio", {
      headers: active,
    });
    expect(snapshot.status()).toBe(200);
    expect(await snapshot.text()).not.toContain(draft);

    const other = await context.newPage();
    await other.goto("/?workspace=studio&view=contacts");
    await other.getByLabel("Filter contacts").fill("Maya");
    await other.getByText("Maya Brooks", { exact: true }).click();
    await expect(other.getByRole("dialog")).toBeVisible();
    await button(page, "Sign out").click();
    for (const tab of [other, page]) {
      await expect(tab.getByRole("heading", { name: "Sign in" })).toBeVisible();
      await expect(tab.getByRole("dialog")).toHaveCount(0);
      await expect(tab.getByText("Maya Brooks", { exact: true })).toHaveCount(
        0,
      );
      expect(await tab.pageErrors()).toEqual([]);
    }
  } finally {
    await context.close();
  }
});

test("history suspension clears records synchronously and a failed recheck keeps them hidden", async ({
  page,
}) => {
  await page.goto("/?workspace=studio&view=contacts");
  const maya = page.getByText("Maya Brooks", { exact: true });
  await maya.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // Drive the lifecycle explicitly. Browser automation can disable the
  // back/forward cache, so a real navigation alone would miss this path.
  const cleared = await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    );
    return (
      !document.body.textContent?.includes("Maya Brooks") &&
      !document.querySelector('[role="dialog"]') &&
      !document.title.includes("Forma Studio")
    );
  });
  expect(cleared).toBe(true);
  await page.route("**/api/session", (route) => route.abort(), { times: 1 });
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  await expect(button(page, "Try again")).toBeVisible();
  await expect(maya).toHaveCount(0);
  await button(page, "Try again").click();
  await expect(maya).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.route(
    "**/api/session",
    (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }),
    { times: 1 },
  );
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(
    page.getByRole("heading", { name: /Unable to verify your access/ }),
  ).toBeVisible();
  await expect(maya).toHaveCount(0);
  await button(page, "Try again").click();
  await expect(maya).toBeVisible();
  expect(await page.pageErrors()).toEqual([]);
});
