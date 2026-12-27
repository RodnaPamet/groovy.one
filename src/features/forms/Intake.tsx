"use client";
import { useEffect, useState, useRef } from "react";
import { Button } from "@inflect/ui/components/ui/button";
import {
  answers,
  labels,
  touchSchema,
  type Definition,
  type Published,
} from "./schema";
import s from "./Forms.module.css";
function measure(id: string) {
  const params = new URLSearchParams(location.search);
  const domain = document.referrer
    ? touchSchema.shape.domain.safeParse(new URL(document.referrer).hostname)
        .data
    : undefined;
  return touchSchema.safeParse({
    policy: "optional-v1",
    allowed: true,
    domain,
    ref: params.get("ref") ?? id,
    ...Object.fromEntries(
      ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]
        .filter((k) => params.has(k))
        .map((k) => [k, params.get(k)]),
    ),
  }).data;
}
export function Intake({ form, id }: { form: Definition; id?: string }) {
  const submissionId = useRef("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  if (submitted)
    return <p role="status">Thank you. Your inquiry was received.</p>;
  return (
    <form
      className={s.card}
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (pending) return;
        const element = e.currentTarget;
        const entries = new FormData(element);
        const website = entries.get("website") || undefined;
        entries.delete("website");
        const allowed = entries.has("measurement");
        entries.delete("measurement");
        const result = answers(form).safeParse({
          ...Object.fromEntries(entries),
          consent: entries.has("consent"),
        });
        setMessage("");
        if (!result.success) {
          const problems: Record<string, string> = {};
          for (const issue of result.error.issues) {
            const field = String(issue.path[0]);
            problems[field] =
              field === "email"
                ? "Enter a valid email address."
                : field === "phone"
                  ? "Use + followed by the country code and number."
                  : field === "consent"
                    ? "Please confirm before submitting."
                    : "Complete this field.";
          }
          setErrors(problems);
          (
            element.elements.namedItem(Object.keys(problems)[0]) as HTMLElement
          )?.focus();
          return;
        }
        setErrors({});
        if (!id) {
          setMessage("Preview validated. Nothing was sent.");
          return;
        }
        setPending(true);
        submissionId.current ||= crypto.randomUUID();
        try {
          const response = await fetch(
            "/api/intake?id=" + encodeURIComponent(id),
            {
              method: "POST",
              credentials: "omit",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...result.data,
                website,
                submissionId: submissionId.current,
                touch: allowed ? measure(id) : undefined,
              }),
            },
          );
          if (response.ok) setSubmitted(true);
          else setMessage((await response.json()).error);
        } catch {
          setMessage(
            "Could not confirm submission. Please check your connection.",
          );
        } finally {
          setPending(false);
        }
      }}
    >
      <h2>{form.title}</h2>
      {id && (
        <input
          hidden
          tabIndex={-1}
          aria-hidden="true"
          name="website"
          autoComplete="off"
        />
      )}
      <p>All fields are required unless marked optional.</p>
      {form.fields.map((field) => {
        const props = {
          name: field,
          required: true,
          "aria-invalid": !!errors[field],
          "aria-describedby": errors[field] ? "error-" + field : undefined,
        };
        return (
          <label key={field}>
            {labels[field]}
            {field === "message" ? (
              <textarea {...props} maxLength={2000} />
            ) : (
              <input
                {...props}
                maxLength={
                  { name: 140, phone: 16, email: 254, company: 160 }[field]
                }
                type={
                  field === "email"
                    ? "email"
                    : field === "phone"
                      ? "tel"
                      : "text"
                }
                placeholder={field === "phone" ? "+12025550123" : undefined}
              />
            )}
            {errors[field] && (
              <small role="alert" id={"error-" + field}>
                {errors[field]}
              </small>
            )}
          </label>
        );
      })}
      <label className={s.check}>
        <input
          name="consent"
          type="checkbox"
          required
          aria-invalid={!!errors.consent}
          aria-describedby={errors.consent ? "consent-error" : undefined}
        />
        {form.consent}
      </label>
      {errors.consent && (
        <small role="alert" id="consent-error">
          {errors.consent}
        </small>
      )}
      <label className={s.check}>
        <input type="checkbox" name="measurement" />
        Allow campaign and referring domain measurement (optional)
      </label>
      {message && <p role="alert">{message}</p>}
      <Button type="submit" disabled={pending}>
        {id ? "Send inquiry" : "Validate preview"}
      </Button>
    </form>
  );
}
export function Hosted({ id }: { id: string }) {
  const [form, setForm] = useState<Published>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/intake?id=" + encodeURIComponent(id), {
      credentials: "omit",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (res.ok && data.id === id) setForm(data);
        else setError(data.error || "Form unavailable.");
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Form unavailable. Please try again.");
      });
    return () => controller.abort();
  }, [id]);
  return (
    <main className={s.hosted}>
      {form ? (
        <Intake form={form} id={id} />
      ) : (
        <p role="status">{error || "Loading form…"}</p>
      )}
    </main>
  );
}
