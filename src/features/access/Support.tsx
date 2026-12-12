"use client";
import { useActionSignal } from "@/features/access/useActionSignal";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ShieldCheck, ArrowRight, LogOut } from "lucide-react";
import { Button } from "@inflect/ui/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { AccessError, messageFor, useSessionRequest } from "./request";
import type { SupportGrant, SupportView } from "@/server/types";
import s from "./Support.module.css";

const endpoint = "/api/support";
const time = (g: SupportGrant) =>
  new Date(g.expires).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
type AdminProps = {
  workspace: string;
  name: string;
  onDenied: () => void;
};
export function SupportAdmin(props: AdminProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className={s.launch}>
      <Button
        ref={trigger}
        variant="secondary"
        icon={<ShieldCheck />}
        onClick={() => setOpen(true)}
      >
        Temporary support
      </Button>
      {open && (
        <GrantPanel
          {...props}
          close={() => {
            setOpen(false);
            requestAnimationFrame(() => trigger.current?.focus());
          }}
        />
      )}
    </div>
  );
}
function GrantPanel({
  workspace,
  name,
  close,
  onDenied,
}: AdminProps & { close: () => void }) {
  const request = useSessionRequest();
  const [grants, setGrants] = useState<SupportGrant[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<SupportGrant[]>(
      endpoint,
      { action: "list", workspace },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) setGrants(result);
      })
      .catch((reason) => {
        if (controller.signal.aborted) return;
        if (reason instanceof AccessError && reason.status === 403) onDenied();
        else setError(messageFor(reason));
      });
    const timer = setInterval(
      () =>
        setGrants((rows) =>
          rows?.filter((r) => Date.parse(r.expires) > Date.now()),
        ),
      1000,
    );
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [workspace, request, onDenied]);
  const begin = useActionSignal();
  async function send(cmd: object, form?: HTMLFormElement) {
    setBusy(true);
    setError("");
    setNotice("");
    const signal = begin();
    try {
      const grants = await request<SupportGrant[]>(
        endpoint,
        { ...cmd, workspace },
        signal,
      );
      if (signal.aborted) return;
      setGrants(grants);
      setNotice(form ? "Read-only access approved." : "Access revoked.");
      form?.reset();
    } catch (reason) {
      if (signal.aborted) return;
      if (reason instanceof AccessError && reason.status === 403) onDenied();
      else setError(messageFor(reason));
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  function approve(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    void send(
      {
        action: "approve",
        email: data.get("email"),
        minutes: Number(data.get("minutes")),
        reason: data.get("reason"),
      },
      e.currentTarget,
    );
  }
  return (
    <Sheet
      open
      size="md"
      title="Temporary support"
      dismissible={!busy}
      onOpenChange={(state) => {
        if (!state && !busy) close();
      }}
    >
      <Sheet.Header
        title="Temporary support"
        description={name}
        showCloseButton={!busy}
      />
      <Sheet.Body>
        <div className={s.form}>
          <p>
            Allow an enrolled operator to read contacts and deals in {name}.
            Access is logged and can be revoked at any time.
          </p>
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          {grants?.map((g) => (
            <div key={g.id} className={s.active}>
              <strong>{g.email}</strong>
              <p>
                {g.reason} · Until {time(g)}
              </p>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => send({ action: "revoke", id: g.id })}
              >
                Revoke access
              </Button>
            </div>
          ))}
          <form id="approve-access" onSubmit={approve}>
            <label>
              Operator email
              <Input
                name="email"
                type="email"
                required
                autoComplete="off"
                maxLength={254}
              />
            </label>
            <label>
              Reason
              <Input
                name="reason"
                required
                maxLength={240}
                placeholder="Ticket number or issue"
              />
            </label>
            <label>
              Duration
              <select name="minutes" defaultValue="30">
                {[15, 30, 60, 120].map((n) => (
                  <option key={n} value={n}>
                    {n} minutes
                  </option>
                ))}
              </select>
            </label>
          </form>
        </div>
      </Sheet.Body>
      <Sheet.Actions className={s.actions}>
        <Button variant="secondary" disabled={busy} onClick={close}>
          Done
        </Button>
        <Button type="submit" form="approve-access" disabled={!grants || busy}>
          Approve read-only
        </Button>
      </Sheet.Actions>
    </Sheet>
  );
}

