import { test, expect, type Page, type Locator } from "@playwright/test";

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
  await expect(stage).toHaveValue("won");
  await button(page, "Overview").click();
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

test("creative briefs simulate Higgsfield and Scenario without sending the prompt externally", async ({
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

test("Clients search opens a scoped URL and Back restores the previous client", async ({
  page,
}) => {
  await expect(page).toHaveURL("/?workspace=studio");
  await button(page, "Clients").click();
  const search = page.getByLabel("Search clients");
  await search.fill("missing-workspace");
  await expect(page.getByText("No matching clients.")).toBeVisible();
  await search.fill("deNTal");
  await expect(page.getByRole("button", { name: /Forma Studio/ })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: /Harbor Dental/ }).click();
  await expect(page).toHaveURL("/?workspace=harbor");
  await expect(page.getByText("Emma Rose", { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/?workspace=studio&view=clients");
  await expect(search).toHaveValue("");
  await expect(
    page.getByLabel("Client workspace", { exact: true }),
  ).toHaveValue("studio");
  await page.goBack();
  await expect(page).toHaveURL("/?workspace=studio");
  await expect(page.getByText("Maya Brooks", { exact: true })).toBeVisible();
  await expect(page.getByText("Emma Rose", { exact: true })).toHaveCount(0);
});

test.describe("phone", () => {
  test.use({
    viewport: { width: 360, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  const nav = async (page: Page, label: string) => {
    await button(page, "Open navigation").tap();
    await button(page, label).tap();
    await expect(page.getByRole("dialog")).toBeHidden();
  };
  test("drawer, contact sheet, stage controls and studio fit the phone", async ({
    page,
  }) => {
    async function fit() {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(360);
    }
    await fit();
    await nav(page, "Contacts");
    await page.getByLabel("Filter contacts").fill("Maya");
    await page.getByText("Maya Brooks", { exact: true }).tap();
    await expect(page.getByLabel("Full name")).toHaveValue("Maya Brooks");
    await fit();
    await button(page, "Cancel").tap();
    await nav(page, "Pipeline");
    await page.getByLabel("Show stage").selectOption("qualified");
    await expect(page.getByLabel("Move Eli Morgan")).toBeVisible();
    await fit();
    await nav(page, "Creative Studio");
    await expect(button(page, "Get estimate")).toBeVisible();
    expect(
      await page.getByLabel("Headline").evaluate((input) => input.clientWidth),
    ).toBeGreaterThan(200);
    await fit();
  });

  test("sign-in and code entry fit the phone without an active session", async ({
    page,
  }) => {
    await page.context().clearCookies();
    await page.reload();
    await fits(page.getByLabel("Email"));
    await fits(page.getByLabel("Password", { exact: true }));
    await fits(button(page, "Sign in"));
    await button(page, "Use a setup or invitation code").tap();
    await fits(page.getByLabel("Setup or invitation code"));
    await fits(button(page, "Continue"));
  });
  test("client search, team invitations and provider controls fit the phone", async ({
    page,
  }) => {
    await nav(page, "Clients");
    await fits(page.getByLabel("Search clients"));
    await nav(page, "Team");
    await fits(button(page, "Invite member"));
    await button(page, "Invite member").tap();
    await fits(page.getByRole("dialog").getByLabel("Email"));
    await fits(button(page, "Create invitation"));
    await button(page, "Close").tap();
    await expect(page.getByRole("dialog")).toBeHidden();

    await nav(page, "Integrations");
    const provider = page.getByRole("region", {
      name: "Scenario",
      exact: true,
    });
    await fits(provider.getByRole("button", { name: "Set up" }));
    await provider.getByRole("button", { name: "Set up" }).tap();
    await fits(provider.getByLabel("Demo project"));
    await fits(button(page, "Connect locally"));
  });
});

async function fits(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  await expect(control).toBeInViewport({ ratio: 0.99 });
  expect(
    await control.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
}

test("Runway Gen-4.5 simulation stays local on a phone", async ({
  page,
  baseURL,
}) => {
  const unexpected: string[] = [];
  await page.route("**/*", (route) => {
    const req = route.request();
    if (
      new URL(req.url()).origin !== baseURL ||
      (req.url() + req.postData()).includes("fixtureRunway")
    ) {
      unexpected.push(req.method());
      return route.abort();
    }
    return route.continue();
  });
  await button(page, "Creative Studio").click();
  await page.getByRole("radio", { name: /Runway.*Gen-4.5/ }).check();
  await page.setViewportSize({ width: 360, height: 760 });
  await page.getByLabel(/Video prompt/).fill("fixtureRunway morning steam");
  await expect(page.getByText(/Runway API disabled/)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await button(page, "Simulate estimate").click();
  await expect(page.getByText("60 Runway credits")).toBeVisible();
  await expect(page.getByText("40 credits")).toBeVisible();
  await expect(page.getByText("5s · 16:9 · 720p · Silent")).toBeVisible();
  await button(page, "Confirm simulation").click();
  await button(page, "Approve concept").click();
  await expect(
    page.getByRole("heading", { name: "Concept approved" }),
  ).toBeVisible();
  expect(unexpected).toEqual([]);
});

test("Runway paid review requires explicit approval for the exact prompt and resumes by task", async ({
  page,
}) => {
  const commands: string[] = [];
  let submitted = false;
  const task = "db795323-054d-45d7-932c-08035b51fcdb";
  await page.route("**/api/runway?*", async (route) => {
    const req = route.request();
    const body = req.postDataJSON();
    if (req.method() === "GET")
      return route.fulfill({
        json: submitted ? { state: "running", task } : { state: "available" },
      });
    commands.push(body.action);
    if (body.action === "quote")
      return route.fulfill({
        json: {
          state: "quote",
          credits: 60,
          expiresAt: Date.now() + 300000,
          approval: "a".repeat(64),
        },
      });
    if (body.action === "submit") {
      expect(body.approveCredits).toBe(60);
      expect(body.prompt).toBe("Second draft");
      submitted = true;
      return route.fulfill({ json: { state: "running", task } });
    }
    return route.fulfill({ json: { state: "succeeded", task } });
  });
  await button(page, "Creative Studio").click();
  const select = () => page.getByRole("radio", { name: /Runway/ }).check();
  await select();
  const review = button(page, "Review paid render");
  const approve = button(page, "Approve paid render");
  await review.click();
  await expect(approve).toBeVisible();
  await page.getByLabel(/Video prompt/).fill("Second draft");
  await expect(approve).toHaveCount(0);
  await review.click();
  await button(page, "Cancel").click();
  await review.click();
  await expect(approve).toBeVisible();
  expect(commands).toEqual(["quote", "quote", "quote"]);
  await approve.click();
  await expect(page.getByText(task, { exact: false })).toBeVisible();
  await page.getByRole("radio", { name: /Scenario/ }).check();
  await select();
  await button(page, "Check task status").click();
  await expect(page.getByText(/Video ready at Runway/)).toBeVisible();
  expect(commands).toEqual(["quote", "quote", "quote", "submit", "refresh"]);
});
