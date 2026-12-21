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
