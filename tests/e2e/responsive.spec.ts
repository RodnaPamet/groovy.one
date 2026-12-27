import { test, expect, type Locator, type Page } from "@playwright/test";
import { profiles } from "./mobile.json";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const client = (page: Page) =>
  page.getByLabel("Client workspace", { exact: true });

test("contact selection and an open edit survive both breakpoints and submit once", async ({
  page,
}) => {
  const resize = (width: number) =>
    page.setViewportSize({ width, height: 820 });
  await resize(639);
  await page.goto("/?workspace=studio&view=contacts");
  const search = page.getByLabel("Filter contacts");
  await search.fill("@example.com");
  const sort = page.getByLabel("Sort contacts");
  await sort.selectOption("name");
  await button(page, "Next").click();
  const person = page.getByText("Zoe Bennett", { exact: true });
  const cards = page.getByTestId("data-table-cards");
  await expect(cards).toBeVisible();
  const card = cards.locator("[data-row-id]").filter({ has: person });
  await card.getByTestId("data-table-card-select").click();
  const checked = page.locator(
    '.groovy-table [role="checkbox"][aria-checked=true]',
  );
  const checkList = async (width: number) => {
    await expect(cards).toHaveCount(width < 768 ? 1 : 0);
    await expect(page.locator(".groovy-table table")).toHaveCount(
      width < 768 ? 0 : 1,
    );
    await expect(person).toHaveCount(1);
    await expect(checked).toHaveCount(1);
    await expect(page.getByRole("toolbar")).toContainText(
      "Deal value · $8,800",
    );
    await expect(page.getByLabel("Contact pages")).toContainText("11–20 of 20");
    await expect(search).toHaveValue("@example.com");
    await expect(sort).toHaveValue("name");
    await expect(client(page)).toHaveValue("studio");
  };
  for (const width of [639, 640, 767, 768]) {
    await resize(width);
    await checkList(width);
  }
  await person.click();
  const sheet = page.getByRole("dialog", { name: "Edit contact" });
  const notes = sheet.getByLabel("Notes");
  await notes.fill("Follow up after the review");
  for (const width of [768, 767, 640, 639, 768]) {
    await resize(width);
    await expect(sheet).toHaveAttribute(
      "data-sheet-direction",
      width < 640 ? "bottom" : "right",
    );
    await expect(sheet.getByLabel("Full name")).toHaveValue("Zoe Bennett");
    await expect(notes).toHaveValue("Follow up after the review");
    await expect(notes).toBeFocused();
    await expect(button(page, "Save changes")).toBeInViewport({ ratio: 0.99 });
  }
  let writes = 0;
  page.on("request", (req) => {
    if (req.method() === "PATCH" && new URL(req.url()).pathname === "/api/crm")
      writes++;
  });
  await sheet.locator("form").evaluate((form) => {
    for (let i = 0; i < 2; i++) (form as HTMLFormElement).requestSubmit();
  });
  await expect(sheet).toBeHidden();
  expect(writes).toBe(1);
  await checkList(768);
  await client(page).selectOption("harbor");
  await expect(page.getByText("Emma Rose", { exact: true })).toBeVisible();
  await button(page, "Contacts").click();
  await expect(search).toHaveValue("");
  await expect(person).toHaveCount(0);
  await expect(checked).toHaveCount(0);
});

// Sample the interior edges as well as the center. A partly covered button
// can pass Playwright's center-point actionability check.
function defects(el: Element, minimum: number) {
  const issues: string[] = [];
  const r = el.getBoundingClientRect();
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth) issues.push("horizontal overflow");
  if (r.height < minimum || r.width < minimum) issues.push("target size");
  if (
    r.bottom > innerHeight - 34 ||
    r.top < 0 ||
    r.left < 0 ||
    r.right > innerWidth
  )
    issues.push("clipped");
  if (
    el.matches("input,textarea,select") &&
    parseFloat(getComputedStyle(el).fontSize) < 16
  )
    issues.push("input under 16");
  for (const [x, y] of [
    [0.5, 0.5],
    [0.5, 0.1],
    [0.5, 0.9],
    [0.1, 0.5],
    [0.9, 0.5],
  ]) {
    if (
      !el.contains(
        document.elementFromPoint(r.left + x * r.width, r.top + y * r.height),
      )
    ) {
      issues.push("covered");
      break;
    }
  }
  return issues;
}

test("mobile audit rejects clipped and obstructed controls", async ({
  page,
}) => {
  await page.setContent(
    '<button style="position:fixed;bottom:0;height:44px;width:180px">Approve</button><div style="position:fixed;bottom:0;left:0;width:100%;height:8px"></div>',
  );
  expect(await page.locator("button").evaluate(defects, 44)).toEqual([
    "clipped",
    "covered",
  ]);
});

