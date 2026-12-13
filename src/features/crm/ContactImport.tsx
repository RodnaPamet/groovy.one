import { useEffect, useRef, useState } from "react";
import { Button } from "@inflect/ui/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AccessError,
  messageFor,
  useSessionRequest,
} from "@/features/access/request";
import type { ImportInput, Preview, PreviewRow } from "@/server/imports";
import type { Workspace, CrmData } from "@/server/types";
import { records } from "./records";
import styles from "./ContactImport.module.css";

const fields = {
  name: "Full name",
  email: "Email",
  phone: "Phone",
  company: "Company",
  external: "Source ID",
};
type Field = keyof typeof fields;
const keys = Object.keys(fields) as Field[];
const regions = {
  INT: "International (+ only)",
  US: "United States",
  GB: "United Kingdom",
  BG: "Bulgaria",
  DE: "Germany",
  FR: "France",
  AU: "Australia",
  CA: "Canada",
};
const expiry = 15 * 60 * 1000;

async function readFile(file: File, separator: string) {
  if (file.size > 128 * 1024) throw Error();
  const text = new TextDecoder("utf-8", { fatal: true }).decode(
    await file.arrayBuffer(),
  );
  const { parse } = await import("csv-parse/browser/esm/sync");
  const lines: string[][] = parse(text, {
    delimiter: separator,
    skip_empty_lines: true,
    relax_column_count: true,
    trim: true,
    to: 102,
  });
  if (
    lines.length < 2 ||
    lines.length > 101 ||
    !lines[0].length ||
    lines[0].length > 50 ||
    lines[0].some((h) => !h || h.length > 100) ||
    text.includes("\0")
  )
    throw Error();
  return lines;
}
type Stage = { lines: string[][]; until: number };
type Review = { input: ImportInput; preview: Preview; choices: string[] };
function review(input: ImportInput, preview: Preview): Review {
  return {
    input,
    preview,
    choices: preview.rows.map((r) =>
      r.state === "new" ? "new" : r.state === "invalid" ? "reject" : "",
    ),
  };
}
function DecisionRow({
  row,
  incoming,
  choice,
  choose,
}: {
  row: PreviewRow;
  incoming: ImportInput["rows"][number];
  choice: string;
  choose: (value: string) => void;
}) {
  const candidate = row.candidates.find((c) => c.id === choice);
  const additions = [
    row.addEmail && row.normalized?.email,
    row.addPhone && row.normalized?.phone,
    !candidate?.company && incoming.company,
  ].filter(Boolean);
  const pending = ["new", "review", "invalid"].includes(row.state);
  return (
    <li className={styles.row}>
      <div>
        <small>
          Row {row.ordinal} · {row.state}
        </small>
        {row.normalized && (
          <>
            <strong>{incoming.name}</strong>
            <p>
              {[
                incoming.external,
                row.normalized.email,
                row.normalized.phone,
                incoming.company,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </>
        )}
        <p>{row.reason}</p>
      </div>
      {pending && (
        <div>
          <label>
            Row {row.ordinal} decision
            <select value={choice} onChange={(e) => choose(e.target.value)}>
              <option value="">Review later</option>
              {row.separate && (
                <option value="new">Create separate contact</option>
              )}
              {row.candidates.map((c) => (
                <option key={c.id} disabled={!c.allowed} value={c.id}>
                  Keep {c.name} ({c.matches.join(", ")})
                </option>
              ))}
              <option value="reject">Reject row</option>
            </select>
          </label>
          {row.candidates.map((c) => (
            <p key={c.id}>
              <strong>
                {c.name} · {c.matches.join(" + ")}
              </strong>
              {[c.email, c.phone, c.company].filter(Boolean).join(" · ")}
              {!c.allowed && " · Another record owns the source ID"}
            </p>
          ))}
          {candidate && (
            <div className={styles.keep}>
              Keep {candidate.name}, existing values, deal and history.{" "}
              {additions.length
                ? "Add " + additions.join(" · ") + "."
                : "No new contact details."}{" "}
              Values matched to someone else stay with them.
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function ContactImport({
  workspace,
  onDenied,
  onData,
  close,
}: {
  workspace: Workspace;
  onDenied: () => void;
  onData: (data: CrmData) => void;
  close: () => void;
}) {
  const request = useSessionRequest();
  const [separator, setSeparator] = useState(",");
  const [stage, setStage] = useState<Stage>();
  const [plan, setPlan] = useState<Review>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  function clear(resetFile = true) {
    controller.current?.abort();
    setStage(undefined);
    setPlan(undefined);
    setError("");
    setBusy(false);
    if (resetFile && file.current) file.current.value = "";
  }
  useEffect(() => {
    if (!stage) return;
    const timer = setTimeout(() => {
      clear();
      setError("Preview expired. Choose the CSV again to resume.");
    }, stage.until - Date.now());
    return () => clearTimeout(timer);
  }, [stage]);

  async function load(selected?: File) {
    clear(false);
    if (!selected) return;
    const active = new AbortController();
    controller.current = active;
    setBusy(true);
    try {
      const lines = await readFile(selected, separator);
      if (!active.signal.aborted)
        setStage({ lines, until: Date.now() + expiry });
    } catch {
      if (!active.signal.aborted && file.current) file.current.value = "";
      if (!active.signal.aborted)
        setError(
          "Use a UTF-8 CSV with a header, 1–100 records, at most 50 columns and up to 128 KiB.",
        );
    } finally {
      if (!active.signal.aborted) setBusy(false);
    }
  }

  async function run(input: ImportInput, commit?: Review) {
    if (busy || !stage || Date.now() >= stage.until) return;
    setError("");
    setBusy(true);
    const active = new AbortController();
    controller.current = active;
    try {
      const body = commit
        ? {
            action: "commit",
            input,
            stamp: commit.preview.stamp,
            choices: commit.choices,
          }
        : { action: "preview", input };
      const result = await request<Preview>(
        "/api/imports?workspace=" + encodeURIComponent(workspace.id),
        body,
        active.signal,
      );
      if (active.signal.aborted) return;
      setPlan(review(input, result));
      if (commit) {
        const data = await records(request, workspace, undefined);
        if (!active.signal.aborted) onData(data);
      }
    } catch (e) {
      if (active.signal.aborted) return;
      if (e instanceof AccessError && e.status === 403) onDenied();
      else {
        if (e instanceof AccessError && e.code === "STALE_IMPORT")
          setPlan(undefined);
        setError(messageFor(e));
      }
    } finally {
      if (!active.signal.aborted) setBusy(false);
    }
  }
  const count = plan?.choices.filter(Boolean).length;
  return (
    <div className={styles.panel}>
      <div className={styles.bar}>
        <h2>Import contacts</h2>
        <Button variant="secondary" disabled={busy} onClick={close}>
          Back to contacts
        </Button>
      </div>
      <p>
        Use fictional data only. Imports grant no marketing permission. Choose
        the same CSV, source and mapping to resume. The preview clears after 15
        minutes.
      </p>
      {error && (
        <p role="alert" className="text-content-error">
          {error}
        </p>
      )}
      <fieldset disabled={busy} className={styles.form}>
        <form
          hidden={!!plan}
          onSubmit={(e) => {
            e.preventDefault();
            if (!stage) return;
            const form = new FormData(e.currentTarget);
            const columns = keys
              .map((k) => Number(form.get(k)))
              .filter((i) => i >= 0);
            if (new Set(columns).size !== columns.length) {
              setError("Use each column only once.");
              return;
            }
            const [header, ...lines] = stage.lines;
            void run({
              source: String(form.get("source")),
              region: form.get("region") as ImportInput["region"],
              rows: lines.map((values) => {
                const cell = (key: Field) =>
                  values.length === header.length
                    ? (values[Number(form.get(key))] ?? "")
                    : "";
                return {
                  malformed: values.length !== header.length,
                  name: cell("name"),
                  external: cell("external"),
                  phone: cell("phone"),
                  email: cell("email"),
                  company: cell("company"),
                };
              }),
            });
          }}
        >
          <div className={"crm-form " + styles.grid}>
            <label>
              Separator
              <select
                value={separator}
                onChange={(e) => {
                  clear();
                  setSeparator(e.target.value);
                }}
              >
                <option value=",">Comma</option>
                <option value=";">Semicolon</option>
              </select>
            </label>
            <label>
              CSV file
              <input
                ref={file}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => void load(e.target.files?.[0])}
              />
            </label>
            <label>
              Source system
              <Input
                name="source"
                maxLength={100}
                required
                placeholder="e.g. HubSpot"
              />
            </label>
            <label>
              Phone region
              <select name="region">
                {Object.entries(regions).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {stage && (
            <>
              <h3>Map columns · {stage.lines.length - 1} rows</h3>
              <div className={"crm-form " + styles.grid}>
                {keys.map((k) => {
                  const index = stage.lines[0].findIndex((h) =>
                    [k, fields[k].toLowerCase()].includes(
                      h.toLowerCase().replace(/_/g, " "),
                    ),
                  );
                  return (
                    <label key={k}>
                      {fields[k]}
                      <select
                        required={k === "name"}
                        name={k}
                        defaultValue={index < 0 ? "" : index}
                      >
                        <option value={k === "name" ? "" : "-1"}>
                          {k === "name" ? "Choose a column" : "Ignore"}
                        </option>
                        {stage.lines[0].map((h, i) => (
                          <option key={i} value={i}>
                            {i + 1}. {h}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
              <Button type="submit">Preview import</Button>
            </>
          )}
        </form>
        {plan && (
          <>
            <div className={styles.bar}>
              <h3>Review import · {plan.input.source}</h3>
              <Button
                variant="secondary"
                onClick={() => {
                  setPlan(undefined);
                  setError("");
                }}
              >
                Edit mapping
              </Button>
            </div>
            <p role="status">
              {[
                "created",
                "linked",
                "rejected",
                "review",
                "waiting",
                "new",
                "invalid",
              ]
                .map((state) => ({
                  state,
                  n: plan.preview.rows.filter((r) => r.state === state).length,
                }))
                .filter((v) => v.n)
                .map((v) => v.n + " " + v.state)
                .join(" · ")}
            </p>
            <ol className="crm-form">
              {plan.preview.rows.map((r, i) => (
                <DecisionRow
                  key={r.ordinal}
                  row={r}
                  incoming={plan.input.rows[i]}
                  choice={plan.choices[i]}
                  choose={(value) =>
                    setPlan({
                      ...plan,
                      choices: plan.choices.map((v, j) =>
                        i === j ? value : v,
                      ),
                    })
                  }
                />
              ))}
            </ol>
            {!!count && (
              <Button onClick={() => void run(plan.input, plan)}>
                Apply {count} {count === 1 ? "decision" : "decisions"}
              </Button>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}
