import { useEffect, useState, useRef } from "react";
import { Button } from "@inflect/ui/components/ui/button";
import { AccessError, useSessionRequest } from "@/features/access/request";
import type { CrmData, Workspace } from "@/server/types";
import s from "./Workday.module.css";

type Task = {
  origin: string;
  revision: number;
  title: string;
  contactId: string;
  dealId: string | null;
  owner: string | null;
  due: string | null;
  result: string | null;
  history: { event: string; at: string; result: string | null }[];
};
type Scope = { workspaceId: string; role: string };
type Queue = Scope & {
  today: string;
  zone: string;
  people: Record<string, string>;
  tasks: Task[];
  open: { id: string; days: number; next: string | null }[];
};
type Deal = { id: string; title: string; contactId: string; stageId: string };
type Board = Scope & { deals: Deal[]; stages: { id: string; name: string }[] };
const tabs = [
  "Today",
  "Overdue",
  "Upcoming",
  "Missing next action",
  "Completed",
  "Notes",
] as const;
type Tab = (typeof tabs)[number];
function tab(t: Pick<Task, "due" | "result">, today: string): Tab {
  if (!t.due) return "Notes";
  if (t.result) return "Completed";
  return t.due < today ? "Overdue" : t.due === today ? "Today" : "Upcoming";
}
export function Workday({
  workspace,
  data,
  user,
  onDenied,
}: {
  workspace: Workspace;
  data: CrmData;
  user: string;
  onDenied: () => void;
}) {
  const request = useSessionRequest();
  const scope = "?workspace=" + encodeURIComponent(workspace.id);
  const api = "/api/workday" + scope;
  const [state, setState] = useState<{ queue: Queue; board: Board }>();
  const [filter, setFilter] = useState<Tab>("Today");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [draft, setDraft] = useState<{
    origin: string;
    contactId: string;
    dealId: string;
    note: boolean;
  }>();
  const [expanded, expand] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const admin = workspace.role === "admin";
  const write = workspace.role !== "viewer";
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    Promise.all([
      request<Queue>(api, { action: "queue" }, signal),
      request<Board>("/api/pipelines" + scope, { action: "board" }, signal),
    ])
      .then(([queue, board]) => {
        if (
          [queue, board].some(
            (r) => r.workspaceId !== workspace.id || r.role !== workspace.role,
          )
        ) {
          onDenied();
          return;
        }
        setState({ queue, board });
        setPending(false);
      })
      .catch((e) => {
        if (signal.aborted) return;
        setPending(false);
        setState(undefined);
        if (e instanceof AccessError && [401, 403].includes(e.status))
          onDenied();
        else setError("Could not load the workday.");
      });
    return () => controller.abort();
  }, [api, scope, request, workspace.id, workspace.role, refresh, onDenied]);
  useEffect(() => {
    if (draft) form.current?.querySelector("input")?.focus();
  }, [draft?.origin]);
  const retry = () => setRefresh((v) => v + 1);
  async function send(command: object, after?: () => void) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await request(api, command);
      after?.();
      expand("");
    } catch (e) {
      if (e instanceof AccessError && e.status === 401) {
        onDenied();
        return;
      }
      setError(
        e instanceof AccessError
          ? e.message
          : "Could not confirm the change. Review the refreshed queue.",
      );
    } finally {
      retry();
    }
  }
  const alert = error && (
    <p role="alert">
      {error}{" "}
      <Button variant="secondary" onClick={retry}>
        Refresh
      </Button>
    </p>
  );
  if (!state) return alert || <p role="status">Loading workday…</p>;
  const { queue: q, board } = state;
  const contacts = new Map(data.contacts.map((c) => [c.id, c.name]));
  const deals = new Map(board.deals.map((d) => [d.id, d]));
  const open = new Map(q.open.map((d) => [d.id, d]));
  const missing = q.open.filter((d) => !d.next && deals.has(d.id));
  const owners = new Map<string, number>();
  const owner = (id: string | null) =>
    id ? (q.people[id] ?? "Member " + id.slice(0, 6)) : "Unassigned";
  const groups = new Map<Tab, Task[]>(tabs.map((t) => [t, []]));
  for (const t of q.tasks) {
    groups.get(tab(t, q.today))!.push(t);
    if (t.due && !t.result)
      owners.set(owner(t.owner), (owners.get(owner(t.owner)) ?? 0) + 1);
  }
  const rows = groups.get(filter)!;
  function start(deal?: Deal) {
    setDraft({
      origin: crypto.randomUUID(),
      contactId: deal?.contactId ?? data.contacts[0].id,
      dealId: deal?.id ?? "",
      note: false,
    });
  }
  const choices = (
    <>
      <option value="">Unassigned</option>
      {Object.entries(q.people).map(([id, label]) => (
        <option key={id} value={id}>
          {label}
        </option>
      ))}
    </>
  );
  return (
    <div className={s.root}>
      <div className="groovy-head">
        <div>
          <h1>Workday</h1>
          <p>
            {q.today} · {q.zone}
          </p>
        </div>
        {write && (
          <Button
            disabled={pending || !data.contacts.length || !!draft}
            onClick={() => start()}
          >
            Add activity
          </Button>
        )}
      </div>
      {alert}
      <div className={s.line}>
        <b>Open workload</b>
        {Array.from(owners, ([name, count]) => (
          <span key={name}>
            {name} · {count}
          </span>
        ))}
        {!owners.size && "No tasks"}
        {admin && (
          <label>
            Client timezone
            <select
              disabled={pending}
              value={q.zone}
              onChange={(e) => send({ action: "zone", zone: e.target.value })}
            >
              {["UTC", ...Intl.supportedValuesOf("timeZone")].map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {draft && (
        <form
          className={"crm-panel " + s.form}
          ref={form}
          onSubmit={(e) => {
            e.preventDefault();
            const values = new FormData(e.currentTarget);
            const command = {
              action: "create",
              origin: draft.origin,
              contactId: draft.contactId,
              dealId: draft.dealId || null,
              title: String(values.get("title")),
              due: draft.note ? null : String(values.get("due")),
              owner: draft.note ? null : values.get("owner") || null,
            };
            send(command, () => {
              setDraft(undefined);
              setFilter(tab({ ...command, result: null }, q.today));
            });
          }}
        >
          <label>
            Activity
            <input
              required
              name="title"
              maxLength={240}
              placeholder="Call to review the proposal"
            />
          </label>
          <label>
            Contact
            <select
              value={draft.contactId}
              onChange={(e) =>
                setDraft({ ...draft, contactId: e.target.value, dealId: "" })
              }
            >
              {data.contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Linked deal
            <select
              value={draft.dealId}
              onChange={(e) => setDraft({ ...draft, dealId: e.target.value })}
            >
              <option value="">Contact only</option>
              {board.deals
                .filter((d) => d.contactId === draft.contactId)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Activity type
            <select
              value={draft.note ? "note" : "task"}
              onChange={(e) =>
                setDraft({ ...draft, note: e.target.value === "note" })
              }
            >
              <option value="task">Task</option>
              <option value="note">Note</option>
            </select>
          </label>
          {!draft.note && (
            <>
              <label>
                Due date
                <input name="due" type="date" defaultValue={q.today} required />
              </label>
              <label>
                Assign to
                <select name="owner" defaultValue={user}>
                  {choices}
                </select>
              </label>
            </>
          )}
          <Button type="submit" disabled={pending}>
            Save activity
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => setDraft(undefined)}
          >
            Cancel
          </Button>
        </form>
      )}
      <div className={s.tabs}>
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={filter === t}
            onClick={() => {
              setFilter(t);
              expand("");
            }}
          >
            {t} ·{" "}
            {t === "Missing next action"
              ? missing.length
              : groups.get(t)!.length}
          </button>
        ))}
      </div>
      <section className={"crm-panel " + s.panel} aria-label={filter}>
        {filter === "Missing next action"
          ? missing.map(({ id, days }) => {
              const d = deals.get(id)!;
              return (
                <article key={id}>
                  <div>
                    <b>{d.title}</b>
                    <p>
                      {contacts.get(d.contactId)} ·{" "}
                      {board.stages.find((s) => s.id === d.stageId)?.name}
                    </p>
                  </div>
                  <span>{days}d in stage</span>
                  {write && (
                    <Button
                      variant="secondary"
                      disabled={pending || !!draft}
                      onClick={() => start(d)}
                    >
                      Schedule
                    </Button>
                  )}
                </article>
              );
            })
          : rows.map((t) => {
              const deal = t.dealId ? deals.get(t.dealId) : undefined;
              const stage = deal && open.get(deal.id);
              const ref = { origin: t.origin, revision: t.revision };
              const canEdit = write && (admin || !t.owner || t.owner === user);
              return (
                <article key={t.origin}>
                  <div>
                    <b>{t.title}</b>
                    <p>
                      {contacts.get(t.contactId)} {deal && " · " + deal.title}
                    </p>
                    {t.due && (
                      <p>
                        {t.due} · {owner(t.owner)}{" "}
                        {t.result && " · " + t.result}
                      </p>
                    )}
                  </div>
                  {stage && (
                    <span>
                      {stage.days}d in stage{" "}
                      {stage.next === t.origin && " · Next"}
                    </span>
                  )}
                  {t.due && (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        expand(expanded === t.origin ? "" : t.origin)
                      }
                    >
                      {expanded === t.origin ? "Hide" : "Details"}
                    </Button>
                  )}
                  {expanded === t.origin && (
                    <div className={s.actions}>
                      {t.history.map((h, i) => (
                        <p key={i}>
                          {new Date(h.at).toLocaleString(undefined, {
                            timeZone: q.zone,
                          })}{" "}
                          · {h.event} {h.result}
                        </p>
                      ))}
                      {canEdit &&
                        (t.result ? (
                          <Button
                            disabled={pending}
                            onClick={() =>
                              send({ ...ref, action: "reopen" }, () =>
                                setFilter(tab({ ...t, result: null }, q.today)),
                              )
                            }
                          >
                            Reopen
                          </Button>
                        ) : (
                          <>
                            <div className={s.line}>
                              <label>
                                Assignee
                                <select
                                  disabled={pending}
                                  value={t.owner ?? ""}
                                  onChange={(e) =>
                                    send({
                                      ...ref,
                                      action: "assign",
                                      owner: e.target.value || null,
                                    })
                                  }
                                >
                                  {choices}
                                  {t.owner && !q.people[t.owner] && (
                                    <option value={t.owner}>
                                      {owner(t.owner)}
                                    </option>
                                  )}
                                </select>
                              </label>
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  send({
                                    ...ref,
                                    action: "snooze",
                                    due: new FormData(e.currentTarget).get(
                                      "date",
                                    ),
                                  });
                                }}
                              >
                                <label>
                                  Later date
                                  <input
                                    name="date"
                                    type="date"
                                    min={t.due!}
                                    required
                                  />
                                </label>
                                <Button
                                  type="submit"
                                  variant="secondary"
                                  disabled={pending}
                                >
                                  Snooze
                                </Button>
                              </form>
                            </div>
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const v = new FormData(e.currentTarget);
                                send({
                                  ...ref,
                                  action: "complete",
                                  result: v.get("result"),
                                  next: v.get("title")
                                    ? {
                                        title: v.get("title"),
                                        origin: crypto.randomUUID(),
                                        due: v.get("due"),
                                      }
                                    : undefined,
                                });
                              }}
                            >
                              <label>
                                Outcome
                                <select name="result" required defaultValue="">
                                  <option value="">Choose outcome</option>
                                  <option value="connected">Connected</option>
                                  <option value="qualified">Qualified</option>
                                  <option value="declined">Declined</option>
                                  <option value="no_response">
                                    No response
                                  </option>
                                </select>
                              </label>
                              <label>
                                Next task (optional)
                                <input name="title" maxLength={240} />
                              </label>
                              <label>
                                Next due
                                <input
                                  name="due"
                                  type="date"
                                  defaultValue={q.today}
                                />
                              </label>
                              <Button type="submit" disabled={pending}>
                                Complete
                              </Button>
                            </form>
                          </>
                        ))}
                    </div>
                  )}
                </article>
              );
            })}
        {!(filter === "Missing next action" ? missing.length : rows.length) && (
          <p>Nothing in this queue.</p>
        )}
      </section>
    </div>
  );
}
