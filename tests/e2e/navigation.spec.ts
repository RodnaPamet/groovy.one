import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const client = (page: Page) =>
  page.getByLabel("Client workspace", { exact: true });

test("two tabs stay scoped when Back cancels a late CRM response", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await other.goto("/?workspace=harbor&view=contacts");
  const otherFilter = other.getByLabel("Filter contacts");
  await otherFilter.fill("Emma");
  await page.goto("/?workspace=studio");
  await button(page, "Contacts").click();
  await page.getByLabel("Filter contacts").fill("Private filter");
  await button(page, "Collapse sidebar").click();
  await expect(button(other, "Collapse sidebar")).toBeVisible();

  // Hold a real response *after* reading its body. Even if the browser can
  // no longer abort the transport, completing the old read must be harmless.
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      if (String(input) !== "/api/crm?workspace=harbor") return response;
      window.fetch = original;
      const body = await response.json();
      response.json = async () => {
        document.body.dataset.held = body.workspaceId;
        await new Promise<void>((resolve) =>
          window.addEventListener("release-snapshot", () => resolve(), {
            once: true,
          }),
        );
        document.body.dataset.aborted = String(init?.signal?.aborted);
        return body;
      };
      return response;
    };
  });

  await client(page).selectOption("harbor");
  await expect(page.locator("body")).toHaveAttribute("data-held", "harbor");
  await expect(page).toHaveURL("/?workspace=harbor");
  await expect(page.getByLabel("Filter contacts")).toHaveCount(0);
  await page.goBack();
  await expect(page.getByLabel("Filter contacts")).toHaveValue("");
  await page.evaluate(async () => {
    window.dispatchEvent(new Event("release-snapshot"));
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
  });

  await expect(page.locator("body")).toHaveAttribute("data-aborted", "true");
  await expect(page).toHaveURL("/?workspace=studio&view=contacts");
  await expect(page).toHaveTitle(/Forma Studio .*Contacts/);
  await expect(client(page)).toHaveValue("studio");
  await expect(button(page, "Expand sidebar")).toBeVisible();
  await expect(page.getByText("Maya Brooks", { exact: true })).toBeVisible();
  await expect(page.getByText("Emma Rose", { exact: true })).toHaveCount(0);
  await expect(other).toHaveURL("/?workspace=harbor&view=contacts");
  await expect(otherFilter).toHaveValue("Emma");
  await expect(other.getByText("Emma Rose", { exact: true })).toBeVisible();
  await expect(other.getByText("Maya Brooks", { exact: true })).toHaveCount(0);
  await page.goForward();
  await expect(client(page)).toHaveValue("harbor");
  await expect(button(page, "Collapse sidebar")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Sales overview" }),
  ).toBeVisible();
  await expect(otherFilter).toHaveValue("Emma");
  expect(await page.pageErrors()).toEqual([]);
  expect(await other.pageErrors()).toEqual([]);
});

test("phone navigation restores the page without restoring a draft or search", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/?workspace=studio");
  await button(page, "Search workspace").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Forma Studio · ");
  await page.getByLabel("Search contacts and pages").fill("Contacts");
  await dialog.getByRole("button", { name: "Contacts", exact: true }).click();
  await expect(page).toHaveURL("/?workspace=studio&view=contacts");
  await page.getByLabel("Filter contacts").fill("private-search");
  await button(page, "Add contact").click();
  await expect(dialog).toContainText("Forma Studio · ");
  await dialog.getByLabel("Full name").fill("private-draft");
  const state = await page.evaluate(() =>
    JSON.stringify([
      localStorage,
      sessionStorage,
      history.state,
      location.href,
    ]),
  );
  expect(state).not.toMatch(/private-search|private-draft/);
  await page.reload();
  await expect(page.getByLabel("Filter contacts")).toHaveValue("");
  await expect(dialog).toBeHidden();
  await client(page).selectOption("harbor");
  await button(page, "Add contact").click();
  await expect(dialog).toContainText("Harbor Dental · ");
  await expect(dialog.getByLabel("Full name")).toHaveValue("");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("ambiguous links and a response for a different client never render records", async ({
  page,
}) => {
  await page.goto("/?workspace=studio&workspace=harbor");
  const denied = page.getByRole("heading", { name: "No workspace access" });
  await expect(denied).toBeVisible();
  await page.goto("/?workspace=studio&view=team&view=contacts");
  await expect(
    page.getByRole("heading", { name: "Sales overview" }),
  ).toBeVisible();
  await expect(page).toHaveURL("/?workspace=studio");
  await page.route("**/api/crm?workspace=studio", async (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set("workspace", "harbor");
    const response = await route.fetch({ url: url.href });
    expect((await response.json()).workspaceId).toBe("harbor");
    await route.fulfill({ response });
  });
  await page.reload();
  await expect(denied).toBeVisible();
  await expect(page.getByText("Emma Rose", { exact: true })).toHaveCount(0);
  await expect(client(page)).toHaveCount(0);
});
