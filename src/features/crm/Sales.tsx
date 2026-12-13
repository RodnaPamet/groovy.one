import { ContactImport } from "./ContactImport";
import { RecordSearch } from "./RecordPanels";
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  BadgeDollarSign,
  ChartNoAxesColumn,
  CheckCheck,
  GripVertical,
  Search,
  UserRound,
  Users,
} from "lucide-react";
import { Button } from "@inflect/ui/components/ui/button";
import { Card } from "@inflect/ui/components/ui/card";
import { DataTable, createColumns } from "@/components/ui/table/data-table";
import type { Contact, CrmData, Stage } from "@/server/types";
import { initials, matches, money, total } from "./records";

type Props = { data: CrmData; edit: (c: Contact) => void };
const swatches = [2, 1, 3, 6, 5, 4];
function avatar(text: string) {
  const n = Array.from(text).reduce((a, c) => a + c.charCodeAt(0), 0);
  return (
    <span
      aria-hidden
      className="person-mark"
      style={{ color: "var(--chart-series-" + swatches[n % 6] + "-start)" }}
    >
      {initials(text)}
    </span>
  );
}

function List({
  rows,
  stages,
  edit,
  detail = false,
}: {
  rows: Contact[];
  stages: Stage[];
  edit: Props["edit"];
  detail?: boolean;
}) {
  const columns = useMemo(
    () =>
      createColumns<Contact>([
        {
          accessorKey: "name",
          header: "Contact",
          size: 230,
          cell: ({ row: { original: c } }) => (
            <button className="person-link" onClick={() => edit(c)}>
              {avatar(c.name)}
              <span>
                <b>{c.name}</b>
                <small>{c.company || c.email || "Individual"}</small>
              </span>
            </button>
          ),
        },
        {
          id: "title",
          header: "Opportunity",
          cell: ({ row }) => row.original.opportunity.title || "Untitled",
        },
        {
          id: "stage",
          header: "Stage",
          cell: ({ row }) => {
            const stage = row.original.opportunity.stageId;
            return (
              <span className={"stage-pill tone-" + stage}>
                <i />
                {stages.find((s) => s.id === stage)?.name}
              </span>
            );
          },
        },
        {
          accessorKey: "owner",
          header: "Owner",
          cell: ({ row }) => (
            <span className="owner-tag">
              {row.original.owner || "Unassigned"}
            </span>
          ),
        },
        ...(detail
          ? [{ accessorKey: "source" as const, header: "Source" }]
          : []),
        {
          id: "value",
          header: "Value",
          cell: ({ row }) => (
            <b className="deal-amount">
              {money(row.original.opportunity.value)}
            </b>
          ),
        },
      ]),
    [detail, edit, stages],
  );
  return (
    <div className="groovy-table">
      <DataTable
        selectionEnabled={detail}
        selectionControls={
          detail
            ? (table) => {
                const selected = table
                  .getSelectedRowModel()
                  .rows.map((row) => row.original);
                return (
                  <strong className="selected-value" aria-live="polite">
                    Deal value · {money(total(selected))}
                  </strong>
                );
              }
            : undefined
        }
        data={rows}
        columns={columns}
        getRowId={(c) => c.id}
        onRowClick={(r) => edit(r.original)}
        resourceName={(plural) => (plural ? "contacts" : "contact")}
        mobileFallback="card"
        emptyState={
          <p className="list-empty">No contacts match these filters.</p>
        }
      />
    </div>
  );
}

