import { useState, useRef, useEffect, type ReactNode } from "react";
import {
  Building2,
  Clock3,
  Phone,
  Mail,
  Tag,
  ListFilter,
  X,
  FileText,
} from "lucide-react";
import { Button } from "@inflect/ui/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  useSessionRequest,
  AccessError,
  messageFor,
} from "@/features/access/request";
import type { RecordCommand } from "@/server/records";
import type { Item, Filter } from "@/server/record-values";
import type { Contact, Workspace } from "@/server/types";
import styles from "./RecordPanels.module.css";

type Company = { id: string; name: string };
type Entry = { id: string; item: Item; companyId: string | null; at: string };
type Details = {
  companies: Company[];
  items: Entry[];
  stages: { stage: string; at: string }[];
};
type Page = {
  companies: Company[];
  views: Entry[];
  next: string | null;
  contacts: Contact[];
};
type Context = { workspace: Workspace; onDenied: () => void };

export function usePanel<T, Command extends { action: string } = RecordCommand>(
  { workspace, onDenied }: Context,
  query: Command,
  paused = false,
  area: "records" | "preferences" = "records",
) {
  const request = useSessionRequest();
  const url = "/api/" + area + "?workspace=" + encodeURIComponent(workspace.id);
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const serialized = JSON.stringify(query);
  useEffect(() => {
    if (paused) return;
    const controller = new AbortController();
    setData(undefined);
    setError("");
    request<T>(url, JSON.parse(serialized), controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          if (e instanceof AccessError && e.status === 403) onDenied();
          else setError(messageFor(e));
        }
      });
    return () => controller.abort();
  }, [request, url, serialized, revision, paused, onDenied]);
  async function act(cmd: Command) {
    if (writing.current) return false;
    writing.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await request<object>(url, cmd);
      if (cmd.action === "export") {
        const link = document.createElement("a");
        const object = URL.createObjectURL(
          new Blob([JSON.stringify(result, null, 2)], {
            type: "application/json",
          }),
        );
        link.href = object;
        link.download =
          area === "preferences"
            ? "contact-preferences.json"
            : "contact-fields.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(object), 1000);
      } else setRevision((n) => n + 1);
      return true;
    } catch (e) {
      if (e instanceof AccessError && e.status === 403) onDenied();
      else setError(messageFor(e));
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return {
    data,
    act,
    busy,
    error,
    reload: () => setRevision((n) => n + 1),
    status: error ? (
      <p className="text-content-error" role="alert">
        {error}
      </p>
    ) : !data ? (
      <p role="status">Loading records…</p>
    ) : null,
  };
}

