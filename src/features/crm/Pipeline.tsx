import { useEffect, useRef, useState } from "react";
import { GripVertical, UserRound, Columns3, List } from "lucide-react";
import { Button } from "@inflect/ui/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { AccessError, useSessionRequest } from "@/features/access/request";
import type { Contact, CrmData, Workspace } from "@/server/types";
import { records } from "./records";
import styles from "./Pipeline.module.css";

type Stage = {
  id: string;
  name: string;
  pipeline_id: string;
  pipeline: string;
  status: string;
};
type Deal = {
  id: string;
  contactId: string;
  primary: boolean;
  version: number;
  stageId: string;
  pipelineId: string;
  title: string;
  amountMinor: number;
  currency: string;
  ownerId: string | null;
  probability: number;
  expectedClose: string | null;
  status: string;
  lossReason: string | null;
};
type Snapshot = {
  workspaceId: string;
  role: string;
  stages: Stage[];
  deals: Deal[];
};
type Props = {
  data: CrmData;
  workspace: Workspace;
  user: string;
  busy: boolean;
  edit: (c: Contact) => void;
  onData: (data: CrmData) => void;
  onDenied: () => void;
};
function amount(value: number, currency: string) {
  const format = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "code",
  });
  return format.format(
    value / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2),
  );
}
function totals(rows: Deal[]) {
  const values = new Map<string, number>();
  for (const d of rows)
    values.set(d.currency, (values.get(d.currency) ?? 0) + d.amountMinor);
  return (
    Array.from(values, ([currency, value]) => amount(value, currency)).join(
      " · ",
    ) || "—"
  );
}
const defaults = { pipeline: "sales", status: "all", mine: false };
function restore(key: string) {
  try {
    const f = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      typeof f?.pipeline === "string" &&
      ["all", "open", "won", "lost"].includes(f.status) &&
      typeof f.mine === "boolean"
    )
      return f as typeof defaults;
  } catch {}
  return defaults;
}

