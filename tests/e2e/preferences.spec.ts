import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("purpose withdrawal and erasure survive a preference export", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) =>
    page.getByRole("textbox", { name, exact: true });
  const select = (name: string) =>
    page.getByRole("combobox", { name, exact: true });
  const status = (text: string) =>
    expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();
  async function record(action: string, name: string) {
    await select("Record a change").selectOption(action);
    if (action !== "erasure")
      await expect(
        page
          .getByText("emma.rose@example.com", { exact: true })
          .filter({ visible: true })
          .first(),
      ).toBeVisible();
    await field("Evidence ID").fill("ticket-1");
    await field("Policy version").fill("v1");
    await button(name).click();
  }
  await page.goto("/?workspace=harbor&view=contacts");
  const person = page.getByText("Emma Rose", { exact: true });
  await person.click();
  await field("Notes").fill("Keep draft");
  await button("Preferences").click();
  await status("No consent recorded");
  await record("grant", "Grant consent");
  await status("Eligible for this purpose");
  await select("Purpose").selectOption("reminders");
  await status("No consent recorded");
  await select("Purpose").selectOption("marketing");
  await status("Eligible for this purpose");
  await record("withdraw", "Withdraw consent");
  await status("Consent withdrawn");
  await button("Back to details").click();
  await expect(field("Notes")).toHaveValue("Keep draft");
  await button("Preferences").click();
  await status("Consent withdrawn");
  await record("erasure", "Request erasure");
  await status("Erasure requested");
  await expect(select("Record a change")).toHaveCount(0);
  const download = page.waitForEvent("download");
  await button("Export preferences").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("contact-preferences.json");
  const data = JSON.parse(await readFile(await file.path(), "utf8"));
  expect(data.history.map((e: { kind: string }) => e.kind)).toEqual([
    "erasure",
    "withdraw",
    "grant",
  ]);
  expect(JSON.stringify(data)).not.toContain("Keep draft");
  await page.reload();
  await person.click();
  await button("Preferences").click();
  await status("Erasure requested");
  expect(await page.pageErrors()).toEqual([]);
});
