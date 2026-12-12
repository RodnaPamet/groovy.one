"use client";

import { useActionSignal } from "@/features/access/useActionSignal";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { LockKeyhole, Plus } from "lucide-react";
import { Button } from "@inflect/ui/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import Code from "./Code";
import { AccessError, messageFor, useSessionRequest } from "./request";
import styles from "./access.module.css";

type Role = "editor" | "viewer";
type Member = {
  id: string;
  email: string;
  role: Role | "admin";
  status: "active" | "pending" | "expired" | "revoked";
};
type StaffGrant = Pick<Member, "id" | "email" | "role">;
type TeamData = { members: Member[]; assigned: StaffGrant[]; code?: string };
type TeamProps = {
  workspaceId: string;
  workspaceName: string;
  onDenied: () => void;
};

function denied(error: unknown) {
  return (
    error instanceof AccessError &&
    (error.status === 401 ||
      (error.status === 403 && error.code !== "ADMIN_FIXED"))
  );
}

// Remount on workspace changes so codes and member details cannot carry over.
export default function Team(props: TeamProps) {
  return <Roster key={props.workspaceId} {...props} />;
}

function Roster({ workspaceId, workspaceName, onDenied }: TeamProps) {
  const request = useSessionRequest();
  const url = "/api/team?workspace=" + encodeURIComponent(workspaceId);
  const [assigned, setAssigned] = useState<StaffGrant[]>([]);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<Member | "invite" | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const onAccessLost = useRef(onDenied);
  useEffect(() => {
    onAccessLost.current = onDenied;
  }, [onDenied]);

  useEffect(() => {
    const controller = new AbortController();
    request<TeamData>(url, undefined, controller.signal)
      .then(({ members, assigned }) => {
        if (!controller.signal.aborted) {
          setMembers(members);
          setAssigned(assigned);
        }
      })
      .catch((reason) => {
        if (controller.signal.aborted) return;
        if (denied(reason)) onAccessLost.current();
        else setError(messageFor(reason));
      });
    return () => controller.abort();
  }, [url, attempt, request]);

  function open(target: Member | "invite", trigger: HTMLButtonElement) {
    opener.current = trigger;
    setNotice("");
    setSelected(target);
  }

  return (
    <>
      <div className={"groovy-head " + styles.teamHeader}>
        <div>
          <h1>Team access</h1>
          <p>Manage who can view and edit {workspaceName}.</p>
        </div>
        <Button
          type="button"
          className="crm-primary"
          icon={<Plus />}
          disabled={!members}
          onClick={(event) => open("invite", event.currentTarget)}
        >
          Invite member
        </Button>
      </div>
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      <section className="crm-panel" aria-label="Workspace members">
        {error ? (
          <div className={styles.feedback}>
            <p className={styles.error} role="alert">
              {error}
            </p>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setError("");
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </Button>
          </div>
        ) : !members ? (
          <p role="status" className={styles.feedback}>
            Loading members…
          </p>
        ) : members.length === 0 ? (
          <p className={styles.feedback}>No team members yet.</p>
        ) : (
          <ul>
            {members.map((member) => (
              <li
                key={member.id}
                data-testid="team-member"
                className={styles.member}
              >
                <span aria-hidden className={styles.avatar}>
                  {member.email[0]?.toUpperCase()}
                </span>
                <span id={"member-" + member.id} className={styles.email}>
                  {member.email}
                </span>
                <span className={styles.role}>{member.role}</span>
                <span className={styles.status} data-status={member.status}>
                  {member.status}
                </span>
                {member.role === "admin" ? (
                  <span className={styles.fixed}>
                    <LockKeyhole size={13} aria-hidden /> Fixed
                  </span>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    aria-describedby={"member-" + member.id}
                    onClick={(event) => open(member, event.currentTarget)}
                  >
                    Manage
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {assigned.length > 0 && (
        <section aria-label="Agency assignments" className={styles.agency}>
          <h2>Agency assignments</h2>
          <p>
            These roles are separate from direct invitations above. Agency
            owners can edit them under Clients → Staff access. The higher role
            applies.
          </p>
          <ul className="crm-panel">
            {assigned.map((person) => (
              <li key={person.id}>
                <strong>{person.email}</strong>
                <span className={styles.role}>{person.role}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {selected && (
        <AccessSheet
          url={url}
          workspaceName={workspaceName}
          member={selected === "invite" ? null : selected}
          onDenied={onDenied}
          onChange={({ members, assigned }, notice) => {
            setMembers(members);
            setAssigned(assigned);
            setNotice(notice);
          }}
          close={() => {
            setSelected(null);
            requestAnimationFrame(() => opener.current?.focus());
          }}
        />
      )}
    </>
  );
}

type Confirmation = "revoke" | "restore" | "reissue";
const titles = {
  revoke: "Revoke access",
  restore: "Restore access",
  reissue: "Reissue invitation",
};
type Change =
  | { action: "invite"; email: string; role: Role }
  | { action: "revoke" | "restore"; id: string }
  | { action: "role"; id: string; role: Role };

function AccessSheet({
  url,
  workspaceName,
  member,
  onDenied,
  onChange,
  close,
}: {
  url: string;
  workspaceName: string;
  member: Member | null;
  onDenied: () => void;
  onChange: (team: TeamData, notice: string) => void;
  close: () => void;
}) {
  const request = useSessionRequest();
  const [role, setRole] = useState<Role>(
    member?.role === "editor" ? "editor" : "viewer",
  );
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [invitation, setInvitation] = useState<{
    code: string;
    email: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const title = invitation
    ? "Invitation created"
    : confirmation
      ? titles[confirmation]
      : member
        ? "Manage access"
        : "Invite member";

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      form.current
        ?.querySelector<HTMLElement>("input, select, button")
        ?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [title]);

  function confirm(next: Confirmation | null) {
    setError("");
    setConfirmation(next);
  }

  const begin = useActionSignal();
  async function change(body: Change) {
    if (busy) return;
    const email = body.action === "invite" ? body.email : member?.email;
    if (!email) return;
    setBusy(true);
    setError("");
    const signal = begin();
    try {
      const result = await request<TeamData>(url, body, signal);
      if (signal.aborted) return;
      if (result.code) {
        onChange(result, "");
        setInvitation({ code: result.code, email });
      } else {
        const description = {
          invite: "Granted access to ",
          role: "Updated the role for ",
          revoke: "Revoked direct access for ",
          restore: "Restored access for ",
        };
        onChange(result, description[body.action] + email + ".");
        close();
      }
    } catch (reason) {
      if (signal.aborted) return;
      if (denied(reason)) onDenied();
      else setError(messageFor(reason));
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || invitation) return;
    if (!member) {
      const email = String(
        new FormData(event.currentTarget).get("email") ?? "",
      ).trim();
      void change({ action: "invite", email, role });
    } else if (confirmation === "reissue") {
      void change({ action: "invite", email: member.email, role });
    } else if (confirmation) {
      void change({ action: confirmation, id: member.id });
    } else if (member.status === "active" && member.role !== role) {
      void change({ action: "role", id: member.id, role });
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
    >
      <Sheet.Header
        title={title}
        description={workspaceName}
        showCloseButton={!busy}
      />
      <Sheet.Body>
        <form
          ref={form}
          method="post"
          className={styles.form}
          onSubmit={submit}
          aria-busy={busy}
        >
          {invitation ? (
            <>
              <div role="status" className={styles.summary}>
                <strong>{invitation.email}</strong>
                <p className={styles.help}>
                  Send this single-use code privately. It expires in 24 hours
                  and you can only see it here.
                </p>
              </div>
              <Code kind="invitation" value={invitation.code} />
              <Button className={styles.submit} type="button" onClick={close}>
                Done
              </Button>
            </>
          ) : (
            <>
              {member ? (
                <div className={styles.summary}>
                  <strong>{member.email}</strong>
                  <span className={styles.role}>
                    {member.role} · {member.status}
                  </span>
                </div>
              ) : (
                <div>
                  <label htmlFor="team-email">Email</label>
                  <Input
                    id="team-email"
                    name="email"
                    type="email"
                    autoComplete="off"
                    required
                    maxLength={254}
                    readOnly={busy}
                  />
                </div>
              )}
              {confirmation ? (
                <p className={styles.instructions}>
                  {confirmation === "revoke"
                    ? "This removes direct access and cancels any direct invitation. Separate agency assignments will still apply."
                    : confirmation === "restore"
                      ? "This person will regain their previous role. If they haven’t registered, you’ll get a new code to share."
                      : "Replace the previous invitation with a new one for the " +
                        role +
                        " role. The old code will stop working."}
                </p>
              ) : (
                member?.status !== "revoked" && (
                  <div>
                    <label htmlFor="team-role">Role</label>
                    <select
                      id="team-role"
                      value={role}
                      aria-describedby="role-help"
                      disabled={busy}
                      onChange={(event) =>
                        setRole(
                          event.target.value === "editor" ? "editor" : "viewer",
                        )
                      }
                    >
                      <option value="viewer">Viewer</option>
                      <option value="editor">Editor</option>
                    </select>
                    <p className={styles.help} id="role-help">
                      {role === "viewer"
                        ? "Can view workspace records."
                        : "Can view and edit workspace records."}
                    </p>
                  </div>
                )
              )}
              {!member && (
                <p className={styles.help}>
                  Existing accounts get immediate access. For a new account,
                  you’ll get a private code to share.
                </p>
              )}
              {error && (
                <p role="alert" className={styles.error}>
                  {error}
                </p>
              )}
              <div className={styles.actions} key={confirmation ?? "actions"}>
                {confirmation ? (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => confirm(null)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant={
                        confirmation === "revoke" ? "destructive" : "primary"
                      }
                      disabled={busy}
                      loading={busy}
                    >
                      {confirmation === "revoke"
                        ? "Confirm revocation"
                        : confirmation === "restore"
                          ? "Confirm restore"
                          : "Confirm reissue"}
                    </Button>
                  </>
                ) : !member ? (
                  <Button type="submit" disabled={busy} loading={busy}>
                    Create invitation
                  </Button>
                ) : member.status === "revoked" ? (
                  <Button type="button" onClick={() => confirm("restore")}>
                    Restore access
                  </Button>
                ) : (
                  <>
                    {member.status === "active" ? (
                      <Button
                        type="submit"
                        disabled={busy || member.role === role}
                        loading={busy}
                      >
                        Save role
                      </Button>
                    ) : (
                      <Button type="button" onClick={() => confirm("reissue")}>
                        Reissue invitation
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      className={styles.revoke}
                      disabled={busy}
                      onClick={() => confirm("revoke")}
                    >
                      Revoke access
                    </Button>
                  </>
                )}
              </div>
            </>
          )}
        </form>
      </Sheet.Body>
    </Sheet>
  );
}
