import { AccessError } from "@/features/access/request";
import type {
  Contact,
  ContactInput,
  ContactUpdate,
  CrmData,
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
  workspace: string,
  change?: ContactInput | ContactUpdate,
  signal?: AbortSignal,
): Promise<CrmData> {
  const url =
    "/api/crm" +
    (workspace ? "?workspace=" + encodeURIComponent(workspace) : "");
  const response = await fetch(url, {
    method: !change ? "GET" : "id" in change ? "PATCH" : "POST",
    headers: change ? { "Content-Type": "application/json" } : {},
    body: change && JSON.stringify(change),
    signal,
    cache: "no-store",
  });
  const result = await response.json();
  if (!response.ok)
    throw new AccessError(
      response.status,
      result.code,
      result.error || "Unable to load records",
    );
  return result;
}
