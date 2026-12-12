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

test("on a phone a Scenario outage can be resolved and a Runway key rotated independently", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  const diagnostics: string[] = [];
  const requests: string[] = [];
  const external: string[] = [];
  page.on("console", (message) => diagnostics.push(message.text()));
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== baseURL) {
      external.push(url.origin);
      return route.abort();
    }
    if (url.pathname === "/api/integrations")
      requests.push(request.postData() ?? "");
    return route.continue();
  });
  const provider = page.getByRole("region", { name: "Scenario", exact: true });
  const press = async (name: string) =>
    provider.getByRole("button", { name, exact: true }).click();
  const project = provider.getByLabel("Demo project");
  const health = provider.locator("dd[data-health]");
  await page.goto("/");
  await page
    .getByRole("button", { name: "Open navigation", exact: true })
    .click();
  await page.getByRole("button", { name: "Integrations", exact: true }).click();
  await press("Set up");
  await project.selectOption("offline-5030");
  await press("Connect locally");
  await expect(provider.getByText("Local checks only")).toBeVisible();
  await press("Test connection");
  await expect(health).toHaveText("Local check failed");
  await expect(provider.getByRole("status")).toContainText(
    "Provider unavailable",
  );
  await press("Reauthorize");
  await expect(
    provider.getByRole("button", { name: "Confirm reauthorization" }),
  ).toBeDisabled();
  await project.selectOption("reserve-4073");
  await press("Confirm reauthorization");
  await expect(provider.getByText("••••4073")).toBeVisible();
  await expect(health).toHaveText("Check pending");
  await press("Test connection");
  await expect(health).toHaveText("Local check passed");
  await provider.getByText(/Activity history/).click();
  await expect(provider.getByRole("listitem")).toHaveCount(4);
  await expect(provider.getByText(/ms · Check/)).toHaveCount(2);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await press("Disconnect");
  await press("Confirm disconnect");
  await expect(health).toHaveText("No credentials");
  const runway = page.getByRole("region", { name: "Runway", exact: true });
  const clickRunway = (name: string) =>
    runway.getByRole("button", { name, exact: true }).click();
  await clickRunway("Set up");
  await runway.getByLabel("Demo organization").selectOption("reserve-4073");
  await clickRunway("Connect locally");
  await expect(runway.getByText("••••4073")).toBeVisible();
  await clickRunway("Test connection");
  await expect(runway.locator("dd[data-health]")).toHaveText(
    "Local check passed",
  );
  await clickRunway("Rotate keys");
  await clickRunway("Confirm rotation");
  await expect(runway.getByText("Check pending")).toBeVisible();
  await clickRunway("Disconnect");
  await clickRunway("Confirm disconnect");
  await expect(runway.getByText("No credentials")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  expect(external).toEqual([]);
  expect(requests.join(" ")).not.toMatch(/credentials|apiKey|keyId|secret/);
  expect(diagnostics.join(" ")).not.toMatch(/demo-|keyId|secret|_enc/);
  expect(await page.pageErrors()).toEqual([]);
});
