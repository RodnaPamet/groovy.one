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
    await visitor.setContent(embed);
    const frame = visitor.frameLocator("iframe");
    await frame.getByLabel("Full name").fill("Visitor");
    await frame.getByLabel("Email address").fill("inquiry@example.test");
    await frame.getByLabel("Company").fill("Synthetic");
    await frame.getByRole("checkbox").check();
    await frame.getByRole("button", { name: "Send inquiry" }).click();
    await expect(frame.getByText(/inquiry was received/)).toBeVisible();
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