export function SupportPortal({ signOut }: { signOut: () => void }) {
  const request = useSessionRequest();
  const [inbox, setInbox] = useState<SupportGrant[]>();
  const [selected, setSelected] = useState<string>();
  const [view, setView] = useState<SupportView>();
  const [message, setMessage] = useState("");
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const controller = new AbortController();
    const stale = () => controller.signal.aborted;
    function leave(text: string) {
      controller.abort();
      setView(undefined);
      setInbox(undefined);
      setSelected(undefined);
      setMessage(text);
    }
    async function check() {
      try {
        const items = await request<SupportGrant[]>(
          endpoint,
          { action: "inbox" },
          AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
        );
        if (stale()) return;
        if (selected && !items.some((g) => g.id === selected)) {
          leave("Support access ended.");
          return;
        }
        setInbox(items);
      } catch (e) {
        if (!stale()) leave(messageFor(e));
      }
    }
    if (selected) {
      request<SupportView>(
        endpoint,
        { action: "read", id: selected },
        controller.signal,
      )
        .then((result) => {
          if (!stale() && Date.parse(result.grant.expires) > Date.now())
            setView(result);
        })
        .catch((e) => {
          if (!stale()) leave(messageFor(e));
        });
    } else void check();
    const hide = () => {
      if (selected) leave("Reopen the workspace to verify access.");
    };
    const visible = () => {
      if (document.hidden) hide();
      else if (!stale()) void check();
    };
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", visible);
    const poll = window.setInterval(visible, 3000);
    return () => {
      controller.abort();
      clearInterval(poll);
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [selected, version, request]);
  useEffect(() => {
    if (!view) return;
    const tick = () => setNow(Date.now());
    tick();
    const clock = setInterval(tick, 1000);
    const end = setTimeout(
      () => {
        setView(undefined);
        setSelected(undefined);
        setInbox(undefined);
        setMessage("Support access expired.");
      },
      Math.max(0, Date.parse(view.grant.expires) - Date.now()),
    );
    return () => {
      clearInterval(clock);
      clearTimeout(end);
    };
  }, [view]);
  function clear() {
    setMessage("");
    setView(undefined);
    setSelected(undefined);
    setInbox(undefined);
    setVersion((v) => v + 1);
  }
  const seconds = view
    ? Math.ceil((Date.parse(view.grant.expires) - now) / 1000)
    : 0;
  return (
    <main className={s.portal}>
      <header>
        <span>
          <ShieldCheck size={19} /> Support mode · Read only
        </span>
        <Button
          variant="secondary"
          icon={<LogOut />}
          onClick={() => {
            clear();
            signOut();
          }}
        >
          Sign out
        </Button>
        {view && (
          <strong>
            {view.grant.agency} / {view.grant.name} ·{" "}
            {Math.max(0, Math.floor(seconds / 60))}:
            {String(Math.max(0, seconds % 60)).padStart(2, "0")} remaining
          </strong>
        )}
      </header>
      <section>
        {message && <p role="status">{message}</p>}
        {selected ? (
          <>
            <Button variant="secondary" onClick={clear}>
              Leave workspace
            </Button>
            {view && seconds > 0 ? (
              <>
                <h1>Contacts and deals</h1>
                <p>
                  {view.grant.reason} · Access ends at {time(view.grant)}
                </p>
                {!view.contacts.length && <p>No contacts in this workspace.</p>}
                <ul>
                  {view.contacts.map((c) => (
                    <li key={c.id}>
                      <strong>{c.name}</strong>
                      <p>
                        {[c.company, c.email, c.phone]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <div>
                        {c.opportunity.title} ·{" "}
                        {
                          view.stages.find(
                            (stage) => stage.id === c.opportunity.stageId,
                          )?.name
                        }{" "}
                        ·{" "}
                        {c.opportunity.value.toLocaleString("en-US", {
                          style: "currency",
                          currency: "USD",
                        })}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>Checking access…</p>
            )}
          </>
        ) : (
          <>
            <h1>Temporary support</h1>
            <p>
              Open an approved workspace to inspect contacts and deals. Each
              visit is logged.
            </p>
            <Button variant="secondary" onClick={clear}>
              Refresh
            </Button>
            {inbox?.length === 0 && <p>No active approvals.</p>}
            <ul>
              {inbox?.map((g) => (
                <li key={g.id}>
                  <strong>
                    {g.agency} / {g.name}
                  </strong>
                  <p>
                    {g.reason} · Until {time(g)}
                  </p>
                  <Button
                    icon={<ArrowRight />}
                    onClick={() => {
                      setMessage("");
                      setSelected(g.id);
                    }}
                  >
                    Open {g.name}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
