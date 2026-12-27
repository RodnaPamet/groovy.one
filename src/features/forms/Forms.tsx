import { useEffect, useState } from "react";
import { Button } from "@inflect/ui/components/ui/button";
import { AccessError, useSessionRequest } from "@/features/access/request";
import {
  definition,
  fields,
  labels,
  type Definition,
  type Published,
} from "./schema";
import { Inquiries } from "./Inquiries";
import { Intake } from "./Intake";
import s from "./Forms.module.css";
const initial: Definition = {
  title: "Request a consultation",
  fields: ["name", "email"],
  consent: "I agree to be contacted about this inquiry.",
};
export function Forms({
  workspace,
  onDenied,
}: {
  workspace: string;
  onDenied: () => void;
}) {
  const request = useSessionRequest();
  const url = "/api/forms?workspace=" + encodeURIComponent(workspace);
  const [last, setLast] = useState<Published | null>();
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request<{ form: Published | null }>(
      url,
      { action: "read" },
      controller.signal,
    )
      .then(({ form }) => {
        setLast(form);
        setForm(
          form
            ? { title: form.title, consent: form.consent, fields: form.fields }
            : initial,
        );
        setError("");
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (e instanceof AccessError && e.status === 403) onDenied();
        else setError("Unable to load forms.");
      });
    return () => controller.abort();
  }, [request, url, onDenied, refresh]);
  async function change(action: "publish" | "withdraw") {
    setBusy(true);
    setError("");
    try {
      const result = await request<{ form: Published }>(url, {
        action,
        previous: last?.id ?? null,
        form: action === "publish" ? form : undefined,
      });
      setLast(result.form);
    } catch (e) {
      if (e instanceof AccessError && e.status === 403) onDenied();
      else
        setError(
          e instanceof AccessError
            ? e.message
            : "Unable to confirm publication.",
        );
    } finally {
      setBusy(false);
    }
  }
  const valid = definition.safeParse(form);
  const link = last?.active ? window.location.origin + "/f/" + last.id : "";
  return (
    <>
      <div className="groovy-head">
        <div>
          <h1>Lead forms</h1>
          <p>
            One live form per client. Publishing replaces the previous link.
          </p>
        </div>
      </div>
      {last !== undefined && (
        <Inquiries key={url} url={url} onDenied={onDenied} />
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <Button variant="secondary" onClick={() => reload((v) => v + 1)}>
            Reload form
          </Button>
        </p>
      )}
      {last === undefined ? (
        !error && <p role="status">Loading…</p>
      ) : (
        <div className={s.grid}>
          <section className={s.card}>
            <h2>Form editor</h2>
            <label>
              Form title
              <input
                maxLength={100}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </label>
            <fieldset>
              <legend>Required fields</legend>
              {fields.map((f) => (
                <label className={s.check} key={f}>
                  <input
                    type="checkbox"
                    checked={form.fields.includes(f)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        fields: fields.filter((k) =>
                          k === f ? e.target.checked : form.fields.includes(k),
                        ),
                      })
                    }
                  />
                  {labels[f]}
                </label>
              ))}
            </fieldset>
            <label>
              Consent text
              <textarea
                maxLength={600}
                value={form.consent}
                onChange={(e) => setForm({ ...form, consent: e.target.value })}
              />
            </label>
            {!valid.success && (
              <p role="alert">
                Add a title, consent text and at least one email or phone field.
              </p>
            )}
            <Button
              disabled={busy || !valid.success}
              onClick={() => change("publish")}
            >
              {link ? "Publish replacement" : "Publish form"}
            </Button>
            {last && (
              <p role="status">
                {link ? "Live" : "Withdrawn"} · Version {last.version} · Consent{" "}
                {last.consentVersion}
              </p>
            )}
            {link && (
              <>
                <a href={link} target="_blank" rel="noopener noreferrer">
                  Open hosted form
                </a>
                <label>
                  Embed code
                  <textarea
                    readOnly
                    onFocus={(e) => e.target.select()}
                    value={
                      '<iframe title="Inquiry" src="' +
                      link +
                      '" width="100%" height="760" loading="lazy"></iframe>'
                    }
                  />
                </label>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => change("withdraw")}
                >
                  Withdraw form
                </Button>
              </>
            )}
          </section>
          <section aria-label="Form preview">
            <p className={s.preview}>Preview · submissions disabled</p>
            {valid.success && (
              <Intake
                key={JSON.stringify(valid.data.fields)}
                form={valid.data}
              />
            )}
          </section>
        </div>
      )}
    </>
  );
}
