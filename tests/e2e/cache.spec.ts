import { expect, test, type APIResponse } from "@playwright/test";
import { sessionHeaders } from "./session-headers";

test.use({ trace: "off", screenshot: "off" });

function privateResponse(response: APIResponse) {
  const headers = response.headers();
  expect(headers["cache-control"]).toContain("private");
  expect(headers["cache-control"]).toContain("no-store");
  const vary = headers.vary.toLowerCase().split(/,\s*/);
  expect(vary).toEqual(expect.arrayContaining(["cookie", "x-groovy-session"]));
}

test("the production server keeps protected responses and denials out of shared caches", async ({
  page,
}) => {
  const headers = await sessionHeaders(page);
  const api = page.request;
  privateResponse(await api.get("/api/session"));
  const stale = { ...headers, "X-Groovy-Session": "expired" };
  for (const resource of ["crm", "team", "integrations", "jobs"]) {
    const url = "/api/" + resource + "?workspace=studio";
    const response = await api.get(url, { headers });
    expect(response.status()).toBe(200);
    privateResponse(response);
    expect(response.headers()["x-groovy-session"]).toBeUndefined();
    const denied = await api.get(url, { headers: stale });
    expect(denied.status()).toBe(401);
    privateResponse(denied);
    expect(await denied.json()).toMatchObject({ code: "SESSION_CHANGED" });
  }
  for (const resource of ["staff", "support", "portfolio"]) {
    const denied = await api.post("/api/" + resource, {
      headers: stale,
      data: {},
    });
    expect(denied.status()).toBe(401);
    privateResponse(denied);
    expect(await denied.json()).toMatchObject({ code: "SESSION_CHANGED" });
  }
});

test("losing staff or support permission closes the active panel and rechecks the client", async ({
  page,
}) => {
  await page.goto("/?workspace=studio");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  for (const [view, action, api] of [
    ["Clients", "Staff access", "staff"],
    ["Team", "Temporary support", "support"],
  ]) {
    await button(view).click();
    await page.route(
      "**/api/" + api,
      (route) =>
        route.fulfill({
          status: 403,
          json: { code: "ACCESS_DENIED", error: "Access denied." },
        }),
      { times: 1 },
    );
    await button(action).click();
    await expect(
      page.getByRole("heading", { name: "Sales overview" }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL("/?workspace=studio");
  }
});
