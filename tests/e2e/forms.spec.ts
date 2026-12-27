import { test, expect } from "@playwright/test";

test("hosted embeds validate without staff access and expire on replacement", async ({
  page,
  browser,
}) => {
  const response = await page.goto("/?workspace=studio&view=forms");
  expect(response!.headers()["x-frame-options"]).toBe("DENY");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByRole("checkbox", { name: "Company" }).check();
  await button("Validate preview").click();
  const preview = page.getByRole("region", { name: "Form preview" });
  await expect(
    preview.getByRole("textbox", { name: /Full name/ }),
  ).toBeFocused();
  await expect(preview.getByText("Enter a valid email address.")).toBeVisible();
  await button("Publish form").click();
  await expect(page.getByText("Live · Version 1 · Consent 1")).toBeVisible();
  const url = await page
    .getByRole("link", { name: "Open hosted form" })
    .getAttribute("href");
  const visitor = await browser.newPage({
    viewport: { width: 360, height: 780 },
    storageState: { cookies: [], origins: [] },
  });
  try {
    const hosted = await visitor.goto(url!);
    expect(hosted!.headers()["x-frame-options"]).toBeUndefined();
    await expect(
      visitor.getByRole("button", { name: "Send inquiry" }),
    ).toBeVisible();
    const embed = await page.getByLabel("Embed code").inputValue();
    await visitor.setContent(
      embed.replace(url!, url! + "?utm_campaign=Summer"),
    );
    const frame = visitor.frameLocator("iframe");
    await frame.getByLabel("Full name").fill("Visitor");
    await frame.getByLabel("Email address").fill("zoe.bennett@example.com");
    await frame.getByLabel("Company").fill("Synthetic");
    await frame.getByRole("checkbox", { name: /I agree/ }).check();
    const optional = frame.getByRole("checkbox", { name: /measurement/ });
    await expect(optional).not.toBeChecked();
    await optional.check();
    // Drop the acknowledgement after the database accepts the request.
    const attempts: string[] = [];
    await visitor.route("**/api/intake?*", async (route) => {
      attempts.push(route.request().postDataJSON().submissionId);
      if (attempts.length === 1) {
        const original = await route.fetch();
        expect(original.ok()).toBe(true);
        await route.abort();
      } else await route.continue();
    });
    const send = frame.getByRole("button", { name: "Send inquiry" });
    await send.click();
    await expect(frame.getByText(/Could not confirm submission/)).toBeVisible();
    await send.click();
    await expect(frame.getByText(/inquiry was received/)).toBeVisible();
    expect(attempts).toHaveLength(2);
    expect(attempts[0]).toBeTruthy();
    expect(attempts[0]).toBe(attempts[1]);
    await visitor.unroute("**/api/intake?*");
    await button("Review inquiries").click();
    await expect(page.getByText("Source · Summer")).toBeVisible();
    await button("Process pending").click();
    await expect(page.getByText("Visitor · matched")).toBeVisible();
    await page.getByText("Consent and submission details").click();
    await expect(page.getByText(/Accepted v1/)).toBeVisible();
    await expect(
      page.getByText(/Manager alert · No eligible rep/),
    ).toBeVisible();
    await page.getByText("Assignment settings", { exact: true }).click();
    await page.getByRole("checkbox", { name: "You", exact: true }).check();
    await button("Save assignment settings").click();
    await expect(page.getByText(/Roster · 1 eligible/)).toBeVisible();
    await button("Retry unassigned").click();
    await expect(page.getByText(/Assigned to You/)).toBeVisible();
    await expect(button("Retry unassigned")).toHaveCount(0);
    await button("Close inquiries").click();
    await page
      .getByLabel("Consent text")
      .fill("Please respond to this inquiry.");
    await button("Publish replacement").click();
    await expect(page.getByText("Live · Version 2 · Consent 2")).toBeVisible();
    await visitor.goto(url!);
    await expect(visitor.getByText(/form has expired/)).toBeVisible();
    await button("Withdraw form").click();
    await expect(
      page.getByText("Withdrawn · Version 2 · Consent 2"),
    ).toBeVisible();
  } finally {
    await visitor.close();
  }
});
