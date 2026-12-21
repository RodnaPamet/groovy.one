import { digest } from "./credentials";
import { type CrmStore, demoStore } from "./store";
import { CrmError, requireWorkspace } from "./validation";

export function checkAccess(request: Request, area: Area) {
  const url = new URL(request.url);
  const host = request.headers.get("host") || url.host;
  const expected = process.env.GROOVY_DEMO_ORIGIN;
  const protocol = expected ? new URL(expected).protocol : url.protocol;
  const origin = protocol + "//" + host;
  const allowed = expected
    ? origin === expected
    : /^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$/.test(host);
  const supplied = request.headers.get("origin");
  if (
    !allowed ||
    (request.method !== "GET" && !supplied) ||
    (supplied && supplied !== origin)
  ) {
    throw new CrmError(403, "ACCESS_DENIED", "Use the local demo origin.");
  }
  const ids = url.searchParams.getAll("workspace");
  const agencyScope =
    area === "portfolio" || area === "staff" || area === "support";
  if (agencyScope && ids.length)
    throw new CrmError(
      400,
      "INVALID_WORKSPACE",
      "Omit the workspace parameter.",
    );
  if (area === "session" || agencyScope) return { origin, workspace: "" };
  const optional = area === "crm" && request.method === "GET";
  if (ids.length > 1 || (!ids.length && !optional))
    throw new CrmError(400, "INVALID_WORKSPACE", "Select one workspace.");
  if (ids.length) requireWorkspace(ids[0]);
  return { origin, workspace: ids[0] ?? "" };
}

export async function readJson(request: Request, area: Area): Promise<unknown> {
  const limit = area === "imports" ? 256 : 32;
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    throw new CrmError(415, "INVALID_MEDIA_TYPE", "Use application/json.");
  }
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit * 1024) {
        await reader.cancel();
        throw new CrmError(
          413,
          "BODY_TOO_LARGE",
          "The request exceeds " + limit + " KiB.",
        );
      }
      chunks.push(value);
    }
  }
  try {
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    );
  } catch {
    throw new CrmError(400, "INVALID_JSON", "Enter a valid JSON object.");
  }
}

function json(data: unknown, status: number) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      Vary: "Cookie, X-Groovy-Session",
    },
  });
}

// This comparison binds the caller's page to its original login. The tag is
// distinct from the database lookup hash and cannot authenticate a request.
function sessionTag(token: string) {
  return digest("groovy.browser.v1:" + token);
}

function sessionCookie(headers: Headers) {
  const values = (headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith("groovy_session="));
  if (values.length > 1)
    throw new CrmError(
      401,
      "AMBIGUOUS_SESSION",
      "Clear the duplicate session cookies.",
    );
  return values[0]?.match(/^groovy_session=([A-Za-z0-9_-]{43})$/)?.[1] ?? "";
}

type Area =
  | "imports"
  | "pipelines"
  | "workday"
  | "forms"
  | "preferences"
  | "records"
  | "support"
  | "jobs"
  | "staff"
  | "portfolio"
  | "crm"
  | "session"
  | "team"
  | "runway"
  | "integrations";
export async function handleCrm(
  request: Request,
  getStore: () => Promise<CrmStore> = demoStore,
  area: Area = "crm",
) {
  try {
    const method = request.method;
    if (
      (method !== "GET" ||
        area === "portfolio" ||
        area === "staff" ||
        area === "support") &&
      method !== "POST" &&
      !(area === "crm" && method === "PATCH")
    ) {
      throw new CrmError(405, "METHOD_NOT_ALLOWED", "Unsupported method.");
    }
    const { workspace, origin } = checkAccess(request, area);
    const token = sessionCookie(request.headers);
    const body = method === "GET" ? undefined : await readJson(request, area);
    const protectedAction =
      area !== "session" ||
      (body as { action?: string } | null)?.action === "logout";
    if (
      protectedAction &&
      token &&
      request.headers.get("X-Groovy-Session") !== sessionTag(token)
    )
      throw new CrmError(
        401,
        "SESSION_CHANGED",
        "Your session changed. Reopen the workspace.",
      );
    const store = await getStore();
    if (area === "session") {
      const result = await store.session(token, body);
      const response = json(result.data, 200);
      if (method === "GET")
        response.headers.set("X-Groovy-Session", sessionTag(token));
      if (result.token !== undefined) {
        const secure = origin.startsWith("https://") ? "; Secure" : "";
        response.headers.set(
          "Set-Cookie",
          `groovy_session=${result.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${result.token ? 28800 : 0}${secure}`,
        );
      }
      return response;
    }
    if (area === "support") return json(await store.support(token, body), 200);
    if (area === "staff") return json(await store.staff(token, body), 200);
    if (area === "portfolio") {
      const { replay, ...result } = await store.provision(token, body);
      return json(result, replay ? 200 : 201);
    }
    if (area !== "crm")
      return json(await store.manage(token, workspace, area, body), 200);
    const snapshot = await store.execute(token, workspace, method, body);
    return json(snapshot, method === "POST" ? 201 : 200);
  } catch (error) {
    if (error instanceof CrmError)
      return json({ error: error.message, code: error.code }, error.status);
    // Never return database internals, encrypted payloads or submitted data.
    return json(
      {
        error: "Could not access the local CRM database.",
        code: "DATA_UNAVAILABLE",
      },
      500,
    );
  }
}