for (const { width, height, theme } of profiles) {
  const profile = width + "x" + height + "-" + theme;
  test.describe(profile, () => {
    test.use({ viewport: { width, height }, isMobile: true, hasTouch: true });
    test("seeded mobile actions " + profile, async ({ page }, info) => {
      test.setTimeout(90000);
      await page.addInitScript(
        (theme) => localStorage.setItem("groovy.theme", theme),
        theme,
      );
      await page.goto("/?workspace=studio");
      await page.addStyleTag({ content: ":root{--workspace-inset:34px}" });
      const heading = (name: string) =>
        page.getByRole("heading", { name, exact: true });
      const capture = async (
        state: string,
        title: string,
        control: Locator,
        minimum = 44,
      ) => {
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(client(page)).toHaveValue("studio");
        await expect(heading(title)).toBeVisible();
        await expect(control).toBeVisible();
        if ((await control.evaluate(defects, minimum)).length) {
          await control.evaluate((el) =>
            el.scrollIntoView({ block: "center" }),
          );
        }
        await expect
          .poll(() => control.evaluate(defects, minimum), {
            message: state,
            timeout: 4000,
          })
          .toEqual([]);
        await info.attach(profile + "-" + state, {
          body: await page.screenshot({ animations: "disabled", scale: "css" }),
          contentType: "image/png",
        });
      };
      const nav = async (name: string) => {
        await button(page, "Open navigation").tap();
        await page
          .getByTestId("nav-drawer")
          .getByRole("button", { name, exact: true })
          .tap();
        await expect(page.getByRole("dialog")).toBeHidden();
      };
      await expect(heading("Sales overview")).toBeVisible();
      await button(page, "Open navigation").tap();
      const contacts = page
        .getByTestId("nav-drawer")
        .getByRole("button", { name: "Contacts", exact: true });
      await capture("drawer", "groovy.one", contacts);
      await contacts.tap();
      await expect(page.getByRole("dialog")).toBeHidden();
      await page.getByLabel("Filter contacts").fill("Maya");
      const card = page
        .getByTestId("data-table-cards")
        .locator("[data-row-id]")
        .filter({ hasText: "Maya Brooks" });
      const select = card.getByTestId("data-table-card-select");
      await capture("contact-cards", "Contacts", select);
      await select.tap();
      await expect(page.getByRole("toolbar")).toContainText(
        "Deal value · $8,400",
      );
      await capture("selection", "Contacts", button(page, "Clear selection"));
      await card.getByText("Maya Brooks", { exact: true }).tap();
      await expect(page.getByLabel("Full name")).toHaveValue("Maya Brooks");
      await capture(
        "contact-sheet",
        "Edit contact",
        button(page, "Save changes"),
      );
      // Chromium emulation has no OS keyboard. Exercise the same VisualViewport
      // resize and offset events a soft keyboard sends without reloading.
      const notes = page.getByLabel("Notes");
      await notes.fill("Draft above the keyboard");
      await page.evaluate(() => {
        const viewport = window.visualViewport!;
        Object.defineProperties(viewport, {
          height: { configurable: true, value: 440 },
          offsetTop: { configurable: true, value: 12 },
        });
        viewport.dispatchEvent(new Event("resize"));
      });
      const save = button(page, "Save changes");
      await expect
        .poll(() => save.evaluate((el) => el.getBoundingClientRect().bottom))
        .toBeLessThanOrEqual(452);
      await expect(notes).toBeFocused();
      await expect
        .poll(() =>
          notes.evaluate((el) => {
            const { top, bottom } = el.getBoundingClientRect();
            return (
              top >= 12 &&
              bottom <= 452 &&
              el.contains(
                document.elementFromPoint(innerWidth / 2, (top + bottom) / 2),
              )
            );
          }),
        )
        .toBe(true);
      await page.evaluate(() => {
        const viewport = window.visualViewport!;
        Reflect.deleteProperty(viewport, "height");
        Reflect.deleteProperty(viewport, "offsetTop");
        viewport.dispatchEvent(new Event("resize"));
      });
      await expect
        .poll(() => save.evaluate((el) => el.getBoundingClientRect().bottom))
        .toBeGreaterThan(452);
      await button(page, "Relationships & activity").tap();
      await page
        .getByLabel("Company name", { exact: true })
        .fill("Pine Studio");
      await capture(
        "relationships",
        "Edit contact",
        button(page, "Add company"),
      );
      await button(page, "Preferences").tap();
      await capture("preferences", "Edit contact", button(page, "Check again"));
      await button(page, "Back to details").tap();
      await button(page, "Cancel").tap();
      await expect(page.getByRole("dialog")).toBeHidden();
      await button(page, "Advanced filters").tap();
      await page.getByLabel("Match by").selectOption("phone");
      await page.getByLabel("Phone", { exact: true }).fill("+1 202 555 0100");
      await button(page, "Apply filter").tap();
      await expect(
        page.getByText("Page 1 · 1 displayed", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText("Maya Brooks", { exact: true }),
      ).toBeVisible();
      await capture("advanced-filter", "Contacts", button(page, "Save view"));
      await button(page, "Back to contacts").tap();
      await button(page, "Import CSV").tap();
      await page.getByLabel("Source system").fill("Booking records");
      await page.getByLabel("CSV file").setInputFiles({
        name: "contacts.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "Name,Phone,Email\nJules West,+12025550100,jules@example.test",
        ),
      });
      await button(page, "Preview import").tap();
      const decision = page.getByLabel("Row 1 decision");
      await decision.selectOption("new");
      await capture(
        "import-review",
        "Contacts",
        button(page, "Apply 1 decision"),
      );
      await nav("Pipeline");
      await page.getByLabel("Show stage").selectOption("qualified");
      await capture(
        "stage",
        "Sales pipeline",
        page.getByLabel("Move Eli Morgan"),
      );
      await button(page, "List").tap();
      await capture(
        "deal-list",
        "Sales pipeline",
        page.getByLabel("Move Eli Morgan"),
      );
      await page
        .locator("article")
        .filter({ hasText: "Eli Morgan" })
        .getByRole("button")
        .tap();
      await capture(
        "deal-details",
        "Brand identity",
        page.getByLabel("Move deal"),
      );
      await button(page, "Close details").tap();
      await page.getByLabel("Select Brand identity", { exact: true }).check();
      await page.getByLabel("Destination stage").selectOption("lost");
      await page.getByLabel("Batch loss reason").selectOption("timing");
      await capture(
        "bulk-move",
        "Sales pipeline",
        button(page, "Move selected"),
      );
      await button(page, "Clear selection").tap();
      await nav("Workday");
      await capture("workday", "Workday", button(page, "Add activity"));
      await button(page, "Add activity").tap();
      await capture("activity", "Workday", button(page, "Save activity"));
      await button(page, "Cancel").tap();
      await nav("Forms");
      await capture("form-editor", "Lead forms", page.getByLabel("Form title"));
      await capture(
        "form-preview",
        "Lead forms",
        button(page, "Validate preview"),
      );
      await button(page, "Review inquiries").tap();
      await capture(
        "inquiries",
        "Inquiry inbox",
        button(page, "Refresh inquiries"),
      );
      await page.getByText("Assignment settings", { exact: true }).tap();
      await capture(
        "coverage",
        "Inquiry inbox",
        button(page, "Save assignment settings"),
      );
      await button(page, "Publish form").tap();
      const link = page.getByRole("link", { name: "Open hosted form" });
      await expect(link).toBeVisible();
      const url = new URL((await link.getAttribute("href"))!);
      const path = "/api/intake?id=" + url.pathname.split("/").pop();
      const schema = await (await page.request.get(path)).json();
      const values: Record<string, string> = {
        name: "Held visitor",
        email: "held@example.test",
        company: "Synthetic",
      };
      const answers = Object.fromEntries(
        schema.fields.map((field: string) => [field, values[field]]),
      );
      const held = await page.request.post(path, {
        headers: { Origin: url.origin },
        data: {
          ...answers,
          consent: true,
          website: "synthetic.test",
          submissionId: crypto.randomUUID(),
        },
      });
      expect(held.status()).toBe(200);
      await button(page, "Withdraw form").tap();
      await expect(link).toHaveCount(0);
      await button(page, "Refresh inquiries").tap();
      await capture(
        "quarantine",
        "Inquiry inbox",
        button(page, "Release inquiry"),
      );
      await button(page, "Discard inquiry").tap();
      await expect(button(page, "Release inquiry")).toHaveCount(0);
      await nav("Integrations");
      const runway = page.getByRole("region", { name: "Runway", exact: true });
      await runway.getByRole("button", { name: "Set up" }).tap();
      await capture(
        "connection",
        "Provider connections",
        button(page, "Connect locally"),
      );
      const actions: string[] = [];
      await page.route("**/api/runway?*", async (route) => {
        if (route.request().method() === "GET")
          return route.fulfill({ json: { state: "available" } });
        actions.push(route.request().postDataJSON().action);
        return route.fulfill({
          json: {
            state: "quote",
            credits: 60,
            expiresAt: Date.now() + 300000,
            approval: "a".repeat(64),
          },
        });
      });
      await nav("Creative Studio");
      await page.getByRole("radio", { name: /Runway/ }).check();
      await capture(
        "brief",
        "New video brief",
        page.getByLabel(/Video prompt/),
      );
      await button(page, "Review paid render").tap();
      await capture(
        "paid-review",
        "New video brief",
        button(page, "Approve paid render"),
      );
      await button(page, "Cancel").tap();
      expect(actions).toEqual(["quote"]);
      await button(page, "Simulate estimate").tap();
      await expect(page.getByText("60 Runway credits")).toBeVisible();
      await capture(
        "quote",
        "Review estimate",
        button(page, "Confirm simulation"),
      );
      await button(page, "Confirm simulation").tap();
      await capture(
        "approval",
        "Review concept",
        button(page, "Approve concept"),
      );
      await button(page, "Approve concept").tap();
      await expect(heading("Concept approved")).toBeVisible();
      expect(await page.pageErrors()).toEqual([]);
    });
  });
}
