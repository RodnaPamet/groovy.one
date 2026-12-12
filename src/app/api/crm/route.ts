import { handleCrm } from "../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleCrm(request);
}

export const POST = GET;
export const PATCH = GET;
