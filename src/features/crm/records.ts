import { AccessError, type SessionRequest } from "@/features/access/request";
import type {
  Contact,
  ContactInput,
  ContactUpdate,
  CrmData,
  Workspace,
} from "@/server/types";

export const money = (amount: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
export const total = (rows: Contact[]) =>
  rows.reduce((sum, c) => sum + Math.round(c.opportunity.value * 100), 0) / 100;
export const initials = (s: string) =>
  s
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
export const matches = (c: Contact, q: string) =>
  [
    c.name,
    c.company,
    c.owner,
    c.email,
    c.phone,
    c.source,
    c.opportunity.title,
  ].some((field) => field.toLowerCase().includes(q.trim().toLowerCase()));

export async function records(
  request: SessionRequest,
  workspace: Workspace,
  change: ContactInput | ContactUpdate | undefined,
): Promise<CrmData> {
  const url = "/api/crm?workspace=" + encodeURIComponent(workspace.id);
  const result = await request<CrmData>(
    url,
    change,
    undefined,
    change && "id" in change ? "PATCH" : undefined,
  );
  const scope = result.workspaces.find((w) => w.id === workspace.id);
  if (
    result.workspaceId !== workspace.id ||
    scope?.agencyId !== workspace.agencyId ||
    scope.role !== workspace.role
  )
    throw new AccessError(403, "SCOPE_CHANGED", "Workspace access changed.");
  return result;
}
