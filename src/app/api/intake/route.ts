import { z } from "zod";
import { checkAccess, readJson } from "../../../server/http";
import { demoStore } from "../../../server/store";
import { CrmError } from "../../../server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(request: Request) {
  const respond = (data: unknown, status: number) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  try {
    checkAccess(request, "portfolio");
    const params = new URL(request.url).searchParams;
    const id = z.uuid().safeParse(params.get("id"));
    if (!id.success || params.size !== 1)
      throw new CrmError(400, "INVALID_LINK", "Invalid form link.");
    const body =
      request.method === "GET" ? undefined : await readJson(request, "forms");
    return respond(await (await demoStore()).intake(id.data, body), 200);
  } catch (e) {
    if (e instanceof CrmError) return respond({ error: e.message }, e.status);
    return respond({ error: "Form unavailable. Try again later." }, 503);
  }
}
export { handle as GET, handle as POST };
