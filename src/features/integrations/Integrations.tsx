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
import type { Integration } from "@/server/integrations";
import s from "./Integrations.module.css";

type Props = { workspaceId: string; workspaceName: string; onDenied: () => void };
type Action = Integration["history"][number]["action"];
type Send = (data: Record<string, unknown>) => void;
const events: Record<Action, string> = {
  connect: "Connected locally",
  probe: "Local check",
  rotate: "Keys rotated",
  pause: "Paused",
  resume: "Resumed",
  disconnect: "Disconnected",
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

function Connection({ item, send, busy, workspaceName }: { workspaceName: string; item: Integration; send: Send; busy: boolean }) {
  const [dialog, setDialog] = useState<"connect" | "rotate" | "disconnect">();
  const [target, setTarget] = useState("primary-1024");
  const isScenario = item.provider === "scenario";
  const label = isScenario ? "Project" : "Account";
  const linked = item.state !== "disconnected";
  const paused = item.state === "paused";
  const Icon = isScenario ? Film : Clapperboard;

  function act(action: Action) {
    // Limit this demo to local settings and fresh synthetic credentials.
    const demo = () => "demo-" + crypto.randomUUID();
    send({
      action,
      provider: item.provider,
      revision: item.revision,
      ...(action === "connect" && { config: { [label.toLowerCase()]: "demo-" + target } }),
      ...((action === "connect" || action === "rotate") && {
        credentials: { keyId: demo(), secret: demo() },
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
          <p>{isScenario ? "Veo 3.1 Fast · 16:9" : "Kling 3.0 Standard · 9:16"}</p>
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
          <dd>{item.ownerId ? "Admin · " + item.ownerId.slice(-8) : "Unassigned"}</dd>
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

      {dialog ? (
        <form
          className={s.confirm}
          onSubmit={(event) => {
            event.preventDefault();
            act(dialog);
          }}
        >
          <strong className="break-words">{workspaceName}</strong>
          {dialog === "connect" && (
            <>
              <label>
                Demo {label.toLowerCase()}
                <select
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  disabled={busy}
                >
                  <option value="primary-1024">Primary {label.toLowerCase()} · 1024</option>
                  <option value="reserve-4073">Reserve {label.toLowerCase()} · 4073</option>
                </select>
              </label>
              <p>
                Access is limited to checking encrypted demo keys. Live renders and billing are disabled.
              </p>
            </>
          )}
          {dialog === "rotate" && (
            <p>Replace the stored demo keys. Run a fresh local check after rotation.</p>
          )}
          {dialog === "disconnect" && (
            <p>
              Remove the encrypted settings and demo keys from this workspace. The activity history stays
              available.
            </p>
          )}
          <div className={s.buttons}>
            <Button
              type="submit"
              disabled={busy}
              variant={dialog === "disconnect" ? "destructive" : "primary"}
            >
              {dialog === "connect"
                ? "Connect locally"
                : dialog === "rotate"
                  ? "Confirm rotation"
                  : "Confirm disconnect"}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setDialog(undefined)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className={s.buttons}>
          {linked ? (
            <>
              {!paused && (
                <Button disabled={busy} icon={<Activity />} onClick={() => act("probe")}>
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
                variant="ghost"
                icon={<Unplug />}
                onClick={() => setDialog("disconnect")}
              >
                Disconnect
              </Button>
            </>
          ) : (
            <Button disabled={busy} icon={<Plug />} onClick={() => setDialog("connect")}>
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
                  {event.action === "probe"
                    ? "Credential check · " + event.health
                    : events[event.action]}
                </span>
                <small>
                  Admin · {event.actorId.slice(-8)} · {stamp(event.occurredAt)}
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
  const [items, setItems] = useState<Integration[]>([]);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState("");
  const endpoint = "/api/integrations?workspace=" + encodeURIComponent(workspaceId);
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
      const result = await fetch(endpoint, {
        signal: controller.signal,
        cache: "no-store",
        ...(body && {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      });
      if (controller.signal.aborted) return;
      if (result.status === 401 || result.status === 403) {
        setItems([]);
        deny.current();
        return;
      }
      const data = await result.json();
      if (controller.signal.aborted) return;
      if (!result.ok) setProblem(data.error || "Refresh and try again.");
      else setItems(data);
    } catch {
      if (!controller.signal.aborted)
        setProblem("Could not verify the connection state. Refresh before retrying.");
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
  }, [endpoint]);

  return (
    <section className={s.page} aria-labelledby="registry-title">
      <header className="groovy-head">
        <div>
          <h1 id="registry-title">Provider connections</h1>
          <p>Manage video integrations for {workspaceName}.</p>
        </div>
        <Button variant="secondary" disabled={busy} icon={<RefreshCw />} onClick={() => request()}>
          Refresh
        </Button>
      </header>
      <div className={s.notice}>
        <FlaskConical size={18} />
        <p>
          <b>Local simulation.</b> Only sample credentials are stored. Checks verify local encryption and
          settings. No requests reach the providers.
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
          <Connection key={item.provider + "-" + item.revision} item={item} workspaceName={workspaceName} busy={busy} send={request} />
        ))}
      </div>
      <p className={s.footer}>
        <LockKeyhole size={15} /> Workspace administrators can manage connections. Activity history
        excludes keys and configuration values.
      </p>
    </section>
  );
}

export default function Integrations(props: Props) {
  return <Catalogue key={props.workspaceId} {...props} />;
}
