"use client";

import { useEffect, useState } from "react";
import { Button } from "@inflect/ui/components/ui/button";
import { AccessError, useSessionRequest } from "@/features/access/request";
import type { RunwayView } from "@/server/runway";
import s from "./Studio.module.css";

const results = {
  unknown:
    "Submission unconfirmed. Check Runway usage before authorizing any further spend.",
  running: "Submitted. Check status at least five seconds apart.",
  succeeded:
    "Video ready at Runway. Use the task ID to retrieve it through the API.",
  failed:
    "Runway reported a failed task. Review usage before starting another.",
  canceled: "Runway canceled this task.",
};

export default function RunwayPilot({
  workspace,
  prompt,
}: {
  workspace: string;
  prompt: string;
}) {
  const request = useSessionRequest();
  const url = "/api/runway?workspace=" + encodeURIComponent(workspace);
  const [view, setView] = useState<RunwayView>();
  const [reviewed, setReviewed] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    request<RunwayView>(url, undefined, controller.signal)
      .then(setView)
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not check Runway access.");
      });
    return () => controller.abort();
  }, [url, request]);

  async function send(body?: object) {
    setBusy(true);
    setError("");
    try {
      const result = await request<RunwayView>(url, body);
      setView(result);
      if (result.state === "quote") setReviewed(prompt);
    } catch (e) {
      setView(undefined);
      setError(
        e instanceof AccessError
          ? e.message
          : "Request interrupted. Check status before continuing.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (view?.state === "disabled")
    return <p>Runway API disabled. Simulations stay local.</p>;
  return (
    <section className={s.pilot} aria-label="Runway API">
      <h2>Runway API · Paid generation</h2>
      {error && <p role="alert">{error}</p>}
      {!view &&
        (error ? (
          <Button type="button" disabled={busy} onClick={() => send()}>
            Check Runway status
          </Button>
        ) : (
          <p>Checking access…</p>
        ))}
      {(view?.state === "available" ||
        (view?.state === "quote" && reviewed !== prompt)) && (
        <>
          <p>
            Review a separate live request for one 5-second Gen-4.5 clip.
            Reviewing costs no credits.
          </p>
          <Button
            type="button"
            variant="secondary"
            disabled={busy || !prompt.trim()}
            onClick={() => send({ action: "quote", prompt })}
          >
            Review paid render
          </Button>
        </>
      )}
      {view?.state === "quote" && reviewed === prompt && (
        <>
          <p>{reviewed}</p>
          <strong>
            Live Gen-4.5 · 5s · 1280 × 720 · Estimated {view.credits} Runway
            credits
          </strong>
          <p>
            Approval sends only this prompt and preset to Runway and can incur
            charges. The estimate expires in five minutes. Check your account
            pricing first.
          </p>
          <div className={s.row}>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => setView({ state: "available" })}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                send({
                  action: "submit",
                  prompt: reviewed,
                  approveCredits: view.credits,
                  approval: view.approval,
                  expiresAt: view.expiresAt,
                })
              }
            >
              Approve paid render
            </Button>
          </div>
        </>
      )}
      {view && "task" in view && (
        <>
          <p role="status">{results[view.state]}</p>
          {view.task && <p>Task ID · {view.task}</p>}
          {view.state === "running" && (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => send({ action: "refresh" })}
            >
              Check task status
            </Button>
          )}
        </>
      )}
    </section>
  );
}
