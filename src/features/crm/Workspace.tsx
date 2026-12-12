"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronsUpDown,
  Columns3,
  LayoutDashboard,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Sun,
  Users,
  Video,
} from "lucide-react";
import { AppShellFrame } from "@/components/layout/AppShellFrame";
import { MobileNavDrawer } from "@/components/layout/MobileNavDrawer";
import { Button } from "@inflect/ui/components/ui/button";
import Studio from "@/features/studio/Studio";
import type {
  Contact,
  CrmData,
  ContactInput,
  ContactUpdate,
} from "@/server/types";
import { initials, matches, records } from "./records";
import Editor from "./Editor";
import { Overview, People, Pipeline } from "./Sales";

const views = [
  { id: "overview", name: "Overview", icon: LayoutDashboard },
  { id: "contacts", name: "Contacts", icon: Users },
  { id: "pipeline", name: "Pipeline", icon: Columns3 },
  { id: "creative", name: "Creative Studio", icon: Video },
] as const;
type Page = (typeof views)[number]["id"];

export default function Workspace() {
  const [workspace, setWorkspace] = useState("");
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<CrmData>();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    setProblem("");
    records(workspace, undefined, abort.signal)
      .then((result) => {
        if (!abort.signal.aborted) setData(result);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setProblem(e.message);
      });
    return () => abort.abort();
  }, [workspace, retry]);
  if (!data)
    return (
      <div className="groovy-loading" role="status">
        <Logo />
        <h1>{problem || "Opening your workspace…"}</h1>
        {problem && (
          <Button onClick={() => setRetry((r) => r + 1)}>Try again</Button>
        )}
      </div>
    );
  return (
    <Client
      key={data.workspaceId}
      initial={data}
      change={(id) => {
        setData(undefined);
        setWorkspace(id);
      }}
    />
  );
}

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="groovy-logo">
      <svg width="29" height="29" viewBox="0 0 40 40" aria-hidden>
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth="4.6"
          strokeLinecap="round"
        >
          <path d="M32 11a15 15 0 1 0 2 15" />
          <path d="M26 16a7 7 0 1 0 1 8" />
          <path d="M20 20h15" />
        </g>
      </svg>
      {!compact && (
        <span>
          groovy<span>.one</span>
        </span>
      )}
    </div>
  );
}

