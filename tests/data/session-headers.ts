import { digest } from "../../src/server/credentials";

// Direct route tests already own the fixture cookie. Browser tests obtain
// the tag from GET /api/session exactly as the application does.
export function sessionHeaders(cookie: string) {
  return {
    cookie,
    "X-Groovy-Session": digest("groovy.browser.v1:" + cookie.split("=")[1]),
  };
}
