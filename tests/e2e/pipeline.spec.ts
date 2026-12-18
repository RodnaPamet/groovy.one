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

test("one hundred transitions keep scoped totals and keyboard moves consistent", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/?workspace=studio");
  const headers = await sessionHeaders(page);
  const call = async (data: object, status = 200) => {
    const response = await page.request.post(
      "/api/pipelines?workspace=studio",
      { headers, data },
    );
    expect(response.status()).toBe(status);
    return response.json();
  };
  const { pipeline } = await call({
    action: "createPipeline",
    name: "Services",
  });
  const initial = await call({ action: "board" });
  const stages: string[] = initial.stages
    .filter((s: { pipeline_id: string }) => s.pipeline_id === pipeline)
    .map((s: { id: string }) => s.id);
  const expected: { id: string; stage: number; version: number }[] = [];
  for (let i = 0; i < 5; i++) {
    const { id } = await call({
      action: "createDeal",
      contactId: initial.deals[0].contactId,
      stageId: stages[0],
      title: "Service " + i,
      amountMinor: 100 + i,
      currency: i < 2 ? "JPY" : "EUR",
      probability: 50,
    });
    expected.push({ id, stage: 0, version: 1 });
  }
  let seed = 7363;
  function random(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  }
  for (let i = 0; i < 100; i++) {
    const row = expected[random(expected.length)];
    row.stage = (row.stage + 1 + random(3)) % 4;
    const change = {
      action: "move",
      id: row.id,
      version: row.version,
      stageId: stages[row.stage],
      lossReason: row.stage === 3 ? "timing" : undefined,
    };
    await call(change);
    row.version++;
    if (i % 5 === 0)
      await call(
        {
          ...change,
          stageId: stages[(row.stage + 1) % 3],
          lossReason: undefined,
        },
        409,
      );
  }
  const result = await call({ action: "board" });
  for (const row of expected) {
    const actual = result.deals.find((d: { id: string }) => d.id === row.id);
    expect(actual.stageId).toBe(stages[row.stage]);
    expect(actual.visits).toHaveLength(row.version);
    expect(actual.version).toBe(row.version);
  }
  await page.goto("/?workspace=studio&view=pipeline");
  await page.getByLabel("Deal pipeline").selectOption(pipeline);
  const ids = () =>
    page
      .locator("[data-deal]")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute("data-deal")).sort(),
      );
  const baseline = expected.map((d) => d.id).sort();
  expect(await ids()).toEqual(baseline);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("List").click();
  expect(await ids()).toEqual(baseline);
  const summary = page.getByRole("status").filter({ hasText: "5 deals" });
  await expect(summary).toContainText("JPY 201");
  await expect(summary).toContainText("EUR 3.09");
  for (const i of [0, 1]) {
    const check = page.getByLabel("Select Service " + i);
    await check.focus();
    await page.keyboard.press("Space");
  }
  const target = [0, 1, 2].find(
    (i) => i !== expected[0].stage && i !== expected[1].stage,
  )!;
  const destination = page.getByLabel("Destination stage");
  await destination.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(destination).toHaveValue(stages[target]);
  await button("Move selected").focus();
  await page.keyboard.press("Enter");
  await expect(button("Move selected")).toBeHidden();
  for (const i of [0, 1])
    await expect(page.getByLabel("Move Service " + i)).toHaveValue(
      stages[target],
    );
  const move = page.getByLabel("Move Service 0");
  await page.route("**/api/pipelines?*", async (route) => {
    if (route.request().postDataJSON().action === "move") await route.abort();
    else await route.continue();
  });
  await move.focus();
  const prior = await move.boundingBox();
  await page.keyboard.press(target === 0 ? "ArrowDown" : "ArrowUp");
  await expect(page.getByText(/Move could not be confirmed/)).toBeVisible();
  await expect(move).toBeFocused();
  await expect(move).toHaveValue(stages[target]);
  expect((await move.boundingBox())?.x).toBe(prior?.x);
  expect(await ids()).toEqual(baseline);
});