type Field = Extract<Filter, { kind: "field" }>;
function FieldInputs({
  admin,
  initial,
  search = false,
}: {
  admin: boolean;
  initial?: Field;
  search?: boolean;
}) {
  const [type, setType] = useState(
    initial
      ? initial.value === undefined
        ? "missing"
        : typeof initial.value === "string"
          ? "text"
          : typeof initial.value
      : "text",
  );
  return (
    <>
      <label>
        Field name
        <Input
          required
          maxLength={60}
          name="field"
          defaultValue={initial?.name}
        />
      </label>
      <label>
        Value type
        <select
          name="type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="text">Text</option>
          <option value="number">Number</option>
          <option value="boolean">True or false</option>
          {search && <option value="missing">Missing</option>}
        </select>
      </label>
      {type !== "missing" && (
        <label>
          Field value
          {type === "boolean" ? (
            <select name="value" defaultValue={String(initial?.value ?? true)}>
              <option value="true">True</option>
              <option value="false">False</option>
            </select>
          ) : (
            <Input
              key={type}
              name="value"
              type={type === "number" ? "number" : "text"}
              required
              maxLength={500}
              step="any"
              defaultValue={String(initial?.value ?? "")}
            />
          )}
        </label>
      )}
      {admin && (
        <label>
          Visibility
          <select
            name="visibility"
            defaultValue={initial?.restricted ? "admin" : "team"}
          >
            <option value="team">Workspace</option>
            <option value="admin">Admins only</option>
          </select>
        </label>
      )}
    </>
  );
}
function formValues(form: HTMLFormElement) {
  const data = new FormData(form);
  const get = (name: string) => String(data.get(name) ?? "").trim();
  const raw = get("value");
  const value =
    get("type") === "number"
      ? Number(raw)
      : get("type") === "boolean"
        ? raw === "true"
        : raw;
  return {
    get,
    field: {
      kind: "field" as const,
      name: get("field"),
      restricted: get("visibility") === "admin",
    },
    value,
  };
}
function CompanyOptions({ companies }: { companies: Company[] }) {
  return companies.map((c) => (
    <option key={c.id} value={c.id}>
      {c.name}
    </option>
  ));
}
type Link = Extract<Item, { kind: "link" }>;
const labels = {
  phone: "Phone",
  email: "Email",
  link: "Company",
  tag: "Tag",
  field: "Custom field",
  note: "Note",
};
function SimpleInput({
  kind,
  initial,
}: {
  kind: "phone" | "email" | "tag";
  initial?: string;
}) {
  return (
    <label>
      {labels[kind]}
      <Input
        name="value"
        required
        type={kind === "email" ? "email" : kind === "phone" ? "tel" : "text"}
        placeholder={kind === "phone" ? "+1 202 555 0100" : undefined}
        defaultValue={initial}
      />
    </label>
  );
}
function EntryForm({
  companies,
  admin,
  busy,
  act,
  contactId,
}: {
  companies: Company[];
  admin: boolean;
  busy: boolean;
  act: (cmd: RecordCommand) => Promise<boolean>;
  contactId: string;
}) {
  const [kind, setKind] = useState<keyof typeof labels>("link");
  const [company, setCompany] = useState("");
  return (
    <form
      className={"crm-form " + styles.add}
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const { get, field, value } = formValues(form);
        const item: Item =
          kind === "field"
            ? { ...field, value }
            : kind === "link"
              ? { kind, role: get("role") as Link["role"] }
              : { kind, value: get("value") };
        const target =
          kind !== "link"
            ? {}
            : company
              ? { companyId: company }
              : { companyName: get("company") };
        if (await act({ action: "add", contactId, item, ...target })) {
          form.reset();
          setCompany("");
        }
      }}
    >
      <label className="wide">
        Add to contact
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as keyof typeof labels)}
        >
          {Object.entries(labels).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {kind === "link" ? (
        <>
          <label>
            Company record
            <select
              value={company}
              onChange={(e) => setCompany(e.target.value)}
            >
              <option value="">New company</option>
              <CompanyOptions companies={companies} />
            </select>
          </label>
          <label>
            Relationship
            <select name="role">
              {["Billing", "Decision maker", "Employee", "Partner"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {!company && (
            <label className="wide">
              Company name
              <Input name="company" required maxLength={160} />
            </label>
          )}
        </>
      ) : kind === "field" ? (
        <FieldInputs admin={admin} />
      ) : kind === "note" ? (
        <label className="wide">
          Timeline note
          <textarea name="value" maxLength={4000} required rows={3} />
        </label>
      ) : (
        <SimpleInput key={kind} kind={kind} />
      )}
      <Button className="wide" type="submit" disabled={busy}>
        Add {labels[kind].toLowerCase()}
      </Button>
    </form>
  );
}

export function RecordDetails(props: Context & { contactId: string }) {
  const { data, status, busy, act } = usePanel<Details>(props, {
    action: "detail",
    contactId: props.contactId,
  });
  const canEdit = props.workspace.role !== "viewer";
  const entries = data?.items.filter((r) => r.item.kind !== "note") ?? [];
  const events = [
    ...(data?.stages.map((s) => ({ at: s.at, text: "Stage · " + s.stage })) ??
      []),
    ...(data?.items.flatMap((r) =>
      r.item.kind === "note" ? [{ at: r.at, text: r.item.value }] : [],
    ) ?? []),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div className={styles.detail}>
      {status}
      {data && (
        <>
          {canEdit && (
            <EntryForm
              contactId={props.contactId}
              companies={data.companies}
              admin={props.workspace.role === "admin"}
              busy={busy}
              act={act}
            />
          )}
          <h3>Relationships &amp; fields</h3>
          {!entries.length && <p>No linked records yet.</p>}
          {entries.map(({ id, companyId, item }) => {
            if (item.kind === "view") return null;
            const Icon = {
              link: Building2,
              phone: Phone,
              email: Mail,
              tag: Tag,
              field: ListFilter,
              note: FileText,
            }[item.kind];
            const label =
              item.kind === "field"
                ? item.name + (item.restricted ? " · Admins only" : "")
                : item.kind === "link"
                  ? item.role + " contact"
                  : labels[item.kind];
            const value =
              item.kind === "link"
                ? data.companies.find((c) => c.id === companyId)?.name
                : String(item.value);
            return (
              <div key={id} className={styles.row}>
                <Icon size={16} />
                <div>
                  <small>{label}</small>
                  <strong>{value}</strong>
                </div>
                {canEdit && (
                  <Button
                    variant="ghost"
                    type="button"
                    disabled={busy}
                    aria-label={"Remove " + label + " " + value}
                    onClick={() => void act({ action: "remove", id })}
                  >
                    <X size={16} />
                  </Button>
                )}
              </div>
            );
          })}
          <h3>Timeline</h3>
          {events.map(({ at, text }, i) => (
            <div className={styles.row} key={at + i}>
              <Clock3 size={16} />
              <div>
                <small>{new Date(at).toLocaleString()}</small>
                {text}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function SearchForm({
  filter,
  companies,
  admin,
  onEdit,
  apply,
}: {
  filter: Filter;
  companies: Company[];
  admin: boolean;
  onEdit: () => void;
  apply: (filter: Filter) => void;
}) {
  const [kind, setKind] = useState(filter.kind);
  return (
    <form
      className={"crm-form " + styles.search}
      onChange={onEdit}
      onSubmit={(e) => {
        e.preventDefault();
        const { get, field, value } = formValues(e.currentTarget);
        apply(
          kind === "all"
            ? { kind }
            : kind === "link"
              ? { kind, companyId: get("company") }
              : kind === "field"
                ? get("type") === "missing"
                  ? field
                  : { ...field, value }
                : { kind, value: get("value") },
        );
      }}
    >
      <label>
        Match by
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as Filter["kind"])}
        >
          <option value="all">All contacts</option>
          <option value="email">Exact email</option>
          <option value="phone">Exact phone</option>
          <option value="link">Linked company</option>
          <option value="tag">Tag</option>
          <option value="field">Custom field</option>
        </select>
      </label>
      {kind === "link" ? (
        <label>
          Linked company
          <select
            name="company"
            required
            defaultValue={filter.kind === "link" ? filter.companyId : ""}
          >
            <option value="">Select a company</option>
            <CompanyOptions companies={companies} />
          </select>
        </label>
      ) : kind === "field" ? (
        <FieldInputs
          search
          admin={admin}
          initial={filter.kind === "field" ? filter : undefined}
        />
      ) : (
        kind !== "all" && (
          <SimpleInput
            key={kind}
            kind={kind}
            initial={filter.kind === kind ? filter.value : undefined}
          />
        )
      )}
      <Button type="submit">Apply filter</Button>
    </form>
  );
}

export function RecordSearch(
  props: Context & {
    editing: boolean;
    children: (contacts: Contact[]) => ReactNode;
  },
) {
  const [filter, setFilter] = useState<Filter>({ kind: "all" });
  const [history, setHistory] = useState<string[]>([]);
  const after = history.at(-1);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const { data, busy, status, act, error, reload } = usePanel<Page>(
    props,
    { action: "search", filter, after },
    props.editing,
  );
  const admin = props.workspace.role === "admin";
  function apply(value: Filter) {
    setDirty(false);
    reload();
    setFilter(value);
    setHistory([]);
    setSaving(false);
  }
  return (
    <>
      <div className={styles.filters}>
        {status}
        {(data || error) && (
          <SearchForm
            key={JSON.stringify(filter)}
            filter={filter}
            companies={data?.companies ?? []}
            admin={admin}
            onEdit={() => setDirty(true)}
            apply={apply}
          />
        )}
        {dirty && (
          <p role="status">Apply the filter to see matching contacts.</p>
        )}
        {data && !dirty && (
          <>
            <div className={styles.tools}>
              {data.views.map(
                ({ id, item }) =>
                  item.kind === "view" && (
                    <span className={styles.view} key={id}>
                      <button onClick={() => apply(item.filter)}>
                        {item.name}
                      </button>
                      {props.workspace.role !== "viewer" && (
                        <button
                          disabled={busy}
                          aria-label={"Delete view " + item.name}
                          onClick={() => void act({ action: "remove", id })}
                        >
                          <X size={15} />
                        </button>
                      )}
                    </span>
                  ),
              )}
              {props.workspace.role !== "viewer" && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setSaving(!saving)}
                >
                  Save view
                </Button>
              )}
              {admin && (
                <Button
                  variant="secondary"
                  disabled={!data.contacts.length || busy}
                  onClick={() => void act({ action: "export", filter, after })}
                >
                  Export page as JSON
                </Button>
              )}
            </div>
            {saving && (
              <form
                className={styles.tools}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const name = formValues(e.currentTarget).get("name");
                  if (
                    await act({
                      action: "add",
                      item: { kind: "view", name, filter },
                    })
                  )
                    setSaving(false);
                }}
              >
                <Input
                  aria-label="View name"
                  required
                  maxLength={60}
                  name="name"
                  placeholder="Name this view"
                />
                <Button disabled={busy} type="submit">
                  Save applied filter
                </Button>
              </form>
            )}
            <div className={styles.tools}>
              <span aria-live="polite">
                Page {history.length + 1} · {data.contacts.length} displayed
              </span>
              <Button
                variant="secondary"
                disabled={!after}
                onClick={() => setHistory(history.slice(0, -1))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                disabled={!data.next}
                onClick={() => setHistory([...history, data.next!])}
              >
                Next
              </Button>
            </div>
          </>
        )}
      </div>
      {data && !dirty && props.children(data.contacts)}
    </>
  );
}
