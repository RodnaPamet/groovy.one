import { expect, type Page } from "@playwright/test";

export async function sessionHeaders(page: Page) {
  const response = await page.request.get("/api/session");
  expect(response.status()).toBe(200);
  const tag = response.headers()["x-groovy-session"];
  expect(tag).toBeTruthy();
  return { Origin: new URL(response.url()).origin, "X-Groovy-Session": tag };
}