export function Overview({
  data,
  edit,
  show,
}: Props & { show: (p: "contacts" | "pipeline", filter?: string) => void }) {
  const [values, setValues] = useState(true);
  const { contacts, stages } = data;
  const wins = contacts.filter((c) => c.opportunity.stageId === "won");
  const open = contacts.filter((c) => c.opportunity.stageId !== "won");
  const grouped = stages.map((s) => {
    const rows = contacts.filter((c) => c.opportunity.stageId === s.id);
    return { ...s, amount: total(rows), count: rows.length };
  });
  const max = Math.max(1, ...grouped.map((g) => (values ? g.amount : g.count)));
  const sources = Array.from(new Set(contacts.map((c) => c.source || "Other")))
    .map((name) => ({
      name,
      count: contacts.filter((c) => (c.source || "Other") === name).length,
    }))
    .sort((a, b) => b.count - a.count);
  const segments = sources.slice(0, 5);
  if (sources.length > 5)
    segments.push({
      name: "Other sources",
      count: sources.slice(5).reduce((a, b) => a + b.count, 0),
    });
  const stats = [
    { name: "Open pipeline", n: money(total(open)), icon: BadgeDollarSign },
    { name: "Open deals", n: open.length, icon: ChartNoAxesColumn },
    { name: "Won value", n: money(total(wins)), icon: CheckCheck },
    { name: "Total contacts", n: contacts.length, icon: Users },
  ];
  return (
    <>
      <Card density="none" className="metric-row crm-panel">
        {stats.map(({ name, n, icon: Icon }) => (
          <div key={name}>
            <span>
              <Icon size={16} />
              {name}
            </span>
            <b>{n}</b>
          </div>
        ))}
      </Card>
      <div className="overview-charts">
        <Card density="none" className="crm-panel data-chart">
          <div className="section-title">
            <h2>Pipeline by stage</h2>
            <div className="view-modes">
              {["Value", "Deals"].map((m, i) => (
                <button
                  key={m}
                  aria-pressed={values === (i === 0)}
                  onClick={() => setValues(i === 0)}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="stage-chart">
            {grouped.map((g) => {
              const amount = values ? g.amount : g.count;
              return (
                <button
                  key={g.id}
                  className={"chart-line tone-" + g.id}
                  onClick={() => show("contacts", g.id)}
                  title={"View " + g.name + " contacts"}
                >
                  <span>{g.name}</span>
                  <span className="bar-track">
                    <i style={{ width: (amount * 100) / max + "%" }} />
                  </span>
                  <b>{values ? money(amount) : amount}</b>
                </button>
              );
            })}
          </div>
        </Card>
        <Card density="none" className="crm-panel data-chart">
          <div className="section-title">
            <h2>Lead sources</h2>
            <button
              onClick={() => show("contacts")}
              className="groovy-icon"
              aria-label="All contacts"
            >
              <ArrowUpRight size={17} />
            </button>
          </div>
          <div className="source-chart">
            <div className="source-donut">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                {segments.map((s, i) => {
                  const start = segments
                    .slice(0, i)
                    .reduce((n, k) => n + k.count, 0);
                  const ratio = (100 * s.count) / contacts.length;
                  return (
                    <circle
                      key={i}
                      cx="60"
                      cy="60"
                      r="51"
                      fill="none"
                      stroke={"var(--chart-series-" + swatches[i] + "-start)"}
                      pathLength="100"
                      strokeWidth="15"
                      strokeDasharray={
                        Math.max(ratio * 0.88, ratio - 0.7) + " 100"
                      }
                      strokeDashoffset={(-100 * start) / contacts.length}
                      transform="rotate(-90 60 60)"
                    />
                  );
                })}
              </svg>
              <span>
                <b>{contacts.length}</b>leads
              </span>
            </div>
            <ul>
              {segments.map((s, i) => (
                <li key={i}>
                  <i
                    style={{
                      background:
                        "var(--chart-series-" + swatches[i] + "-start)",
                    }}
                  />
                  <span>{s.name}</span>
                  <b>{s.count}</b>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>
      <Card density="none" className="crm-panel list-panel">
        <div className="section-title">
          <h2>Recent opportunities</h2>
          <button className="inline-link" onClick={() => show("pipeline")}>
            View pipeline <ArrowRight size={14} />
          </button>
        </div>
        <List rows={contacts.slice(0, 6)} stages={stages} edit={edit} />
      </Card>
    </>
  );
}

const pageSize = 10;

export function People({
  data,
  edit,
  stage,
  setStage,
  editing,
  onData,
  onDenied,
}: Props & {
  editing: boolean;
  onData: (data: CrmData) => void;
  onDenied: () => void;
  stage: string;
  setStage: (value: string) => void;
}) {
  const [importing, setImporting] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState("recent");
  const rows = data.contacts.filter(
    (c) => (!stage || c.opportunity.stageId === stage) && matches(c, query),
  );
  if (sort === "value")
    rows.sort((a, b) => b.opportunity.value - a.opportunity.value);
  if (sort === "name") rows.sort((a, b) => a.name.localeCompare(b.name));
  const last = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  const current = Math.min(page, last);
  const start = current * pageSize;
  const workspace = data.workspaces.find((w) => w.id === data.workspaceId)!;
  if (importing && workspace.role === "admin")
    return (
      <Card density="none" className="crm-panel list-panel">
        <ContactImport
          workspace={workspace}
          onData={onData}
          onDenied={onDenied}
          close={() => setImporting(false)}
        />
      </Card>
    );
  return (
    <Card density="none" className="crm-panel list-panel">
      <div className="crm-filters">
        {!advanced && (
          <>
            <label>
              <Search size={16} />
              <input
                aria-label="Filter contacts"
                placeholder="Search contacts…"
                type="search"
                value={query}
                onChange={(e) => {
                  setPage(0);
                  setQuery(e.target.value);
                }}
              />
            </label>
            <select
              aria-label="Filter by stage"
              value={stage}
              onChange={(e) => {
                setPage(0);
                setStage(e.target.value);
              }}
            >
              <option value="">All stages</option>
              {data.stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Sort contacts"
              value={sort}
              onChange={(e) => {
                setPage(0);
                setSort(e.target.value);
              }}
            >
              <option value="recent">Newest first</option>
              <option value="name">Name A–Z</option>
              <option value="value">Highest value</option>
            </select>
          </>
        )}
        <Button
          type="button"
          variant="secondary"
          aria-expanded={advanced}
          onClick={() => setAdvanced(!advanced)}
        >
          {advanced ? "Back to contacts" : "Advanced filters"}
        </Button>
        {!advanced && workspace.role === "admin" && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setImporting(true)}
          >
            Import CSV
          </Button>
        )}
      </div>
      {advanced ? (
        <RecordSearch
          workspace={workspace}
          onDenied={onDenied}
          editing={editing}
        >
          {(contacts) => (
            <List rows={contacts} stages={data.stages} edit={edit} detail />
          )}
        </RecordSearch>
      ) : (
        <>
          {last > 0 && (
            <nav className="contact-pages" aria-label="Contact pages">
              <span aria-live="polite">
                {start + 1}–{Math.min(start + pageSize, rows.length)} of{" "}
                {rows.length}
              </span>
              <Button
                variant="secondary"
                disabled={!current}
                onClick={() => setPage(current - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                disabled={current === last}
                onClick={() => setPage(current + 1)}
              >
                Next
              </Button>
            </nav>
          )}
          <List
            rows={rows.slice(start, start + pageSize)}
            stages={data.stages}
            edit={edit}
            detail
          />
        </>
      )}
    </Card>
  );
}

export function Pipeline({
  data,
  edit,
  move,
  busy,
}: Props & { move: (c: Contact, id: string) => void; busy: boolean }) {
  const [target, setTarget] = useState("");
  const [mobileStage, setMobileStage] = useState(data.stages[0].id);
  return (
    <>
      <label className="board-filter">
        Show stage
        <select
          value={mobileStage}
          onChange={(e) => setMobileStage(e.target.value)}
        >
          {data.stages.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <div className="crm-board">
        {data.stages.map((s) => {
          const rows = data.contacts.filter(
            (c) => c.opportunity.stageId === s.id,
          );
          return (
            <section
              key={s.id}
              className={"board-lane tone-" + s.id}
              data-selected={s.id === mobileStage}
              data-active={target === s.id}
              onDragOver={(e) => {
                e.preventDefault();
                setTarget(s.id);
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
                const c = data.contacts.find(
                  (c) => c.id === e.dataTransfer.getData("text/plain"),
                );
                if (c) move(c, s.id);
              }}
            >
              <div className="lane-title">
                <h2>
                  <i />
                  {s.name}
                  <small>{rows.length}</small>
                </h2>
                <span>{money(total(rows))}</span>
              </div>
              {rows.map((c) => (
                <article
                  key={c.id}
                  draggable={!busy}
                  onDragEnd={() => setTarget("")}
                  onDragStart={(e) =>
                    e.dataTransfer.setData("text/plain", c.id)
                  }
                >
                  <button onClick={() => edit(c)}>
                    <GripVertical size={15} />
                    <b>{c.opportunity.title || c.name}</b>
                    <span>{c.company || c.name}</span>
                    <strong>{money(c.opportunity.value)}</strong>
                    <small>
                      <UserRound size={12} />
                      {c.name}
                    </small>
                  </button>
                  <select
                    aria-label={"Move " + c.name}
                    disabled={busy}
                    value={s.id}
                    onChange={(e) => move(c, e.target.value)}
                  >
                    {data.stages.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </article>
              ))}
              {!rows.length && <p>No deals</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
