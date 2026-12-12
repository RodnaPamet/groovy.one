import { handleCrm } from "../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleCrm(request, undefined, "session");
}

export const POST = GET;