function Client({
  initial,
  change,
}: {
  initial: CrmData;
  change: (id: string) => void;
}) {
  const [data, setData] = useState(initial);
  const [page, setPage] = useState<Page>("overview");
  const [stage, setStage] = useState("");
  const [edit, setEdit] = useState<Contact | null | undefined>();
  const [query, setQuery] = useState("");
  const [dark, setDark] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [find, setFind] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const workspace = data.workspaces.find((w) => w.id === data.workspaceId)!;
  const switcher = (
    <label className="crm-switch">
      <span className="tenant-glyph">{initials(workspace.name)}</span>
      <strong>{workspace.name}</strong>
      <ChevronsUpDown size={15} />
      <select
        aria-label="Client workspace"
        value={workspace.id}
        disabled={busy}
        onChange={(e) => change(e.target.value)}
      >
        {data.workspaces.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
    </label>
  );

  useEffect(() => {
    setDark(document.documentElement.dataset.theme === "dark");
    function shortcut(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        edit === undefined
      ) {
        e.preventDefault();
        setFind(true);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [edit]);
  useEffect(() => {
    if (find) dialog.current?.showModal();
    else {
      dialog.current?.close();
      setQuery("");
    }
  }, [find]);

  function go(p: Page, filter = "") {
    setPage(p);
    setStage(filter);
    setFind(false);
    setError("");
    document.querySelector("main")?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }
  function switchTheme() {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    setDark(!dark);
    try {
      localStorage.setItem("groovy.theme", next);
    } catch {}
  }
  async function save(change: ContactInput | ContactUpdate) {
    setBusy(true);
    setError("");
    try {
      setData(await records(data.workspaceId, change));
    } finally {
      setBusy(false);
    }
  }
  const sidebar = (collapsed: boolean, close?: () => void) => (
    <nav aria-label="Workspace pages" className="groovy-nav">
      {views.map(({ id, name, icon: Icon }) => (
        <button
          type="button"
          key={id}
          title={name}
          aria-label={name}
          aria-current={page === id ? "page" : undefined}
          onClick={() => {
            go(id);
            close?.();
          }}
        >
          <Icon aria-hidden size={18} />
          {!collapsed && name}
          {!collapsed && id === "contacts" && (
            <small>{data.contacts.length}</small>
          )}
        </button>
      ))}
    </nav>
  );
  const matchesFound = data.contacts
    .filter((c) => matches(c, query))
    .slice(0, 8);
  const common = { data, edit: setEdit };
  return (
    <AppShellFrame
      fullBleed
      collapseStorageKey="groovy.nav-collapsed"
      sidebar={({ collapsed, onToggleCollapse }) => (
        <div className="groovy-rail">
          <Logo compact={collapsed} />
          {!collapsed && <div className="rail-label">Workspace</div>}
          {sidebar(collapsed)}
          <div className="rail-tail">
            {!collapsed && (
              <div className="demo-note">
                <span />
                Local demo
              </div>
            )}
            <button
              type="button"
              className="rail-toggle"
              onClick={onToggleCollapse}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? (
                <PanelLeftOpen size={17} />
              ) : (
                <>
                  <PanelLeftClose size={17} />
                  Collapse
                </>
              )}
            </button>
          </div>
        </div>
      )}
      mobileNav={({ open, onClose }) => (
        <MobileNavDrawer open={open} onClose={onClose} title="groovy.one">
          {sidebar(false, onClose)}
          <div className="demo-note">
            <span />
            Local demo
          </div>
        </MobileNavDrawer>
      )}
      topChrome={({ onMobileMenuClick, mobileNavOpen }) => (
        <header className="groovy-toolbar">
          <button
            className="groovy-icon md:hidden"
            aria-label="Open navigation"
            aria-expanded={mobileNavOpen}
            onClick={onMobileMenuClick}
          >
            <Menu size={20} />
          </button>
          {switcher}
          <span className="top-divider">/</span>
          <span className="page-name">
            {views.find((v) => v.id === page)?.name}
          </span>
          <button
            type="button"
            className="find-button"
            aria-label="Search workspace"
            onClick={() => setFind(true)}
          >
            <Search size={16} />
            <span>Quick find</span>
            <kbd>⌘ K</kbd>
          </button>
          <button
            type="button"
            className="groovy-icon"
            aria-label={dark ? "Light mode" : "Dark mode"}
            title={dark ? "Light mode" : "Dark mode"}
            onClick={switchTheme}
          >
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </header>
      )}
    >
      <div className="groovy-page">
        {page !== "creative" && (
          <div className="groovy-head">
            <div>
              <h1>
                {page === "overview"
                  ? "Sales overview"
                  : page === "contacts"
                    ? "Contacts"
                    : "Sales pipeline"}
              </h1>
              <p>
                {page === "overview"
                  ? "All opportunities at " + workspace.name
                  : page === "contacts"
                    ? data.contacts.length + " people in " + workspace.name
                    : "Move an opportunity by dragging it or choosing a stage."}
              </p>
            </div>
            <Button
              type="button"
              disabled={busy}
              className="crm-primary"
              icon={<Plus />}
              onClick={() => setEdit(null)}
            >
              Add contact
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-content-error">
            {error}
          </p>
        )}
        {page === "overview" && <Overview {...common} show={go} />}
        {page === "contacts" && (
          <People {...common} stage={stage} setStage={setStage} />
        )}
        {page === "pipeline" && (
          <Pipeline
            {...common}
            busy={busy}
            move={(c, stageId) => {
              if (!busy && c.opportunity.stageId !== stageId)
                save({ id: c.id, version: c.version, stageId }).catch((e) =>
                  setError(e.message),
                );
            }}
          />
        )}
        {page === "creative" && (
          <Studio workspaceId={workspace.id} workspaceName={workspace.name} />
        )}
      </div>
      {edit !== undefined && (
        <Editor
          data={data}
          contact={edit}
          close={() => setEdit(undefined)}
          save={save}
        />
      )}
      <dialog
        ref={dialog}
        className="groovy-find"
        aria-label="Quick find"
        onClose={() => setFind(false)}
        onClick={(e) => {
          if (e.target === dialog.current) setFind(false);
        }}
      >
        <div>
          <label>
            <Search size={18} />
            <input
              aria-label="Search contacts and pages"
              placeholder="Search contacts and pages…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matchesFound.length) {
                  setFind(false);
                  setEdit(matchesFound[0]);
                }
              }}
            />
            <button type="button" onClick={() => setFind(false)}>
              Esc
            </button>
          </label>
          {views
            .filter((v) => v.name.toLowerCase().includes(query.toLowerCase()))
            .map((v) => (
              <button key={v.id} onClick={() => go(v.id)}>
                <v.icon size={16} />
                {v.name}
                <ArrowRight size={14} />
              </button>
            ))}
          {matchesFound.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                setFind(false);
                setEdit(c);
              }}
            >
              {c.name}
              <small>{c.company}</small>
            </button>
          ))}
          {!matchesFound.length && <p>No matching contacts</p>}
        </div>
      </dialog>
    </AppShellFrame>
  );
}
