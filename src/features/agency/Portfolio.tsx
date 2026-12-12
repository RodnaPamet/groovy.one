"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Building2, Plus, Search } from "lucide-react";
import { Button } from "@inflect/ui/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import {
  AccessError,
  messageFor,
  useSessionRequest,
} from "@/features/access/request";
import { initials } from "@/features/crm/records";
import type { Session } from "@/server/types";
import StaffAccess from "./StaffAccess";
import styles from "./Portfolio.module.css";

type PortfolioProps = {
  session: Session;
  workspaceId: string;
  change: (id: string) => void;
  onDenied: () => void;
};
type Draft =
  | { action: "agency"; agencyName: string; clientName: string }
  | { action: "client"; agencyId: string; clientName: string };

type Created = { agencyId: string; workspaceId: string };

export default function Portfolio({
  session,
  workspaceId,
  change,
  onDenied,
}: PortfolioProps) {
  const request = useSessionRequest();
  const { workspaces, agencies } = session;
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Draft["action"] | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const retries = useRef(new Map<string, string>());
  const pending = useRef<AbortController | null>(null);
  const term = query.trim().toLowerCase();
  const rows = workspaces.filter((w) =>
    (w.name + " " + w.agency).toLowerCase().includes(term),
  );
  const currentAgency = workspaces.find((w) => w.id === workspaceId)?.agencyId;
  const preferred = agencies.find((a) => a.id === currentAgency) ?? agencies[0];

  useEffect(() => () => pending.current?.abort(), []);

  function open(action: Draft["action"], trigger: HTMLButtonElement) {
    opener.current = trigger;
    setMode(action);
  }

  function close() {
    if (pending.current) return;
    setMode(null);
    requestAnimationFrame(() => opener.current?.focus());
  }

  async function create(draft: Draft) {
    if (pending.current) return;
    // Keep retries stable even if the sheet closes after a lost response.
    const key = JSON.stringify(draft);
    const requestId = retries.current.get(key) ?? crypto.randomUUID();
    retries.current.set(key, requestId);
    const controller = new AbortController();
    pending.current = controller;
    try {
      const result = await request<Created>(
        "/api/portfolio",
        { ...draft, requestId },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (!result.workspaceId || !result.agencyId) {
        throw new AccessError(
          502,
          "INVALID_RESPONSE",
          "Couldn’t confirm creation. Try again with the same details.",
        );
      }
      retries.current.delete(key);
      setMode(null);
      change(result.workspaceId);
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (
        reason instanceof AccessError &&
        (reason.status === 401 || reason.status === 403)
      ) {
        setMode(null);
        onDenied();
        return;
      }
      throw reason;
    } finally {
      pending.current = null;
    }
  }

  return (
    <>
      <div className={"groovy-head " + styles.header}>
        <div>
          <h1>Clients</h1>
          <p>Choose a workspace to see its contacts and pipeline.</p>
        </div>
        {preferred && (
          <div className={styles.actions}>
            <StaffAccess
              agencies={agencies}
              preferred={preferred}
              onDenied={onDenied}
            />
            <Button
              className="crm-primary"
              type="button"
              variant="secondary"
              icon={<Building2 />}
              onClick={(event) => open("agency", event.currentTarget)}
            >
              New agency
            </Button>
            <Button
              className="crm-primary"
              type="button"
              icon={<Plus />}
              onClick={(event) => open("client", event.currentTarget)}
            >
              New client
            </Button>
          </div>
        )}
      </div>
      <section
        className={"crm-panel clients " + styles.list}
        aria-label="Client workspaces"
      >
        <label>
          <Search size={17} aria-hidden />
          <input
            type="search"
            aria-label="Search clients"
            placeholder="Search clients or agencies…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <p className="sr-only" role="status">
          {rows.length} {rows.length === 1 ? "workspace" : "workspaces"}
        </p>
        {rows.map((w) => (
          <button
            type="button"
            key={w.id}
            aria-current={w.id === workspaceId || undefined}
            onClick={() => change(w.id)}
          >
            <span className="tenant-glyph">{initials(w.name)}</span>
            <span className={styles.names}>
              <strong>{w.name}</strong>
              <small>{w.agency}</small>
            </span>
            <span className="access-level">{w.role}</span>
            <ArrowRight size={17} aria-hidden />
          </button>
        ))}
        {!rows.length && <p className="list-empty">No matching clients.</p>}
      </section>
      {preferred && mode && (
        <CreationSheet
          mode={mode}
          agencies={agencies}
          preferredId={preferred.id}
          close={close}
          create={create}
        />
      )}
    </>
  );
}

function CreationSheet({
  mode,
  agencies,
  preferredId,
  close,
  create,
}: {
  mode: Draft["action"];
  agencies: Session["agencies"];
  preferredId: string;
  close: () => void;
  create: (draft: Draft) => Promise<void>;
}) {
  const newAgency = mode === "agency";
  const title = newAgency ? "New agency" : "New client";
  const [agencyId, setAgencyId] = useState(preferredId);
  const [agencyName, setAgencyName] = useState("");
  const [clientName, setClientName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const agency = newAgency
    ? agencyName.trim()
    : agencies.find((a) => a.id === agencyId)?.name;

  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const client = clientName.trim();
    if (!agency || !client) {
      setError(!agency ? "Enter an agency name." : "Enter a client name.");
      return;
    }
    if (/[\u0000-\u001f\u007f-\u009f]/.test(agency + client)) {
      setError("Remove control characters from the names.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await create(
        newAgency
          ? { action: "agency", agencyName: agency, clientName: client }
          : { action: "client", agencyId, clientName: client },
      );
    } catch (reason) {
      setError(messageFor(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      size="md"
      title={title}
      dismissible={!busy}
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
      contentProps={{
        onOpenAutoFocus: (event) => {
          event.preventDefault();
          form.current?.querySelector("input")?.focus();
        },
      }}
    >
      <Sheet.Header
        title={title}
        showCloseButton={!busy}
        description={
          newAgency
            ? "Create an agency and its first client workspace."
            : "Add a client workspace to an agency you manage."
        }
      />
      <Sheet.Body>
        <form
          ref={form}
          id="create-workspace"
          method="post"
          className={styles.form}
          onSubmit={submit}
          onChange={() => setError("")}
          aria-busy={busy}
        >
          <div>
            {newAgency ? (
              <>
                <label htmlFor="agency-name">Agency name</label>
                <Input
                  id="agency-name"
                  name="agencyName"
                  autoComplete="off"
                  required
                  maxLength={80}
                  value={agencyName}
                  onChange={(e) => setAgencyName(e.target.value)}
                  description="Choose a name distinct from your other agencies."
                  readOnly={busy}
                />
              </>
            ) : (
              <>
                <label htmlFor="agency-id">Agency</label>
                <select
                  id="agency-id"
                  name="agencyId"
                  value={agencyId}
                  onChange={(event) => setAgencyId(event.target.value)}
                  required
                  disabled={busy}
                >
                  {agencies.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
          <div>
            <label htmlFor="client-name">Client name</label>
            <Input
              id="client-name"
              name="clientName"
              autoComplete="off"
              required
              maxLength={80}
              value={clientName}
              onChange={(event) => setClientName(event.target.value)}
              description="Client names must be unique within an agency."
              readOnly={busy}
            />
          </div>
          <div className={styles.preview}>
            <span className="tenant-glyph" aria-hidden>
              {initials(clientName) || <Building2 size={17} />}
            </span>
            <div>
              <strong>{clientName.trim() || "New workspace"}</strong>
              <span>{agency || "New agency"}</span>
            </div>
          </div>
          <p className={styles.note}>
            You’ll open a blank workspace with no contacts or deals.
          </p>
          {error && (
            <p ref={alert} role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </form>
      </Sheet.Body>
      <Sheet.Actions className={styles.footer}>
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={close}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          form="create-workspace"
          loading={busy}
          disabled={busy}
        >
          {newAgency ? "Create agency" : "Create workspace"}
        </Button>
      </Sheet.Actions>
    </Sheet>
  );
}
