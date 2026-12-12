import { sessionHeaders } from "./session-headers";
import { test, expect } from "@playwright/test";

test("operations displays client events without contact text on phone and desktop", async ({
  page,
}) => {
  await page.goto("/?workspace=studio");
  const name = "Ops Canary";
  const created = await page.request.post("/api/crm?workspace=studio", {
    headers: await sessionHeaders(page),
    data: { name },
  });
  expect(created.status()).toBe(201);
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  const panel = page.getByRole("region", { name: "Background jobs" });
  await expect(panel.getByText("Contact created").first()).toBeVisible();
  await expect(panel).not.toContainText(name);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(panel).toHaveAttribute("aria-busy", "false");
  await expect(panel.getByText("Queued").first()).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
