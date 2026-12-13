import { expect, test } from "@playwright/test";

test("CSV mapping and review resume without merging shared phones", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const label = (name: string) =>
    page.getByRole(
      name === "CSV file"
        ? "button"
        : name === "Source system"
          ? "textbox"
          : "combobox",
      { name, exact: true },
    );
  await page.goto("/?workspace=studio");
  await button("Clients").click();
  await button("New agency").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Agency name").fill("Import Sandbox");
  await dialog.getByLabel("Client name").fill("Spring Salon");
  await button("Create agency").click();
  await expect(
    label("Client workspace").locator("option:checked"),
  ).toContainText("Spring Salon");
  await button("Contacts").click();
  await page.setViewportSize({ width: 390, height: 844 });
  const csv =
    'customer;source_id;email;phone;ignored\r\n"Pat; Rose";001;pat@example.test;020 7946 0101;DO_NOT_UPLOAD\r\nJo Smith;002;jo@example.test;02079460101;hidden\r\nError token;003;bad;123;hidden';
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/imports?")) requests.push(r.postData()!);
  });
  async function stage() {
    await button("Import CSV").click();
    await label("Separator").selectOption(";");
    const upload = (buffer: Buffer) =>
      label("CSV file").setInputFiles({
        name: "contacts.csv",
        mimeType: "text/csv",
        buffer,
      });
    await upload(
      Buffer.from("name;email\nPerson;sample@example.test", "utf16le"),
    );
    await expect(page.getByText(/Use a UTF-8 CSV/)).toBeVisible();
    await expect(button("Preview import")).toHaveCount(0);
    await upload(Buffer.from([0xff, 0xff]));
    await expect(page.getByText(/Use a UTF-8 CSV/)).toBeVisible();
    await upload(Buffer.from(csv));
    await label("Full name").selectOption("0");
    await label("Source system").fill("Legacy");
    await label("Phone region").selectOption("GB");
    await button("Preview import").click();
    await expect(page.getByText("Review import · Legacy")).toBeVisible();
  }
  await stage();
  await expect(page.getByText("Pat; Rose", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/001 · pat@example.test · \+442079460101/),
  ).toBeVisible();
  await expect(page.getByText("Error token")).toHaveCount(0);
  await expect(
    page.getByText("Resolve the earlier matching row first"),
  ).toBeVisible();
  await button("Apply 2 decisions").click();
  await expect(
    page.getByText("1 created · 1 rejected · 1 review"),
  ).toBeVisible();
  await page.reload();
  await stage();
  await expect(
    page.getByText("1 created · 1 rejected · 1 review"),
  ).toBeVisible();
  await label("Row 2 decision").selectOption({
    label: "Keep Pat; Rose (phone)",
  });
  await expect(page.getByText(/Keep Pat; Rose, existing values/)).toBeVisible();
  await label("Row 2 decision").selectOption("new");
  await button("Apply 1 decision").click();
  await expect(page.getByText("2 created · 1 rejected")).toBeVisible();
  await button("Back to contacts").click();
  await expect(page.getByText("2 people in Spring Salon")).toBeVisible();
  for (const n of ["Pat; Rose pat@example.test", "Jo Smith jo@example.test"])
    await expect(button(n)).toHaveCount(1);
  await page.clock.install();
  await button("Import CSV").click();
  await label("CSV file").setInputFiles({
    name: "expiring.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Name,Email\nSam,expiry@example.test"),
  });
  await expect(button("Preview import")).toBeVisible();
  await page.clock.fastForward(901000);
  await expect(page.getByText(/Preview expired/)).toBeVisible();
  await expect(button("Preview import")).toHaveCount(0);
  expect(requests.length).toBe(4);
  expect(requests.join("")).not.toContain("DO_NOT_UPLOAD");
  expect(await page.pageErrors()).toEqual([]);
});
