import { test, expect } from "@playwright/test";

test("a completed follow-up promotes the next task and preserves outcomes", async ({
  page,
}) => {
  await page.goto("/?workspace=studio&view=workday");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByRole("button", { name: /^Missing next action/ }).click();
  const first = page.getByRole("article").first();
  await expect(first).toContainText("in stage");
  await first.getByRole("button", { name: "Schedule" }).click();
  await page.getByLabel("Activity", { exact: true }).fill("Discuss launch");
  await button("Save activity").click();
  const task = page.getByRole("article").filter({ hasText: "Discuss launch" });
  await expect(task).toContainText("· Next");
  await task.getByRole("button", { name: "Details" }).click();
  await page.getByLabel("Outcome").selectOption("qualified");
  await page.getByLabel("Next task (optional)").fill("Request signed brief");
  await button("Complete").click();
  await expect(
    page.getByRole("article").filter({ hasText: "Request signed brief" }),
  ).toContainText("· Next");
  await page.getByRole("button", { name: /^Completed ·/ }).click();
  await task.getByRole("button", { name: "Details" }).click();
  await button("Reopen").click();
  await page.getByRole("button", { name: /^Today ·/ }).click();
  await task.getByRole("button", { name: "Details" }).click();
  await expect(task).toContainText("completed qualified");
  await expect(task).toContainText("reopened");
  await page.reload();
  await expect(task).toBeVisible();
});
