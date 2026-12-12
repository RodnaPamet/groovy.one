import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Sales overview" }),
  ).toBeVisible();
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

test("a contact and its opportunity survive edits, stage changes and switching clients", async ({
  page,
}) => {
  await button(page, "Add contact").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toHaveAccessibleName("Add contact");
  await expect(sheet.getByRole("heading", { name: "Add contact" })).toHaveCount(
    1,
  );
  await sheet.getByLabel("Full name").fill("Robin Demo");
  await sheet.getByLabel("Email").fill("robin@example.test");
  await sheet.getByLabel("Company").fill("Demo Workshop");
  await sheet.getByLabel("Deal name").fill("Brand refresh");
  await sheet.getByLabel("Value (USD)").fill("147.75");
  await button(page, "Create contact").click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText("Robin Demo", { exact: true })).toBeVisible();
  await page.reload();
  await button(page, "Contacts").click();
  await page.getByLabel("Filter contacts").fill("robin@example.test");
  await expect(page.getByText("Maya Brooks", { exact: true })).toBeHidden();
  await expect(page.getByText("$147.75")).toBeVisible();
  await page.getByText("Robin Demo", { exact: true }).click();
  await expect(sheet.getByLabel("Company")).toHaveValue("Demo Workshop");
  await sheet.getByLabel("Notes").fill("Call next week");
  await button(page, "Save changes").click();
  await expect(sheet).toBeHidden();
  await button(page, "Pipeline").click();
  const stage = page.getByLabel("Move Robin Demo");
  await stage.selectOption("won");
  await expect(stage).toHaveValue("won");
  await page.reload();
  await expect(button(page, "Won $66,847.75")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search contacts and pages").fill("robin demo");
  await page.keyboard.press("Enter");
  await expect(sheet.getByLabel("Notes")).toHaveValue("Call next week");
  await expect(
    sheet.getByRole("combobox", { name: "Stage", exact: true }),
  ).toHaveValue("won");
  await button(page, "Cancel").click();
  await page.getByLabel("Client workspace").selectOption("harbor");
  await expect(page.getByText("Emma Rose", { exact: true })).toBeVisible();
  await button(page, "Contacts").click();
  await page.getByLabel("Filter contacts").fill("robin@example.test");
  await expect(
    page.getByText("No contacts match these filters."),
  ).toBeVisible();
  await page.getByLabel("Client workspace").selectOption("studio");
  await expect(page.getByText("Robin Demo", { exact: true })).toBeVisible();
});

test("overview filters, sidebar and theme work across page changes", async ({
  page,
}) => {
  await button(page, "Deals").click();
  await expect(button(page, "Deals")).toHaveAttribute("aria-pressed", "true");
  await page.getByTitle("View Qualified contacts").click();
  await expect(page.getByLabel("Filter by stage")).toHaveValue("qualified");
  await expect(page.getByText("Eli Morgan", { exact: true })).toBeVisible();
  await expect(page.getByText("Maya Brooks", { exact: true })).toBeHidden();
  await button(page, "Collapse sidebar").click();
  await button(page, "Expand sidebar").click();
  await button(page, "Dark mode").click();
  await page.reload();
  await expect(button(page, "Light mode")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("creative briefs simulate both providers without sending the prompt externally", async ({
  page,
  baseURL,
}) => {
  const unexpected: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    unexpected.push(url.origin);
    return route.abort();
  });
  await button(page, "Creative Studio").click();
  const width = await page
    .getByLabel("Headline")
    .evaluate((input) => input.clientWidth);
  expect(width).toBeGreaterThan(150);
  await page.getByLabel("Headline").fill("Morning beans");
  await button(page, "Get estimate").click();
  await expect(page.getByText("$0.60 USD", { exact: true })).toBeVisible();
  await button(page, "Confirm simulation").click();
  await button(page, "Cancel simulation").click();
  await expect(page.getByText("Simulation canceled. No spend.")).toBeVisible();
  await page.getByRole("radio", { name: /Scenario/ }).check();
  await button(page, "Get estimate").click();
  await expect(page.getByText("12 units", { exact: true })).toBeVisible();
  await button(page, "Confirm simulation").click();
  await button(page, "Approve concept").click();
  await expect(
    page.getByRole("heading", { name: "Concept approved" }),
  ).toBeVisible();
  await page.getByLabel("Client workspace").selectOption("harbor");
  await expect(page.getByText("Emma Rose", { exact: true })).toBeVisible();
  await button(page, "Creative Studio").click();
  await expect(page.getByLabel("Headline")).toHaveValue("First Light");
  expect(unexpected).toEqual([]);
});

test.describe("phone", () => {
  test.use({
    viewport: { width: 360, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  test("drawer, contact sheet, stage controls and studio fit the phone", async ({
    page,
  }) => {
    async function fit() {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(360);
    }
    await fit();
    const nav = async (label: string) => {
      await button(page, "Open navigation").tap();
      await button(page, label).tap();
      await expect(page.getByRole("dialog")).toBeHidden();
    };
    await nav("Contacts");
    await page.getByLabel("Filter contacts").fill("Maya");
    await page.getByText("Maya Brooks", { exact: true }).tap();
    await expect(page.getByLabel("Full name")).toHaveValue("Maya Brooks");
    await fit();
    await button(page, "Cancel").tap();
    await nav("Pipeline");
    await page.getByLabel("Show stage").selectOption("qualified");
    await expect(page.getByLabel("Move Eli Morgan")).toBeVisible();
    await fit();
    await nav("Creative Studio");
    await expect(button(page, "Get estimate")).toBeVisible();
    expect(
      await page.getByLabel("Headline").evaluate((input) => input.clientWidth),
    ).toBeGreaterThan(200);
    await fit();
  });
});
