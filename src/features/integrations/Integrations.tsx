"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@inflect/ui/components/ui/button";
import { Card } from "@inflect/ui/components/ui/card";
import {
  Activity,
  CircleCheck,
  Clapperboard,
  Film,
  FlaskConical,
  KeyRound,
  LockKeyhole,
  Pause,
  Play,
  Plug,
  RefreshCw,
  Unplug,
} from "lucide-react";
import { AccessError, useSessionRequest } from "@/features/access/request";
import type { Failure } from "@/server/providers";
import type { Integration } from "@/server/integrations";
import s from "./Integrations.module.css";

type Props = {
  workspaceId: string;
  workspaceName: string;
  onDenied: () => void;
};
type Action = Integration["history"][number]["action"];
type Send = (data: Record<string, unknown>) => void;
const events: Record<Action, string> = {
  connect: "Connected locally",
  reauthorize: "Reauthorized",
  probe: "Local check",
  rotate: "Keys rotated",
  pause: "Paused",
  resume: "Resumed",
  disconnect: "Disconnected",
};
const advice: Record<Failure, string> = {
  invalid_credentials:
    "Credentials could not be verified. Reauthorize this connection.",
  access_denied: "Access denied. Review the selected account or project.",
  balance: "Balance unavailable. Check the provider account.",
  rate_limited: "Check limit reached. Wait a minute before retrying.",
  unavailable:
    "Provider unavailable. Retry later or reauthorize with a different demo target.",
  timeout: "The check timed out. Retry later.",
  bad_response: "Unexpected provider response. Retry later.",
};
const health = {
  unchecked: "Check pending",
  verified: "Local check passed",
  failed: "Local check failed",
};
const stamp = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

function Connection({
  item,
  send,
  busy,
  workspaceName,
}: {
  workspaceName: string;
  item: Integration;
  send: Send;
  busy: boolean;
}) {
  const [dialog, setDialog] = useState<
    "connect" | "reauthorize" | "rotate" | "disconnect"
  >();
  const [target, setTarget] = useState("primary-1024");
  const isScenario = item.provider === "scenario";
  const label = isScenario ? "Project" : "Account";
  const linked = item.state !== "disconnected";
  const paused = item.state === "paused";
  const failure =
    item.health === "failed" &&
    item.history.find((event) => event.action === "probe")?.failure;
  const Icon = isScenario ? Film : Clapperboard;

  function act(action: Action) {
    send({
      action,
      provider: item.provider,
      revision: item.revision,
      ...((action === "connect" || action === "reauthorize") && {
        config: { [label.toLowerCase()]: "demo-" + target },
      }),
    });
  }

  return (
    <Card as="section" aria-label={item.name} className={s.card} density="none">
      <div className={s.heading}>
        <div className={s.mark}>
          <Icon size={20} />
        </div>
        <div className={s.name}>
          <h2>{item.name}</h2>
          <p>
            {isScenario ? "Veo 3.1 Fast · 16:9" : "Kling 3.0 Standard · 9:16"}
          </p>
        </div>
        <span className={s.badge} data-state={item.state}>
          {paused ? "Paused" : linked ? "Local only" : "Disconnected"}
        </span>
      </div>
      <dl className={s.detail}>
        <div>
          <dt>{label}</dt>
          <dd>{item.target ?? "Unassigned"}</dd>
        </div>
        <div>
          <dt>Owner</dt>
          <dd>
            {item.ownerId ? "Admin · " + item.ownerId.slice(-8) : "Unassigned"}
          </dd>
        </div>
        <div>
          <dt>Permissions</dt>
          <dd>{linked ? "Local checks only" : "None"}</dd>
        </div>
        <div>
          <dt>Credential health</dt>
          <dd className={s.health} data-health={item.health}>
            {item.health === "verified" && <CircleCheck size={14} />}
            {linked ? health[item.health] : "No credentials"}
          </dd>
        </div>
        <div>
          <dt>Last check</dt>
          <dd>{item.testedAt ? stamp(item.testedAt) : "Never"}</dd>
        </div>
      </dl>

      {failure && (
        <div role="status" className={s.error}>
          {advice[failure]}
        </div>
      )}
      {dialog ? (
        <form
          className={s.confirm}
          onSubmit={(event) => {
            event.preventDefault();
            act(dialog);
          }}
        >
          <strong className="break-words">{workspaceName}</strong>
          {(dialog === "connect" || dialog === "reauthorize") && (
            <>
              <label>
                Demo {label.toLowerCase()}
                <select
                  required
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  disabled={busy}
                >
                  {dialog === "reauthorize" && (
                    <option value="">Choose a {label.toLowerCase()}</option>
                  )}
                  <option value="primary-1024">
                    Primary {label.toLowerCase()} · 1024
                  </option>
                  <option value="reserve-4073">
                    Reserve {label.toLowerCase()} · 4073
                  </option>
                  <option value="offline-5030">Simulate outage · 5030</option>
                </select>
              </label>
              <p>
                {dialog === "reauthorize" &&
                  "You will own the new connection. Pending checks for the previous connection will expire. "}
                Only local checks are allowed. Sending, syncing and paid renders
                are disabled.
              </p>
            </>
          )}
          {dialog === "rotate" && (
            <p>
              Replace the stored demo keys. Run a fresh local check after
              rotation.
            </p>
          )}
          {dialog === "disconnect" && (
            <p>
              Remove the encrypted settings and demo keys from this workspace.
              The activity history stays available.
            </p>
          )}
          <div className={s.buttons}>
            <Button
              type="submit"
              disabled={busy || (dialog === "reauthorize" && !target)}
              variant={dialog === "disconnect" ? "destructive" : "primary"}
            >
              {dialog === "connect"
                ? "Connect locally"
                : dialog === "reauthorize"
                  ? "Confirm reauthorization"
                  : dialog === "rotate"
                    ? "Confirm rotation"
                    : "Confirm disconnect"}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setDialog(undefined)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className={s.buttons}>
          {linked ? (
            <>
              {!paused && (
                <Button
                  disabled={busy}
                  icon={<Activity />}
                  onClick={() => act("probe")}
                >
                  Test connection
                </Button>
              )}
              <Button
                disabled={busy}
                variant="secondary"
                icon={paused ? <Play /> : <Pause />}
                onClick={() => act(paused ? "resume" : "pause")}
              >
                {paused ? "Resume" : "Pause"}
              </Button>
              <Button
                disabled={busy}
                variant="secondary"
                icon={<KeyRound />}
                onClick={() => setDialog("rotate")}
              >
                Rotate keys
              </Button>
              <Button
                disabled={busy}
                variant="secondary"
                icon={<RefreshCw />}
                onClick={() => {
                  setTarget("");
                  setDialog("reauthorize");
                }}
              >
                Reauthorize
              </Button>
              <Button
                disabled={busy}
                variant="ghost"
                icon={<Unplug />}
                onClick={() => setDialog("disconnect")}
              >
                Disconnect
              </Button>
            </>
          ) : (
            <Button
              disabled={busy}
              icon={<Plug />}
              onClick={() => setDialog("connect")}
            >
              Set up
            </Button>
          )}
        </div>
      )}
      <details className={s.history}>
        <summary>Activity history · Revision {item.revision}</summary>
        {item.history.length === 0 ? (
          <p>No changes yet.</p>
        ) : (
          <ol>
            {item.history.map((event) => (
              <li key={event.revision}>
                <span>
                  {event.failure
                    ? advice[event.failure]
                    : event.action === "probe"
                      ? "Credential check · " + event.health
                      : events[event.action]}
                </span>
                <small>
                  Admin · {event.actorId.slice(-8)} · {stamp(event.occurredAt)}
                  {event.checkId && (
                    <>
                      {" "}
                      · {event.elapsedMs} ms · Check {event.checkId.slice(-8)}
                    </>
                  )}
                </small>
              </li>
            ))}
          </ol>
        )}
      </details>
    </Card>
  );
}

