"use client";
import { useActionSignal } from "@/features/access/useActionSignal";
import { useEffect, useState } from "react";
import { RefreshCw, ContactRound, Milestone } from "lucide-react";
import { Button } from "@inflect/ui/components/ui/button";
import {
  AccessError,
  useSessionRequest,
  messageFor,
} from "@/features/access/request";
import type { JobSummary } from "@/server/types";
import s from "./Operations.module.css";

const names = {
  "contact.created": "Contact created",
  "contact.updated": "Contact updated",
  "preference.changed": "Contact preferences changed",
  "opportunity.stage_entered": "Deal entered stage",
};
const failures = {
  access_changed: "Access changed",
  lease_expired: "Worker timed out",
  temporary: "Temporary interruption",
  permanent: "Processing failed",
};
const states = {
  done: "Completed",
  queued: "Queued",
  paused: "Paused",
  dead: "Failed",
  running: "Running",
};
function denied(e: unknown) {
  return e instanceof AccessError && (e.status === 401 || e.status === 403);
}
export default function Operations({
  id,
  name,
  onDenied,
}: {
  id: string;
  name: string;
  onDenied: () => void;
}) {
  const request = useSessionRequest();
  const begin = useActionSignal();
  const [rows, setRows] = useState<JobSummary[]>();
  const [error, setError] = useState("");
  const [review, setReview] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const url = "/api/jobs?workspace=" + encodeURIComponent(id);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError("");
    request<JobSummary[]>(url, undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setRows(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setRows(undefined);
          if (denied(e)) onDenied();
          else setError(messageFor(e));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [url, refresh, onDenied, request]);
  async function retry(job: JobSummary) {
    setBusy(true);
    setError("");
    const signal = begin();
    try {
      const result = await request<JobSummary[]>(
        url,
        {
          id: job.id,
          generation: job.generation,
        },
        signal,
      );
      if (!signal.aborted) setRows(result);
    } catch (e) {
      if (signal.aborted) return;
      setRows(undefined);
      if (denied(e)) onDenied();
      else setError(messageFor(e));
    } finally {
      setReview(undefined);
      if (!signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      <div className={"groovy-head " + s.header}>
        <div>
          <h1>Operations</h1>
          <p>{name} · Local processing only</p>
        </div>
        <Button
          variant="secondary"
          icon={<RefreshCw />}
          disabled={busy}
          onClick={() => {
            setReview(undefined);
            setRefresh((r) => r + 1);
          }}
        >
          Refresh
        </Button>
      </div>
      <section
        className={"crm-panel " + s.list}
        aria-label="Background jobs"
        aria-busy={busy}
      >
        <div className={s.intro}>
          <h2>Background jobs</h2>
          <p>
            Up to 100 recent events, with paused and failed jobs first. The
            PostgreSQL worker records local receipts without contacting
            providers.
          </p>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !rows ? (
          <p role="status">Loading jobs…</p>
        ) : !rows.length ? (
          <p>No jobs yet. Create a contact or move a deal to see its events.</p>
        ) : (
          <ul>
            {rows.map((j) => {
              const Icon =
                j.kind === "opportunity.stage_entered"
                  ? Milestone
                  : ContactRound;
              return (
                <li key={j.id}>
                  <span className={s.icon}>
                    <Icon size={18} aria-hidden />
                  </span>
                  <div>
                    <strong>{names[j.kind]}</strong>
                    <p>
                      {new Date(j.createdAt).toLocaleString()} · {j.attempts} /
                      4 attempts
                    </p>
                    {j.failure && <p>{failures[j.failure]}</p>}
                  </div>
                  <span className={s.state} data-state={j.state}>
                    {states[j.state]}
                  </span>
                  {(j.state === "paused" || j.state === "dead") && (
                    <div className={s.review}>
                      {review === j.id ? (
                        <>
                          <p>
                            Retry this event for {name}? The worker will check
                            access again.
                          </p>
                          <Button
                            variant="secondary"
                            disabled={busy}
                            onClick={() => setReview(undefined)}
                          >
                            Cancel
                          </Button>
                          <Button disabled={busy} onClick={() => retry(j)}>
                            Confirm retry
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => setReview(j.id)}
                        >
                          Review
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
