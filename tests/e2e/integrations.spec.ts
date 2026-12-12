import { expect, test } from "@playwright/test";

test("provider setup stays local and belongs to the selected client", async ({
  page,
  baseURL,
}) => {
  const unexpected: string[] = [];
  await page.route("**/*", (route) => {
    const { origin } = new URL(route.request().url());
    if (origin === baseURL) return route.continue();
    unexpected.push(origin);
    return route.abort();
  });
  const panel = page.getByRole("button", { name: "Integrations", exact: true });
  const higgsfield = page.getByRole("region", {
    name: "Higgsfield",
    exact: true,
  });
  const scenario = page.getByRole("region", { name: "Scenario", exact: true });
  const action = (name: string) =>
    higgsfield.getByRole("button", { name, exact: true });
  const switchClient = page.getByLabel("Client workspace");
  const health = higgsfield.locator("dd[data-health]");
  await page.goto("/");
  await panel.click();
  await expect(
    page.getByRole("heading", { name: "Provider connections" }),
  ).toBeVisible();

  await action("Set up").click();
  await action("Connect locally").click();
  await action("Test connection").click();
  await expect(health).toHaveText("Local check passed");
  await expect(scenario.getByRole("button", { name: "Set up" })).toBeVisible();
  await action("Rotate keys").click();
  await action("Confirm rotation").click();
  await expect(health).toHaveText("Check pending");
  await action("Pause").click();
  await expect(action("Resume")).toBeVisible();

  await switchClient.selectOption("harbor");
  await expect(page.getByText("Emma Rose", { exact: true })).toBeVisible();
  await panel.click();
  await expect(action("Set up")).toBeVisible();
  await switchClient.selectOption("studio");
  await expect(
    page.getByRole("heading", { name: "Sales overview" }),
  ).toBeVisible();
  await panel.click();
  await action("Resume").click();
  await action("Disconnect").click();
  await action("Confirm disconnect").click();
  await expect(action("Set up")).toBeVisible();
  await expect(health).toHaveText("No credentials");
  await higgsfield.getByText(/Activity history/).click();
  await expect(higgsfield.getByRole("listitem")).toHaveCount(6);
  expect(unexpected).toEqual([]);
  expect(await page.pageErrors()).toEqual([]);
});
