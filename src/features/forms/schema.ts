import { z } from "zod";
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\0]+$/);
export const fields = ["name", "email", "phone", "company", "message"] as const;
export type Field = (typeof fields)[number];
export const labels = {
  name: "Full name",
  email: "Email address",
  phone: "Phone number",
  company: "Company",
  message: "Message",
};
export const definition = z.strictObject({
  title: text(100),
  consent: text(600),
  fields: z
    .array(z.enum(fields))
    .min(1)
    .max(fields.length)
    .refine(
      (a) =>
        new Set(a).size === a.length &&
        (a.includes("email") || a.includes("phone")),
    ),
});
export type Definition = z.infer<typeof definition>;
export type Published = Definition & {
  id: string;
  version: number;
  consentVersion: number;
  active: boolean;
};
const rules = {
  name: text(140),
  email: z.string().trim().max(254).pipe(z.email()),
  phone: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{6,14}$/),
  company: text(160),
  message: text(2000),
};
export function answers(form: Definition) {
  return z.strictObject({
    ...Object.fromEntries(form.fields.map((f) => [f, rules[f]])),
    consent: z.literal(true),
  });
}

const parameter = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[\p{L}\p{N} ._~-]+$/u);
export const touchSchema = z.strictObject({
  policy: z.literal("optional-v1"),
  allowed: z.literal(true),
  utm_source: parameter.optional(),
  utm_medium: parameter.optional(),
  utm_campaign: parameter.optional(),
  utm_content: parameter.optional(),
  utm_term: parameter.optional(),
  domain: z
    .string()
    .toLowerCase()
    .max(253)
    .regex(/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/)
    .optional(),
  ref: z.uuid().optional(),
});
export type Touch = z.infer<typeof touchSchema>;
export type Settings = {
  revision: number;
  roster: string[];
  start: number;
  end: number;
  minutes: number;
  zone: string;
  people: Record<string, string>;
};
export type Inquiry = {
  assignment: {
    owner: string | null;
    deal: string | null;
    due: string;
    reason: string | null;
    alert: string | null;
    assigned: string | null;
  } | null;
  id: string;
  submissionId: string;
  at: string;
  decision: string;
  contactId: string | null;
  formVersion: number;
  consentVersion: number;
  consent: string;
  answers: Partial<Record<Field, string>>;
  candidates: { id: string; name: string }[];
  touch: Touch | null;
  first: Touch | null;
  last: Touch | null;
};