export function Pipeline({
  data,
  workspace,
  user,
  busy,
  edit,
  onData,
  onDenied,
}: Props) {
  const request = useSessionRequest();
  const url = "/api/pipelines?workspace=" + encodeURIComponent(workspace.id);
  const storage = "groovy.deals:" + user + ":" + workspace.id;
  const [filters, setFilters] = useState(() => restore(storage));
  const [view, setView] = useState<"board" | "list">("board");
  const [mobile, setMobile] = useState("");
  const [target, setTarget] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [selected, select] = useState("");
  const [destination, setDestination] = useState("");
  const [loss, setLoss] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [revision, reload] = useState(0);
  const dragging = useRef("");
  const focus = useRef("");
  const contacts = new Map(data.contacts.map((c) => [c.id, c]));
  useEffect(() => {
    const controller = new AbortController();
    request<Snapshot>(url, { action: "board" }, controller.signal)
      .then((result) => {
        if (
          result.workspaceId !== workspace.id ||
          result.role !== workspace.role
        ) {
          onDenied();
          return;
        }
        const moved = result.deals.find((d) => d.id === focus.current);
        if (moved) setMobile(moved.stageId);
        setSnapshot(result);
        setSaving(false);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (e instanceof AccessError && [401, 403].includes(e.status))
          onDenied();
        else {
          setSnapshot(undefined);
          close();
          setSaving(false);
          setError("Could not load deals.");
        }
      });
    return () => controller.abort();
  }, [request, url, workspace.id, workspace.role, data, revision, onDenied]);
  useEffect(() => {
    if (snapshot && focus.current) {
      document.getElementById("move-" + focus.current)?.focus();
      focus.current = "";
    }
  }, [snapshot]);
  const pipelines = new Map(
    snapshot?.stages.map((s) => [s.pipeline_id, s.pipeline]),
  );
  const pipeline = pipelines.has(filters.pipeline) ? filters.pipeline : "sales";
  const stages =
    snapshot?.stages.filter((s) => s.pipeline_id === pipeline) ?? [];
  const current = stages.some((s) => s.id === mobile) ? mobile : stages[0]?.id;
  const rows =
    snapshot?.deals.filter(
      (d) =>
        d.pipelineId === pipeline &&
        (filters.status === "all" || d.status === filters.status) &&
        (!filters.mine || d.ownerId === user),
    ) ?? [];
  const detail = snapshot?.deals.find((d) => d.id === selected);
  const locked = busy || saving;
  function change(next: Partial<typeof filters>) {
    setFilters({ ...filters, ...next });
    setMobile("");
    setNotice("");
  }
  function close() {
    setDestination("");
    select("");
    setLoss("");
  }
  async function move(d: Deal, id: string, reason?: string) {
    if (locked || id === d.stageId) return;
    const stage = stages.find((s) => s.id === id);
    if (!stage) return;
    if (stage.status === "lost" && !reason) {
      select(d.id);
      setLoss(id);
      return;
    }
    setDestination("");
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await request(url, {
        action: "move",
        id: d.id,
        version: d.version,
        stageId: id,
        lossReason: reason,
      });
      setMobile(id);
      setNotice("Moved to " + stage.name + ".");
      setLoss("");
    } catch (e) {
      if (e instanceof AccessError && [401, 403].includes(e.status)) {
        onDenied();
        return;
      }
      setLoss("");
      setError(
        e instanceof AccessError && e.status === 409
          ? "This deal changed. Review the latest stage and try the move again."
          : "Move could not be confirmed. Check the stage before retrying.",
      );
    } finally {
      if (!selected) focus.current = d.id;
      try {
        onData(await records(request, workspace, undefined));
      } catch (e) {
        if (e instanceof AccessError && [401, 403].includes(e.status))
          onDenied();
        else {
          setError("Could not refresh contacts.");
          reload((v) => v + 1);
        }
      }
    }
  }
  function control(d: Deal, drawer = false) {
    const name = contacts.get(d.contactId)?.name;
    return (
      <select
        id={drawer ? undefined : "move-" + d.id}
        aria-label={
          drawer ? "Move deal" : "Move " + (d.primary && name ? name : d.title)
        }
        value={drawer && destination ? destination : d.stageId}
        disabled={locked}
        onChange={(e) =>
          drawer ? setDestination(e.target.value) : move(d, e.target.value)
        }
      >
        {stages.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    );
  }
  const warning = error && (
    <div role="alert" className={styles.warning}>
      {error}{" "}
      <Button
        variant="secondary"
        onClick={() => {
          setError("");
          reload((v) => v + 1);
        }}
      >
        Reload deals
      </Button>
    </div>
  );
  function card(d: Deal) {
    const c = contacts.get(d.contactId);
    return (
      <article
        key={d.id}
        data-deal={d.id}
        draggable={!locked && view === "board"}
        onDragStart={(e) => {
          dragging.current = d.id;
          e.dataTransfer.setData("application/x-groovy-deal", d.id);
        }}
        onDragEnd={() => {
          dragging.current = "";
          setTarget("");
        }}
      >
        <button type="button" onClick={() => select(d.id)}>
          {view === "board" && <GripVertical size={15} />}
          <b>{d.title}</b>
          <span>{c?.company || c?.name}</span>
          <strong>{amount(d.amountMinor, d.currency)}</strong>
          <small>
            <UserRound size={12} />
            {c?.name}
          </small>
        </button>
        {control(d)}
      </article>
    );
  }
  return (
    <>
      <div className={styles.tools}>
        <select
          aria-label="Deal pipeline"
          value={pipeline}
          onChange={(e) => change({ pipeline: e.target.value })}
        >
          {Array.from(pipelines, ([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="Deal status"
          value={filters.status}
          onChange={(e) => change({ status: e.target.value })}
        >
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="won">Won</option>
          <option value="lost">Lost</option>
        </select>
        <label>
          <input
            type="checkbox"
            checked={filters.mine}
            onChange={(e) => change({ mine: e.target.checked })}
          />{" "}
          My deals
        </label>
        <Button
          variant="secondary"
          onClick={() => {
            try {
              localStorage.setItem(
                storage,
                JSON.stringify({ ...filters, pipeline }),
              );
              setNotice("Filters saved on this device.");
            } catch {
              setError("Device storage unavailable.");
            }
          }}
        >
          Save filters
        </Button>
        <div className={styles.switch}>
          <button
            aria-pressed={view === "board"}
            onClick={() => setView("board")}
          >
            <Columns3 size={16} />
            Board
          </button>
          <button
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
          >
            <List size={16} />
            List
          </button>
        </div>
      </div>
      {!detail && warning}
      <p role="status" className={styles.summary}>
        {notice ||
          (!snapshot && !error
            ? "Loading deals…"
            : rows.length + " deals · " + totals(rows))}
      </p>
      {snapshot &&
        (view === "list" ? (
          <div className={styles.list}>
            {rows.map(card)}
            {!rows.length && <p>No deals match these filters.</p>}
          </div>
        ) : (
          <>
            <label className="board-filter">
              Show stage
              <select
                value={current}
                onChange={(e) => setMobile(e.target.value)}
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <div
              className={"crm-board " + styles.board}
              style={{ "--lanes": stages.length } as React.CSSProperties}
            >
              {stages.map((s) => {
                const lane = rows.filter((d) => d.stageId === s.id);
                return (
                  <section
                    key={s.id}
                    className={
                      "board-lane tone-" +
                      (pipeline === "sales" ? s.id : s.status)
                    }
                    data-selected={current === s.id}
                    data-active={target === s.id}
                    onDragOver={(e) => {
                      if (dragging.current) {
                        e.preventDefault();
                        setTarget(s.id);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (
                        !(e.relatedTarget instanceof Node) ||
                        !e.currentTarget.contains(e.relatedTarget)
                      )
                        setTarget("");
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setTarget("");
                      const d = rows.find((d) => d.id === dragging.current);
                      if (d) move(d, s.id);
                      dragging.current = "";
                    }}
                  >
                    <div className="lane-title">
                      <h2>
                        <i />
                        {s.name}
                        <small>{lane.length}</small>
                      </h2>
                      <span>{totals(lane)}</span>
                    </div>
                    {lane.map(card)}
                    {!lane.length && <p>No deals</p>}
                  </section>
                );
              })}
            </div>
          </>
        ))}
      {detail && (
        <Sheet
          open
          size="md"
          autoFocus
          title={detail.title}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          dismissible={!saving}
        >
          <Sheet.Header
            title={detail.title}
            description={contacts.get(detail.contactId)?.name}
          />
          <Sheet.Body>
            <div className={styles.detail}>
              {warning}
              <strong>{amount(detail.amountMinor, detail.currency)}</strong>
              <p>
                {pipelines.get(detail.pipelineId)} · {detail.probability}%
                probability
              </p>
              <p>Expected close · {detail.expectedClose ?? "Unscheduled"}</p>
              <p>
                Owner ·{" "}
                {detail.ownerId === user
                  ? "You"
                  : detail.ownerId
                    ? "Team member"
                    : contacts.get(detail.contactId)?.owner || "Unassigned"}
              </p>
              {detail.lossReason && <p>Loss reason · {detail.lossReason}</p>}
              {loss ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    move(
                      detail,
                      loss,
                      String(new FormData(e.currentTarget).get("reason")),
                    );
                  }}
                >
                  <label>
                    Loss reason
                    <select name="reason" required defaultValue="">
                      <option value="">Select a reason</option>
                      {["price", "timing", "competitor", "other"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <Button type="submit" disabled={locked}>
                    Mark lost
                  </Button>
                </form>
              ) : (
                <>
                  <label>Move to stage{control(detail, true)}</label>
                  <Button
                    disabled={
                      locked || !destination || destination === detail.stageId
                    }
                    onClick={() => move(detail, destination)}
                  >
                    Move
                  </Button>
                </>
              )}
            </div>
          </Sheet.Body>
          <Sheet.Footer>
            {contacts.has(detail.contactId) && (
              <Button
                variant="secondary"
                disabled={saving}
                onClick={() => {
                  close();
                  edit(contacts.get(detail.contactId)!);
                }}
              >
                View contact
              </Button>
            )}
            <Button disabled={saving} onClick={close}>
              Close details
            </Button>
          </Sheet.Footer>
        </Sheet>
      )}
    </>
  );
}
