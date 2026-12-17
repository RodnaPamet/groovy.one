import { test, expect } from "@playwright/test";
import { sessionHeaders } from "./session-headers";

test("deal views preserve filters and recover a stale move", async ({
  page,
  context,
}) => {
  await page.goto("/?workspace=studio");
  const headers = await sessionHeaders(page);
  const call = async (data: object) => {
    const response = await page.request.post(
      "/api/pipelines?workspace=studio",
      { headers, data },
    );
    expect(response.status()).toBe(200);
    return response.json();
  };
  const { pipeline } = await call({
    action: "createPipeline",
    name: "Expansion",
  });
  const { deals, stages } = await call({ action: "board" });
  const [start, review, won, lost] = stages.filter(
    (s: { pipeline_id: string }) => s.pipeline_id === pipeline,
  );
  const { id } = await call({
    action: "createDeal",
    contactId: deals[0].contactId,
    stageId: start.id,
    title: "Pilot extension",
    currency: "KWD",
    amountMinor: 12345,
    probability: 42,
  });
  await page.getByRole("button", { name: "Pipeline", exact: true }).click();
  await page.getByLabel("Deal pipeline").selectOption(pipeline);
  await page.getByLabel("My deals").check();
  await page.getByRole("button", { name: "Save filters" }).click();
  const card = page.locator('[data-deal="' + id + '"]');
  await expect(card).toContainText("12.345");
  const other = await context.newPage();
  await other.goto(page.url());
  const stale = other.getByLabel("Move Pilot extension");
  await expect(stale).toHaveValue(start.id);
  await card.dragTo(page.getByRole("heading", { name: /^Review/ }));
  const stage = page.getByLabel("Move Pilot extension");
  await expect(stage).toHaveValue(review.id);
  await stale.selectOption(won.id);
  await expect(
    other.getByRole("alert").filter({ hasText: "This deal changed" }),
  ).toBeVisible();
  await expect(stale).toHaveValue(review.id);
  await other.close();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(stage).toHaveValue(review.id);
  await card.getByRole("button").click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Move deal").selectOption(lost.id);
  await sheet.getByRole("button", { name: "Move", exact: true }).click();
  await sheet.getByLabel("Loss reason").selectOption("price");
  await sheet.getByRole("button", { name: "Mark lost" }).click();
  await expect(sheet).toContainText("Loss reason · price");
  await sheet.getByRole("button", { name: "Close details" }).click();
  await expect(sheet).toBeHidden();
  await stage.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(stage).toHaveValue(start.id);
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await expect(stage).toHaveValue(start.id);
  await page.reload();
  await expect(page.getByLabel("My deals")).toBeChecked();
  await expect(stage).toHaveValue(start.id);
});
