"use client";
import { useEffect, useState } from "react";
import { Button } from "@inflect/ui/components/ui/button";
import { answers, labels, type Definition, type Published } from "./schema";
import s from "./Forms.module.css";
export function Intake({ form, id }: { form: Definition; id?: string }) {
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
        try {
          const response = await fetch(
            "/api/intake?id=" + encodeURIComponent(id),
            {
              method: "POST",
              credentials: "omit",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(result.data),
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
      <p>All fields are required.</p>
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
