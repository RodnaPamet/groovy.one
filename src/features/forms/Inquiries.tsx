import { useState } from "react";
import { Button } from "@inflect/ui/components/ui/button";
import {
  AccessError,
  messageFor,
  useSessionRequest,
} from "@/features/access/request";
import { Coverage } from "./Coverage";
import {
  type Settings,
  fields,
  labels,
  type Inquiry,
  type Touch,
} from "./schema";
import s from "./Forms.module.css";

function summary(touch: Touch | null) {
  if (!touch) return "No measurement";
  return (
    [
      touch.utm_campaign,
      touch.utm_source,
      touch.utm_medium,
      touch.utm_content,
      touch.utm_term,
      touch.domain,
    ]
      .filter(Boolean)
      .join(" · ") || "Direct"
  );
}

export function Inquiries({
  url,
  onDenied,
}: {
  url: string;
  onDenied: () => void;
}) {
  const request = useSessionRequest();
  const [entries, setEntries] = useState<Inquiry[]>();
  const [settings, setSettings] = useState<Settings>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load(
    action:
      "inbox" | "process" | "resolve" | "retry" | "configureRoute" | "screen",
    id?: string,
    contactId?: string,
    config?: object,
  ) {
    setBusy(true);
    setError("");
    try {
      const result = await request<{ entries: Inquiry[]; settings: Settings }>(
        url,
        {
          action,
          id,
          contactId,
          ...config,
        },
      );
      setSettings(result.settings);
      setEntries(result.entries);
    } catch (e) {
      setEntries(undefined);
      if (e instanceof AccessError && e.status === 403) onDenied();
      else setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }
  const waiting =
    entries?.filter((e) => e.contactId && !e.assignment?.owner).length ?? 0;
  const pending = entries?.filter((e) => e.decision === "pending").length ?? 0;
  return (
    <section className={s.inbox} aria-label="Inquiry review">
      <div className={s.actions}>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => load("inbox")}
        >
          {entries ? "Refresh inquiries" : "Review inquiries"}
        </Button>
        {entries && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => setEntries(undefined)}
          >
            Close inquiries
          </Button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {entries && settings && (
        <div className={s.card}>
          <h2>Inquiry inbox</h2>
          <p role="status">
            {entries.length} inquiries · {pending} pending ·{" "}
            {entries.filter((e) => e.decision === "review").length} awaiting
            review
          </p>
          <Coverage
            settings={settings}
            busy={busy}
            save={(config) =>
              load("configureRoute", undefined, undefined, config)
            }
          />
          <p>
            Roster ·{" "}
            {settings.roster.filter((id) => settings.people[id]).length}{" "}
            eligible · {settings.minutes} min response target
          </p>
          {waiting > 0 && (
            <>
              <h3>Manager inbox · {waiting} unassigned</h3>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => load("retry")}
              >
                Retry unassigned
              </Button>
            </>
          )}
          {pending > 0 && (
            <>
              <p>
                Processing links exact matches and creates contacts for new
                people. Conflicting details require review.
              </p>
              <Button disabled={busy} onClick={() => load("process")}>
                Process pending
              </Button>
            </>
          )}
          {entries.map((e) => (
            <article key={e.id} className={s.entry}>
              <h3>
                {e.answers.name || e.answers.email || e.answers.phone} ·{" "}
                {e.decision}
              </h3>
              <p>
                <time dateTime={e.at}>{new Date(e.at).toLocaleString()}</time> ·
                Form v{e.formVersion}
              </p>
              {fields.map(
                (f) =>
                  e.answers[f] && (
                    <div key={f}>
                      <strong>{labels[f]}</strong> {e.answers[f]}
                    </div>
                  ),
              )}
              {e.assignment && (
                <p>
                  {e.assignment.owner
                    ? "Assigned to " +
                      (settings.people[e.assignment.owner] ?? "inactive member")
                    : "Manager alert · " +
                      {
                        empty: "No eligible rep",
                        closed: "Outside coverage",
                        paused: "Pipeline paused",
                      }[e.assignment.reason!]}
                  <br />
                  Response due ·{" "}
                  <time dateTime={e.assignment.due}>
                    {new Date(e.assignment.due).toLocaleString()}
                  </time>
                </p>
              )}
              <p>Source · {summary(e.touch)}</p>
              {e.first && (
                <p>
                  First touch · {summary(e.first)}
                  <br />
                  Last touch · {summary(e.last)}
                </p>
              )}
              <details>
                <summary>Consent and submission details</summary>
                <p>
                  Accepted v{e.consentVersion} · {e.consent}
                </p>
                {e.assignment?.deal && <p>Deal · {e.assignment.deal}</p>}
                <p>Submission · {e.submissionId}</p>
                {e.contactId && <p>Contact · {e.contactId}</p>}
                {e.touch && (
                  <p>
                    Measurement · {e.touch.policy} · {e.touch.ref}
                  </p>
                )}
              </details>
              {e.decision === "quarantine" && (
                <>
                  <p>
                    Held for possible spam. Release returns this inquiry to
                    pending. Discard removes it from the inbox.
                  </p>
                  <div className={s.actions}>
                    <Button
                      disabled={busy}
                      onClick={() =>
                        load("screen", e.id, undefined, { result: "released" })
                      }
                    >
                      Release inquiry
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        load("screen", e.id, undefined, { result: "discarded" })
                      }
                    >
                      Discard inquiry
                    </Button>
                  </div>
                </>
              )}
              {e.decision === "review" && (
                <>
                  <p>
                    Verify the matching contact before linking. Existing contact
                    details will stay unchanged.
                  </p>
                  {e.candidates.map((c) => (
                    <Button
                      variant="secondary"
                      className={s.match}
                      key={c.id}
                      disabled={busy}
                      onClick={() => load("resolve", e.id, c.id)}
                    >
                      Link to {c.name} · {c.id.slice(0, 8)}
                    </Button>
                  ))}
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