function Catalogue({ workspaceId, workspaceName, onDenied }: Props) {
  const api = useSessionRequest();
  const [items, setItems] = useState<Integration[]>([]);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState("");
  const endpoint =
    "/api/integrations?workspace=" + encodeURIComponent(workspaceId);
  const pending = useRef<AbortController | null>(null);
  const deny = useRef(onDenied);
  useEffect(() => {
    deny.current = onDenied;
  }, [onDenied]);

  async function request(body?: Record<string, unknown>) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setProblem("");
    try {
      const data = await api<Integration[]>(endpoint, body, controller.signal);
      if (!controller.signal.aborted) setItems(data);
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (
        reason instanceof AccessError &&
        (reason.status === 401 || reason.status === 403)
      ) {
        setItems([]);
        deny.current();
      } else {
        setProblem(
          reason instanceof AccessError
            ? reason.message
            : "Could not verify the connection state. Refresh before retrying.",
        );
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  useEffect(() => {
    void request();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [endpoint, api]);

  return (
    <section className={s.page} aria-labelledby="registry-title">
      <header className="groovy-head">
        <div>
          <h1 id="registry-title">Provider connections</h1>
          <p>Manage video integrations for {workspaceName}.</p>
        </div>
        <Button
          variant="secondary"
          disabled={busy}
          icon={<RefreshCw />}
          onClick={() => request()}
        >
          Refresh
        </Button>
      </header>
      <div className={s.notice}>
        <FlaskConical size={18} />
        <p>
          <b>Local simulation.</b> The server generates sample keys. Checks test
          encrypted settings and a simulated provider response. No requests
          reach the providers.
        </p>
      </div>
      {problem && (
        <div role="alert" className={s.error}>
          {problem}
        </div>
      )}
      <div className={s.grid} aria-busy={busy} aria-live="polite">
        {busy && !items.length && <p role="status">Loading connections…</p>}
        {items.map((item) => (
          <Connection
            key={item.provider + "-" + item.revision}
            item={item}
            workspaceName={workspaceName}
            busy={busy}
            send={request}
          />
        ))}
      </div>
      <p className={s.footer}>
        <LockKeyhole size={15} /> Workspace administrators can manage
        connections. Activity history excludes keys and configuration values.
      </p>
    </section>
  );
}

export default function Integrations(props: Props) {
  return <Catalogue key={props.workspaceId} {...props} />;
}
