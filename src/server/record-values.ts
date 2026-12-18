import { z } from "zod";
import type { WorkspaceCrypto } from "./protection";

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\0]+$/);
const value = z.union([z.boolean(), z.number().finite(), text(500)]);
const email = text(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
const normalize = (s: string) => s.trim().toLowerCase();
export function normalizePhone(s: string) {
  const n = s.replace(/[ ().-]/g, "");
  return /^\+[1-9]\d{6,14}$/.test(n) ? n : null;
}
export function phoneIndex(crypto: WorkspaceCrypto, phone: string) {
  const n = normalizePhone(phone);
  return n ? crypto.exactIndex("phone", n) : null;
}
export function verifyPhoneIndex(
  crypto: WorkspaceCrypto,
  phone: string,
  stored: Uint8Array | null,
) {
  const digest = phoneIndex(crypto, phone);
  if (digest ? !stored || !digest.equals(stored) : stored !== null)
    throw Error("Invalid phone index");
}
const phone = text(50).refine(normalizePhone);
const points = [
  z.strictObject({ kind: z.literal("email"), value: email }),
  z.strictObject({ kind: z.literal("phone"), value: phone }),
  z.strictObject({ kind: z.literal("tag"), value: text(60) }),
] as const;
const field = {
  kind: z.literal("field"),
  name: text(60),
  restricted: z.boolean(),
};
export const filterSchema = z.discriminatedUnion("kind", [
  ...points,
  z.strictObject({ kind: z.literal("all") }),
  z.strictObject({ kind: z.literal("link"), companyId: z.uuid() }),
  z.strictObject({ ...field, value: value.optional() }),
]);
export const itemSchema = z.discriminatedUnion("kind", [
  ...points,
  z.strictObject({ ...field, value }),
  z.strictObject({
    kind: z.literal("link"),
    role: z.enum(["Billing", "Decision maker", "Employee", "Partner"]),
  }),
  z.strictObject({ kind: z.literal("note"), value: text(4000) }),
  z.strictObject({
    kind: z.literal("view"),
    name: text(60),
    filter: filterSchema,
  }),
]);
export const outcome = z.enum([
  "connected",
  "qualified",
  "declined",
  "no_response",
]);
export const workSchema = z.strictObject({
  origin: z.uuid(),
  revision: z.int().positive(),
  dealId: z.uuid().nullable(),
  title: text(240),
  due: z.iso.date().nullable(),
  owner: z.uuid().nullable(),
  result: outcome.nullable(),
  event: z.enum([
    "scheduled",
    "note",
    "snoozed",
    "assigned",
    "completed",
    "reopened",
  ]),
});
// Only the workday service can write structured events. The generic add
// command continues to parse the original strict note schema.
const storedItem = z.union([
  itemSchema,
  z.strictObject({
    kind: z.literal("note"),
    value: text(4000),
    work: workSchema,
  }),
]);
export type Item = z.infer<typeof itemSchema>;
export type Filter = z.infer<typeof filterSchema>;
export type Row = {
  id: string;
  actor_id: string;
  contact_id: string | null;
  company_id: string | null;
  kind: Item["kind"];
  restricted: boolean;
  created_at: Date;
  work_id?: string | null;
  revision?: number | null;
  deal_id?: string | null;
  payload_enc: Uint8Array;
  label_index: Uint8Array | null;
  value_index: Uint8Array | null;
};
export function restricted(item: Item | Filter): boolean {
  return item.kind === "field"
    ? item.restricted
    : item.kind === "view" && restricted(item.filter);
}
export function indexes(crypto: WorkspaceCrypto, item: Item | Filter) {
  const hash = crypto.exactIndex;
  switch (item.kind) {
    case "field": {
      const key = normalize(item.name);
      return [
        hash("field", key),
        item.value === undefined ? null : hash("field", key, item.value),
      ];
    }
    case "tag":
      return [null, hash("tag", normalize(item.value))];
    case "phone":
      return [null, phoneIndex(crypto, item.value)];
    case "email":
      return [null, crypto.emailIndex(item.value)];
    case "link":
      return [null, "role" in item ? hash("link", item.role) : null];
    default:
      return [null, null];
  }
}

export function coordinates(
  row: Pick<
    Row,
    "id" | "actor_id" | "kind" | "contact_id" | "company_id" | "restricted"
  >,
) {
  return JSON.stringify([
    row.id,
    row.actor_id,
    row.kind,
    row.contact_id,
    row.company_id,
    row.restricted,
  ]);
}
export function openItem(crypto: WorkspaceCrypto, row: Row) {
  const item = storedItem.parse(
    JSON.parse(
      crypto.open(coordinates(row), "record.payload", row.payload_enc),
    ),
  );
  const [label, match] = indexes(crypto, item);
  const same = (a: Uint8Array | null, b: Uint8Array | null) =>
    a === null ? b === null : b !== null && Buffer.from(a).equals(b);
  if (
    !same(label, row.label_index) ||
    !same(match, row.value_index) ||
    ("work" in item
      ? item.work.origin !== row.work_id ||
        item.work.revision !== row.revision ||
        item.work.dealId !== row.deal_id
      : !!row.work_id) ||
    item.kind !== row.kind ||
    restricted(item) !== row.restricted
  )
    throw Error("Invalid record indexes");
  return item;
}
