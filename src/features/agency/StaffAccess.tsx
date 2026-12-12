"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronRight, Plus, UsersRound } from "lucide-react";
import { Button } from "@inflect/ui/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import Code from "@/features/access/Code";
import {
  useSessionRequest,
  messageFor,
  AccessError,
} from "@/features/access/request";
import type {
  Agency,
  Assignment,
  StaffMember,
  StaffRoster,
} from "@/server/types";
import styles from "./StaffAccess.module.css";

type Props = { agencies: Agency[]; preferred: Agency; onDenied: () => void };
type Screen = "list" | "edit" | "confirm" | "code";

export default function StaffAccess({ agencies, preferred, onDenied }: Props) {
  const [open, setOpen] = useState(false);
  const [agency, setAgency] = useState(preferred);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  return (
    <>
      <Button
        ref={trigger}
        className="crm-primary"
        variant="secondary"
        icon={<UsersRound />}
        onClick={() => {
          setAgency(preferred);
          setOpen(true);
        }}
      >
        Staff access
      </Button>
      {open && (
        <StaffPanel
          key={agency.id}
          {...{ agencies, agency, setAgency, onDenied, close }}
        />
      )}
    </>
  );
}

function StaffPanel({
  agencies,
  agency,
  setAgency,
  onDenied,
  close,
}: Omit<Props, "preferred"> & {
  agency: Agency;
  setAgency: (a: Agency) => void;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const request = useSessionRequest();
  const [roster, setRoster] = useState<StaffRoster>();
  const [screen, setScreen] = useState<Screen>("list");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState("");
  const [current, setCurrent] = useState<StaffMember>();
  const [email, setEmail] = useState("");
  const [roles, setRoles] = useState<Record<string, Assignment["role"] | "">>(
    {},
  );
  const [code, setCode] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [stale, setStale] = useState(false);
  const notify = useRef(onDenied);
  useEffect(() => {
    notify.current = onDenied;
  }, [onDenied]);
  useEffect(() => {
    const controller = new AbortController();
    request<StaffRoster>(
      "/api/staff",
      { action: "list", agencyId: agency.id },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) setRoster(result);
      })
      .catch((reason) => {
        if (controller.signal.aborted) return;
        if (
          reason instanceof AccessError &&
          (reason.status === 401 || reason.status === 403)
        )
          notify.current();
        else setError(messageFor(reason));
      });
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [agency.id, reload, request]);

  useEffect(() => {
    panel.current?.focus();
    panel.current?.scrollIntoView({ block: "nearest" });
  }, [screen]);

  function go(to: Screen) {
    setError("");
    setNotice("");
    setStale(false);
    setScreen(to);
  }
  function edit(member?: StaffMember) {
    setCurrent(member);
    setEmail(member?.email ?? "");
    setRoles(
      Object.fromEntries(
        (member?.assignments ?? []).map((a) => [a.workspaceId, a.role]),
      ),
    );
    go("edit");
  }
  const clients = roster?.clients ?? [];
  const assignments = clients.flatMap((c) =>
    roles[c.id] ? [{ workspaceId: c.id, role: roles[c.id] }] : [],
  );
  const revoke = screen === "confirm";
  const reissue =
    current?.status === "pending" || current?.status === "expired";
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || pending.current || stale) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      const payload = current
        ? {
            action: revoke ? "revoke" : "save",
            id: current.id,
            revision: current.revision,
          }
        : { action: "add", email: email.trim() };
      const { code: issued, ...result } = await request<StaffRoster>(
        "/api/staff",
        { ...payload, agencyId: agency.id, ...(!revoke && { assignments }) },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setRoster(result);
      if (issued) {
        setCode(issued);
        go("code");
      } else {
        go("list");
        setNotice(
          revoke
            ? "Agency assignments removed. Direct client access is unchanged."
            : "Saved assignments for " + email + ".",
        );
      }
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason instanceof AccessError) {
        if (reason.status === 401 || reason.status === 403) {
          onDenied();
          return;
        }
        if (reason.code === "STALE_ASSIGNMENT") setStale(true);
      }
      setError(messageFor(reason));
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }
  const title =
    screen === "list"
      ? "Staff access"
      : screen === "code"
        ? "Invitation created"
        : revoke
          ? "Remove assignments?"
          : current
            ? "Edit assignments"
            : "Assign staff";
  return (
    <Sheet
      open
      size="md"
      title={title}
      dismissible={!busy}
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
    >
      <Sheet.Header
        title={title}
        description={agency.name}
        showCloseButton={!busy}
      />
      <Sheet.Body>
        <div
          className={styles.panel}
          ref={panel}
          tabIndex={-1}
          aria-label={title}
          role="group"
        >
          {screen === "list" ? (
            <>
              {agencies.length > 1 && (
                <label>
                  Agency
                  <select
                    value={agency.id}
                    onChange={(event) =>
                      setAgency(
                        agencies.find((a) => a.id === event.target.value)!,
                      )
                    }
                  >
                    {agencies.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {notice && (
                <p role="status" className={styles.notice}>
                  {notice}
                </p>
              )}
              {!roster ? (
                !error && <p role="status">Loading staff…</p>
              ) : roster.staff.length ? (
                <>
                  <p className={styles.help}>
                    Choose a person to manage their client assignments. Direct
                    invitations are managed in each client’s Team.
                  </p>
                  <ul className={styles.list}>
                    {roster.staff.map((person) => (
                      <li key={person.id}>
                        <button type="button" onClick={() => edit(person)}>
                          <span>
                            <strong>{person.email}</strong>
                            <small>
                              {person.assignments.length}{" "}
                              {person.assignments.length === 1
                                ? "client"
                                : "clients"}{" "}
                              · {person.status}
                            </small>
                          </span>
                          <ChevronRight size={18} aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <div className={styles.empty}>
                  <UsersRound size={28} aria-hidden />
                  <strong>No staff assigned yet</strong>
                  <p>
                    Give staff a different role for each client. Unselected
                    clients stay private.
                  </p>
                </div>
              )}
            </>
          ) : screen === "code" ? (
            <>
              <strong>{email}</strong>
              <p className={styles.help}>
                Share this code privately. It works once and expires in 24
                hours. You can only see it here.
              </p>
              <Code kind="invitation" value={code} />
            </>
          ) : (
            <form
              id="staff-access"
              className={styles.form}
              onSubmit={save}
              method="post"
            >
              {current ? (
                <strong>{current.email}</strong>
              ) : (
                <div>
                  <label htmlFor="staff-email">Staff email</label>
                  <Input
                    required
                    type="email"
                    autoComplete="off"
                    maxLength={254}
                    id="staff-email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={busy}
                  />
                </div>
              )}
              {revoke ? (
                <>
                  <p>
                    Remove all agency assignments for this person at{" "}
                    {agency.name}? Any unused staff invitation will stop
                    working.
                  </p>
                  <p className={styles.help}>
                    Direct client invitations and roles remain in place.
                  </p>
                </>
              ) : (
                <>
                  <div>
                    <h3>Client assignments</h3>
                    <p className={styles.help}>
                      Viewers can read records. Editors can also change records.
                      Neither role manages staff or integrations.
                    </p>
                  </div>
                  <div className={styles.choices}>
                    {clients.map((c) => (
                      <label key={c.id}>
                        <span>{c.name}</span>
                        <select
                          aria-label={c.name}
                          disabled={busy}
                          value={roles[c.id] ?? ""}
                          onChange={(e) =>
                            setRoles({
                              ...roles,
                              [c.id]: e.target.value as Assignment["role"] | "",
                            })
                          }
                        >
                          <option value="">Unassigned</option>
                          <option value="viewer">Viewer</option>
                          <option value="editor">Editor</option>
                        </select>
                      </label>
                    ))}
                  </div>
                  <p className={styles.help} role="status">
                    {assignments.length} of {clients.length} assigned.{" "}
                    {reissue ? "Saving replaces the old code. " : ""}Existing
                    accounts get immediate access. New accounts need a one-time
                    invitation.
                  </p>
                </>
              )}
              {current && current.direct.length > 0 && (
                <div className={styles.direct}>
                  <strong>Direct client access</strong>
                  {current.direct.map((d) => (
                    <p key={d.workspaceId}>
                      {clients.find((c) => c.id === d.workspaceId)?.name} ·{" "}
                      {d.role}
                    </p>
                  ))}
                  <small>
                    The higher role applies when both grants are active.
                  </small>
                </div>
              )}
              {current && current.status !== "revoked" && !revoke && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || stale}
                  onClick={() => go("confirm")}
                >
                  Remove assignments
                </Button>
              )}
            </form>
          )}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          {(stale || (!roster && error)) && (
            <Button
              variant="secondary"
              onClick={() => {
                go("list");
                setRoster(undefined);
                setReload((v) => v + 1);
              }}
            >
              Reload staff
            </Button>
          )}
        </div>
      </Sheet.Body>
      <Sheet.Actions className={styles.actions}>
        {screen === "list" ? (
          <>
            <Button type="button" variant="secondary" onClick={close}>
              Done
            </Button>
            <Button
              type="button"
              icon={<Plus />}
              disabled={!roster?.clients.length}
              onClick={() => edit()}
            >
              Assign staff
            </Button>
          </>
        ) : screen === "code" ? (
          <Button
            type="button"
            onClick={() => {
              setCode("");
              go("list");
            }}
          >
            Done
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => go(revoke ? "edit" : "list")}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="staff-access"
              variant={revoke ? "destructive" : "primary"}
              loading={busy}
              disabled={busy || stale || (!revoke && !assignments.length)}
            >
              {revoke
                ? "Confirm removal"
                : reissue
                  ? "Replace invitation"
                  : "Save assignments"}
            </Button>
          </>
        )}
      </Sheet.Actions>
    </Sheet>
  );
}
