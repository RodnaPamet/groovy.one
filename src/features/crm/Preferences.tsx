import { useState } from "react";
import { ShieldCheck, ShieldOff, RefreshCw } from "lucide-react";
import { Button } from "@inflect/ui/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PreferenceView } from "@/server/preferences";
import type { Point, Scope, Decision } from "@/server/preference-values";
import type { Workspace } from "@/server/types";
import { usePanel } from "./RecordPanels";
import styles from "./RecordPanels.module.css";

const reasons = {
  eligible: "Eligible for this purpose",
  unknown: "No consent recorded",
  withdrawn: "Consent withdrawn",
  suppressed: "Destination suppressed",
  missing: "No email or international phone",
  erasure: "Erasure requested · all contact blocked",
};
const changes = {
  grant: "Grant consent",
  withdraw: "Withdraw consent",
  suppress: "Suppress destination",
  resolve: "Resolve suppression",
  erasure: "Request erasure",
};
const impact = {
  grant: "Applies only to this sender, destination and purpose.",
  withdraw:
    "Withdraws this sender’s permission for this destination and purpose.",
  suppress:
    "Blocks every sender and purpose for this destination, including on shared contacts.",
  resolve:
    "Lifts the block across this workspace. Fresh consent is still required.",
  erasure:
    "Blocks all contact and records a request for review. Records remain stored.",
};
type Command = { contactId: string } & (
  | ({ action: "check"; point?: Point } & Scope)
  | { action: "export" }
  | ({ revision: number; evidence: string; policy: string } & (
      | { action: "erasure" }
      | ({ action: Exclude<Decision, "erasure">; point: Point } & Scope)
    ))
);

export function Preferences(props: {
  workspace: Workspace;
  contactId: string;
  contactName: string;
  onDenied: () => void;
}) {
  const { contactId } = props;
  const [sender, setSender] = useState<Scope["sender"]>("main");
  const [purpose, setPurpose] = useState<Scope["purpose"]>("marketing");
  const [point, setPoint] = useState<Point>();
  const [action, setAction] = useState<Decision | "">("");
  const { data, status, error, busy, act, reload } = usePanel<
    PreferenceView,
    Command
  >(
    props,
    { action: "check", contactId, sender, purpose, point },
    false,
    "preferences",
  );
  const Icon = data?.eligible ? ShieldCheck : ShieldOff;
  function reset() {
    setPoint(undefined);
    setAction("");
    reload();
  }
  return (
    <div className={styles.detail}>
      {status}
      {error && (
        <Button variant="secondary" type="button" onClick={reset}>
          Reload preferences
        </Button>
      )}
      {data && (
        <>
          <div className={"crm-form " + styles.scope}>
            <label className="wide">
              <span>
                Saved destination
                {data.selected &&
                  (data.selected.channel === "email" ? " · Email" : " · SMS")}
              </span>
              <select
                aria-label="Saved destination"
                disabled={busy || !data.selected}
                value={data.selected?.value ?? ""}
                onChange={(e) => {
                  setPoint(data.points.find((p) => p.value === e.target.value));
                  setAction("");
                }}
              >
                {!data.selected && <option value="">No destination</option>}
                {data.points.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sender
              <select
                disabled={busy}
                value={sender}
                onChange={(e) => {
                  setSender(e.target.value as Scope["sender"]);
                  setAction("");
                }}
              >
                <option value="main">Main</option>
                <option value="branch">Branch</option>
              </select>
            </label>
            <label>
              Purpose
              <select
                disabled={busy}
                value={purpose}
                onChange={(e) => {
                  setPurpose(e.target.value as Scope["purpose"]);
                  setAction("");
                }}
              >
                <option value="marketing">Marketing</option>
                <option value="reminders">Reminders</option>
              </select>
            </label>
          </div>
          <div role="status" className={styles.check}>
            <Icon size={20} aria-hidden />
            <div>
              <strong>{reasons[data.reason]}</strong>
              <small>
                Checked {new Date(data.checkedAt).toLocaleTimeString()}
              </small>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Check again"
              disabled={busy}
              onClick={() => {
                setAction("");
                reload();
              }}
            >
              <RefreshCw size={16} />
            </Button>
          </div>
          {data.reason !== "erasure" && (
            <form
              className={"crm-form " + styles.add}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!action) return;
                const fields = new FormData(e.currentTarget);
                const proof = {
                  contactId,
                  revision: data.revision,
                  evidence: String(fields.get("evidence")),
                  policy: String(fields.get("policy")),
                };
                if (
                  await act(
                    action === "erasure"
                      ? { ...proof, action }
                      : {
                          ...proof,
                          action,
                          sender,
                          purpose,
                          point: data.selected!,
                        },
                  )
                )
                  setAction("");
              }}
            >
              <label className="wide">
                Record a change
                <select
                  disabled={busy}
                  required
                  value={action}
                  onChange={(e) => setAction(e.target.value as Decision | "")}
                >
                  <option value="">Choose an action</option>
                  {data.selected &&
                    (data.reason === "suppressed" ? (
                      <option value="resolve">{changes.resolve}</option>
                    ) : (
                      <>
                        <option value="grant">{changes.grant}</option>
                        <option value="withdraw">{changes.withdraw}</option>
                        <option value="suppress">{changes.suppress}</option>
                      </>
                    ))}
                  <option value="erasure">{changes.erasure}</option>
                </select>
              </label>
              {action && (
                <>
                  <div className="wide">
                    <strong>{props.contactName}</strong>
                    {action !== "erasure" && <div>{data.selected?.value}</div>}
                    <p>{impact[action]}</p>
                  </div>
                  <label>
                    Evidence ID
                    <Input
                      required
                      name="evidence"
                      placeholder="Form-123"
                      maxLength={96}
                    />
                  </label>
                  <label>
                    Policy version
                    <Input
                      required
                      name="policy"
                      placeholder="v1"
                      maxLength={32}
                    />
                  </label>
                  <Button type="submit" className="wide" disabled={busy}>
                    {changes[action]}
                  </Button>
                </>
              )}
            </form>
          )}
          <div className={styles.tools}>
            <span>Preference history</span>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void act({ action: "export", contactId })}
            >
              Export preferences
            </Button>
          </div>
          {data.hiddenCount > 0 && (
            <p>
              Changes for removed destinations are hidden from this view and
              export.
            </p>
          )}
          {!data.history.length && !data.hiddenCount && (
            <p>No changes for this contact.</p>
          )}
          {data.history.map((event) => (
            <div key={event.revision} className={styles.row}>
              <div>
                <small>{new Date(event.at).toLocaleString()}</small>
                <strong>{changes[event.kind]}</strong>
                {event.target && (
                  <p>
                    {event.target.sender} · {event.target.purpose} ·{" "}
                    {event.target.channel} · {event.target.value}
                  </p>
                )}
                <small>
                  Evidence {event.evidence} · Policy {event.policy}
                </small>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
