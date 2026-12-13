import { handleCrm } from "../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleCrm(request, undefined, "preferences");
}
