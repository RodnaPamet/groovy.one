"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronsUpDown,
  Columns3,
  LayoutDashboard,
  Building2,
  LogOut,
  Plug,
  UsersRound,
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
import SignIn from "@/features/access/SignIn";
import Team from "@/features/access/Team";
import Integrations from "@/features/integrations/Integrations";
import { request, messageFor, AccessError } from "@/features/access/request";
import type { Session } from "@/server/types";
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

const pages = [
  { id: "overview", name: "Overview", icon: LayoutDashboard },
  { id: "contacts", name: "Contacts", icon: Users },
  { id: "pipeline", name: "Pipeline", icon: Columns3 },
  { id: "creative", name: "Creative Studio", icon: Video },
  { id: "clients", name: "Clients", icon: Building2 },
  { id: "team", name: "Team", icon: UsersRound },
  { id: "integrations", name: "Integrations", icon: Plug },
] as const;
type Page = (typeof pages)[number]["id"];

export default function Workspace() {
  const [version, setVersion] = useState(0);
  const [session, setSession] = useState<Session | null>();
  const [data, setData] = useState<CrmData>();
  const [problem, setProblem] = useState("");
  const refresh = useCallback(() => {
    setProblem("");
    setSession(undefined);
    setData(undefined);
    setVersion((v) => v + 1);
  }, []);
  const change = useCallback(
    (id: string) => {
      const url = new URL(window.location.href);
      url.searchParams.set("workspace", id);
      window.history.pushState(null, "", url);
      refresh();
    },
    [refresh],
  );
  const resetAccount = useCallback(() => {
    window.history.replaceState(null, "", window.location.pathname);
    try {
      localStorage.setItem("groovy.account-change", crypto.randomUUID());
    } catch {}
    refresh();
  }, [refresh]);
  async function signOut() {
    try {
      await request("/api/session", { action: "logout" });
      resetAccount();
    } catch (e) {
      setData(undefined);
      setProblem(messageFor(e));
    }
  }
  useEffect(() => {
    const abort = new AbortController();
    const signal = abort.signal;
    const initialize = async () => {
      try {
        const profile = await request<Session>(
          "/api/session",
          undefined,
          signal,
        );
        if (signal.aborted) return;
        setSession(profile);
        const url = new URL(window.location.href);
        const id =
          url.searchParams.get("workspace") ?? profile.workspaces[0]?.id;
        if (!profile.workspaces.some((client) => client.id === id)) {
          setProblem("No workspace access");
          return;
        }
        const result = await records(id, undefined, signal);
        if (signal.aborted) return;
        url.searchParams.set("workspace", id);
        window.history.replaceState(null, "", url);
        setData(result);
      } catch (e) {
        if (signal.aborted) return;
        if (e instanceof AccessError && e.status === 401) setSession(null);
        else
          setProblem(
            e instanceof AccessError && e.status === 403
              ? "No workspace access"
              : messageFor(e),
          );
      }
    };
    void initialize();
    const onStorage = (e: StorageEvent) => {
      if (e.key === "groovy.account-change") refresh();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("popstate", refresh);
    return () => {
      abort.abort();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("popstate", refresh);
    };
  }, [version, refresh]);

  useEffect(() => {
    if (!session) return;
    const abort = new AbortController();
    const check = async () => {
      if (document.hidden) return;
      try {
        const current = await request<Session>(
          "/api/session",
          undefined,
          abort.signal,
        );
        if (
          !abort.signal.aborted &&
          JSON.stringify(current) !== JSON.stringify(session)
        )
          refresh();
      } catch (e) {
        if (
          !abort.signal.aborted &&
          e instanceof AccessError &&
          e.status === 401
        )
          refresh();
      }
    };
    const timer = window.setInterval(check, 30_000);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      clearInterval(timer);
      abort.abort();
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, [session, refresh]);

  if (session === null) return <SignIn onSuccess={resetAccount} />;
  if (!data || !session)
    return (
      <div className="groovy-loading" role="status">
        <Logo />
        <h1>{problem || "Opening your workspace…"}</h1>
        {problem && (
          <>
            {problem === "No workspace access" && (
              <p>Ask your administrator for access or choose another client.</p>
            )}
            {session?.workspaces.map((w) => (
              <Button key={w.id} onClick={() => change(w.id)}>
                Open {w.name}
              </Button>
            ))}
            <Button variant="secondary" onClick={refresh}>
              Try again
            </Button>
            {session && (
              <Button variant="ghost" onClick={signOut}>
                Sign out
              </Button>
            )}
          </>
        )}
      </div>
    );
  return (
    <Client
      key={session.id + ":" + data.workspaceId}
      initial={data}
      session={session}
      change={change}
      signOut={signOut}
      onDenied={refresh}
    />
  );
}

function Portfolio({
  workspaces,
  change,
}: {
  workspaces: Session["workspaces"];
  change: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const rows = workspaces.filter((w) =>
    (w.name + " " + w.agency)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <div className="groovy-head">
        <div>
          <h1>Clients</h1>
          <p>Choose a workspace to see its contacts and pipeline.</p>
        </div>
      </div>
      <div className="crm-panel clients">
        <label>
          <Search size={17} />
          <input
            type="search"
            aria-label="Search clients"
            placeholder="Search clients or agencies…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {rows.map((w) => (
          <button type="button" key={w.id} onClick={() => change(w.id)}>
            <span className="tenant-glyph">{initials(w.name)}</span>
            <span>
              <strong>{w.name}</strong>
              <small>{w.agency}</small>
            </span>
            <span className="access-level">{w.role}</span>
            <ArrowRight size={17} />
          </button>
        ))}
        {!rows.length && <p className="list-empty">No matching clients.</p>}
      </div>
    </>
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
  session,
  signOut,
  onDenied,
}: {
  initial: CrmData;
  session: Session;
  signOut: () => void;
  onDenied: () => void;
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
  const canEdit = workspace.role !== "viewer";
  const views = pages.filter((v) => {
    if (v.id === "integrations" || v.id === "team")
      return workspace.role === "admin";
    if (v.id === "creative") return canEdit;
    return true;
  });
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
    } catch (e) {
      if (e instanceof AccessError && (e.status === 401 || e.status === 403))
        onDenied();
      throw e;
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
  const account = (collapsed: boolean) => (
    <div className="crm-account">
      {!collapsed && (
        <div className="account-details">
          <b>{session.email}</b>
          <small>
            {workspace.role} · {workspace.agency}
          </small>
        </div>
      )}
      <button
        type="button"
        className="rail-toggle"
        title="Sign out"
        aria-label="Sign out"
        onClick={signOut}
      >
        <LogOut size={17} />
        {!collapsed && "Sign out"}
      </button>
    </div>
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
            {account(collapsed)}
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
          {account(false)}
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
        {page === "clients" && (
          <Portfolio workspaces={session.workspaces} change={change} />
        )}
        {page === "team" && (
          <Team
            workspaceId={workspace.id}
            workspaceName={workspace.name}
            onDenied={onDenied}
          />
        )}
        {page === "integrations" && (
          <Integrations workspaceId={workspace.id} onDenied={onDenied} />
        )}
        {["overview", "contacts", "pipeline"].includes(page) && (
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
                    : canEdit
                      ? "Move an opportunity by dragging it or choosing a stage."
                      : "View opportunities by stage."}
              </p>
            </div>
            {canEdit ? (
              <Button
                type="button"
                disabled={busy}
                className="crm-primary"
                icon={<Plus />}
                onClick={() => setEdit(null)}
              >
                Add contact
              </Button>
            ) : (
              <span className="access-level">View only</span>
            )}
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
            busy={busy || !canEdit}
            move={(c, stageId) => {
              if (canEdit && !busy && c.opportunity.stageId !== stageId)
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
          readOnly={!canEdit}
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
        {find && (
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
        )}
      </dialog>
    </AppShellFrame>
  );
}
