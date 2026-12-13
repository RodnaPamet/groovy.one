import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("billing links and a saved false filter survive rotation and reload", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const label = (name: string) =>
    page.getByRole(
      ["Add to contact", "Field value", "Value type", "Match by"].includes(name)
        ? "combobox"
        : "textbox",
      { name, exact: true },
    );
  await page.goto("/?workspace=harbor&view=contacts");
  const person = page.getByText("Emma Rose", { exact: true });
  await person.click();
  await label("Notes").fill("Unsaved draft");
  await button("Relationships & activity").click();
  for (const name of ["Grove Dental", "Lakeside Dental"]) {
    await label("Company name").fill(name);
    await button("Add company").click();
    await expect(
      page.getByText(name, { exact: true }).filter({ visible: true }),
    ).toBeVisible();
  }
  await expect(page.getByText("Billing contact", { exact: true })).toHaveCount(
    2,
  );
  await label("Add to contact").selectOption("field");
  await label("Field name").fill("Renewal");
  await label("Value type").selectOption("boolean");
  await label("Field value").selectOption("false");
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Add custom field").click();
  await expect(page.getByText("false", { exact: true })).toBeVisible();
  await label("Add to contact").selectOption("note");
  await label("Timeline note").fill("Confirmed both billing addresses");
  await button("Add note").click();
  await expect(
    page.getByText("Confirmed both billing addresses"),
  ).toBeVisible();
  await button("Back to details").click();
  await expect(label("Notes")).toHaveValue("Unsaved draft");
  await button("Cancel").click();
  await button("Advanced filters").click();
  await label("Match by").selectOption("phone");
  await label("Phone").fill("555");
  await expect(button("Export page as JSON")).toHaveCount(0);
  await button("Apply filter").click();
  await expect(
    page.getByRole("alert").filter({ hasText: "international phone" }),
  ).toBeVisible();
  await label("Match by").selectOption("field");
  await label("Field name").fill("Renewal");
  await label("Value type").selectOption("boolean");
  await label("Field value").selectOption("false");
  await button("Apply filter").click();
  await expect(
    page.getByText("Page 1 · 1 displayed", { exact: true }),
  ).toBeVisible();
  await button("Save view").click();
  await label("View name").fill("Renewals off");
  await button("Save applied filter").click();
  await expect(button("Renewals off")).toBeVisible();
  await page.reload();
  await button("Advanced filters").click();
  await button("Renewals off").click();
  await expect(
    page.getByText("Page 1 · 1 displayed", { exact: true }),
  ).toBeVisible();
  await expect(person).toBeVisible();
  const download = page.waitForEvent("download");
  await button("Export page as JSON").click();
  const data = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  expect(data.records).toHaveLength(1);
  expect(data.records[0].fields[0].value).toBe(false);
  await button("Delete view Renewals off").click();
  await expect(button("Renewals off")).toHaveCount(0);
  expect(await page.pageErrors()).toEqual([]);
});
