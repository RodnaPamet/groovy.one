"use client";

import { flushSync } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronsUpDown,
  Columns3,
  CalendarCheck,
  ClipboardList,
  LayoutDashboard,
  Building2,
  LogOut,
  Activity,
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
import Portfolio from "@/features/agency/Portfolio";
import { SupportPortal, SupportAdmin } from "@/features/access/Support";
import SignIn from "@/features/access/SignIn";
import Operations from "./Operations";
import Team from "@/features/access/Team";
import Integrations from "@/features/integrations/Integrations";
import {
  bindSession,
  loadSession,
  SessionApi,
  useSessionRequest,
  type SessionRequest,
  messageFor,
  AccessError,
} from "@/features/access/request";
import type { Session, Workspace as ClientWorkspace } from "@/server/types";
import Studio from "@/features/studio/Studio";
import type {
  Contact,
  CrmData,
  ContactInput,
  ContactUpdate,
} from "@/server/types";
import { initials, matches, records } from "./records";
import Editor from "./Editor";
import { Pipeline } from "./Pipeline";
import { Forms } from "../forms/Forms";
import { Workday } from "./Workday";
import { Overview, People } from "./Sales";

const pages = [
  { id: "overview", name: "Overview", icon: LayoutDashboard },
  { id: "contacts", name: "Contacts", icon: Users },
  { id: "pipeline", name: "Pipeline", icon: Columns3 },
  { id: "workday", name: "Workday", icon: CalendarCheck },
  { id: "forms", name: "Forms", icon: ClipboardList },
  { id: "creative", name: "Creative Studio", icon: Video },
  { id: "clients", name: "Clients", icon: Building2 },
  { id: "team", name: "Team", icon: UsersRound },
  { id: "operations", name: "Operations", icon: Activity },
  { id: "integrations", name: "Integrations", icon: Plug },
] as const;
type Page = (typeof pages)[number]["id"];

function availablePages(role: ClientWorkspace["role"]) {
  return pages.filter(({ id }) => {
    if (
      id === "forms" ||
      id === "operations" ||
      id === "integrations" ||
      id === "team"
    )
      return role === "admin";
    if (id === "creative") return role !== "viewer";
    return true;
  });
}

// Keep history tab-local. Never serialize forms, filters or search terms.
function locationFor(workspace: string, page: Page = "overview") {
  const params = new URLSearchParams({ workspace });
  if (page !== "overview") params.set("view", page);
  return window.location.pathname + "?" + params;
}

function workspaceChoices(workspaces: Session["workspaces"]) {
  const names = new Set<string>();
  const repeated = new Set<string>();
  for (const { name } of workspaces) {
    const key = name.toLowerCase();
    if (names.has(key)) repeated.add(key);
    names.add(key);
  }
  return workspaces.map(({ id, name, agency }) => ({
    id,
    label: repeated.has(name.toLowerCase()) ? name + " · " + agency : name,
  }));
}

export default function Workspace() {
  const [version, setVersion] = useState(0);
  const [login, setLogin] = useState<{
    profile: Session;
    tag: string;
    request: SessionRequest;
    signal: AbortSignal;
  } | null>();
  const session = login?.profile;
  const [ready, setReady] = useState<{
    data: CrmData;
    page: Page;
    signal: AbortSignal;
  }>();
  const active = useRef<AbortController | null>(null);
  const [problem, setProblem] = useState("");
  const clear = useCallback((message = "") => {
    // Invalidate immediately, even before React disposes the previous tree.
    active.current?.abort();
    setProblem(message);
    setLogin(undefined);
    setReady(undefined);
  }, []);
  const refresh = useCallback(() => {
    clear();
    setVersion((v) => v + 1);
  }, [clear]);
  const change = useCallback(
    (id: string) => {
      window.history.pushState(null, "", locationFor(id));
      refresh();
    },
    [refresh],
  );
  const onDenied = useCallback(() => {
    if (!ready || ready.signal.aborted) return;
    // Leave the protected panel before rechecking access. A persistent denial
    // must not reopen that panel and repeatedly retry its request.
    window.history.replaceState(null, "", locationFor(ready.data.workspaceId));
    refresh();
  }, [ready, refresh]);
  const resetAccount = useCallback(() => {
    window.history.replaceState(null, "", window.location.pathname);
    try {
      localStorage.setItem("groovy.account-change", crypto.randomUUID());
    } catch {}
    refresh();
  }, [refresh]);
  async function signOut() {
    if (!login) return;
    try {
      await login.request("/api/session", { action: "logout" });
      resetAccount();
    } catch (e) {
      if (!login.signal.aborted) clear(messageFor(e));
    }
  }
  useEffect(() => {
    const abort = new AbortController();
    active.current = abort;
    const signal = abort.signal;
    const params = new URLSearchParams(window.location.search);
    const initialize = async () => {
      try {
        const { profile, tag } = await loadSession(signal);
        if (signal.aborted) return;
        const request = bindSession(tag, signal, () =>
          clear("Your session changed. Check your account before continuing."),
        );
        setLogin({ profile, tag, request, signal });
        if (profile.support) return;
        const ids = params.getAll("workspace");
        const id = ids[0] ?? profile.workspaces[0]?.id;
        const client = profile.workspaces.find((w) => w.id === id);
        if (!client || ids.length > 1) {
          setProblem("No workspace access");
          return;
        }
        const data = await records(request, client, undefined);
        if (signal.aborted) return;
        const views = params.getAll("view");
        const page =
          (ids.length === 1 && views.length === 1
            ? availablePages(client.role).find((p) => p.id === views[0])?.id
            : undefined) ?? "overview";
        window.history.replaceState(null, "", locationFor(client.id, page));
        setReady({ data, page, signal });
      } catch (e) {
        if (signal.aborted) return;
        if (e instanceof AccessError && e.status === 401) setLogin(null);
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
      if (e.key === "groovy.account-change" || e.key === null) refresh();
    };
    // A browser history snapshot can retain an entire live document even
    // when HTTP responses use no-store. Remove its protected tree before freeze.
    const hide = () => flushSync(() => clear());
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    window.addEventListener("storage", onStorage);
    window.addEventListener("popstate", refresh);
    return () => {
      abort.abort();
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("popstate", refresh);
    };
  }, [version, refresh, clear]);

  useEffect(() => {
    if (!login) return;
    const abort = new AbortController();
    const signal = AbortSignal.any([login.signal, abort.signal]);
    let pending = false;
    const check = async () => {
      if (document.hidden || signal.aborted || pending) return;
      pending = true;
      try {
        const current = await loadSession(signal);
        if (
          !signal.aborted &&
          (current.tag !== login.tag ||
            JSON.stringify(current.profile) !== JSON.stringify(login.profile))
        )
          refresh();
      } catch (e) {
        if (signal.aborted) return;
        if (e instanceof AccessError && e.status === 401) refresh();
        else clear("Unable to verify your access. Reconnect and try again.");
      } finally {
        pending = false;
      }
    };
    const timer = window.setInterval(check, 30_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      abort.abort();
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [login, refresh, clear]);

  if (login?.profile.support)
    return (
      <SessionApi value={login.request}>
        <SupportPortal signOut={signOut} />
      </SessionApi>
    );
  if (login === null) return <SignIn onSuccess={resetAccount} />;
  if (!ready || !session || !login)
    return (
      <div className="groovy-loading" role="status">
        <Logo />
        <h1>{problem || "Opening your workspace…"}</h1>
        {problem && (
          <>
            {problem === "No workspace access" && (
              <p>Ask your administrator for access or choose another client.</p>
            )}
            {workspaceChoices(session?.workspaces ?? []).map(
              ({ id, label }) => (
                <Button
                  key={id}
                  className="open-workspace"
                  onClick={() => change(id)}
                >
                  Open {label}
                </Button>
              ),
            )}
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
    <SessionApi value={login.request}>
      <Client
        key={session.id + ":" + ready.data.workspaceId + ":" + version}
        initial={ready.data}
        initialPage={ready.page}
        signal={ready.signal}
        session={session}
        change={change}
        signOut={signOut}
        onDenied={onDenied}
      />
    </SessionApi>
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

function WelcomeArt() {
  return (
    <svg viewBox="0 0 270 186" fill="none" aria-hidden="true" focusable="false">
      <circle cx="139" cy="93" r="87" fill="currentColor" opacity=".09" />
      <circle cx="139" cy="93" r="72" stroke="currentColor" opacity=".22" />
      <g transform="rotate(10 148 87)">
        <rect
          x="73"
          y="34"
          width="147"
          height="95"
          rx="14"
          fill="#ffc16d"
          stroke="#743510"
        />
        <path d="M75 53h144" stroke="#743510" />
      </g>
      <g transform="rotate(-8 117 98)">
        <rect x="43" y="53" width="153" height="97" rx="14" fill="#733615" />
        <rect
          x="43"
          y="49"
          width="153"
          height="97"
          rx="14"
          fill="#fff3dc"
          stroke="#743510"
          strokeWidth="1.5"
        />
        <circle cx="83" cy="98" r="22" fill="#ffc16d" />
        <circle cx="83" cy="91" r="7" fill="#743510" />
        <path d="M70 111a13 11 0 0 1 26 0" fill="#743510" />
        <g stroke="#743510" strokeWidth="5" strokeLinecap="round">
          <path d="M121 85h48" />
          <path d="M121 98h36M121 111h23" opacity=".4" />
        </g>
      </g>
      <path
        d="M37 24v28M23 38h28M230 123v40M210 143h40M220 133l20 20M220 153l20-20"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="251" cy="119" r="3" fill="currentColor" />
    </svg>
  );
}

function Client({
  initial,
  initialPage,
  signal,
  change,
  session,
  signOut,
  onDenied,
}: {
  initial: CrmData;
  initialPage: Page;
  signal: AbortSignal;
  session: Session;
  signOut: () => void;
  onDenied: () => void;
  change: (id: string) => void;
}) {
  const request = useSessionRequest();
  const [data, setData] = useState(initial);
  const [page, setPage] = useState<Page>(initialPage);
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
  const welcome = page === "overview" && data.contacts.length === 0;
  const addContact = canEdit && (
    <Button
      type="button"
      disabled={busy}
      className="crm-primary"
      icon={<Plus />}
      onClick={() => setEdit(null)}
    >
      Add contact
    </Button>
  );
  const views = availablePages(workspace.role);
  const pageName = views.find((v) => v.id === page)?.name;
  const context = workspace.name + " · " + workspace.agency;
  useEffect(() => {
    const original = document.title;
    document.title = context + " | " + pageName + " | groovy.one";
    return () => {
      document.title = original;
    };
  }, [context, pageName]);
  const switcher = (
    <label className="crm-switch">
      <span className="tenant-glyph" aria-hidden>
        {initials(workspace.name)}
      </span>
      <span className="crm-switch-name">
        <strong>{workspace.name}</strong>
        <small id="current-agency">
          <span className="sr-only">Agency </span>
          {workspace.agency}
        </small>
      </span>
      <ChevronsUpDown size={15} aria-hidden />
      <select
        aria-label="Client workspace"
        aria-describedby="current-agency"
        value={workspace.id}
        disabled={busy}
        onChange={(e) => change(e.target.value)}
      >
        {workspaceChoices(data.workspaces).map(({ id, label }) => (
          <option key={id} value={id} title={label}>
            {label}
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
    if (signal.aborted || !views.some(({ id }) => id === p)) return;
    if (page !== p)
      window.history.pushState(null, "", locationFor(workspace.id, p));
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
      const result = await records(request, workspace, change);
      if (!signal.aborted) setData(result);
    } catch (e) {
      if (signal.aborted) return;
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
      collapseStorageKey={`groovy.nav-collapsed:${session.id}:${workspace.id}`}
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
          <span className="page-name">{pageName}</span>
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
          <Portfolio
            session={session}
            workspaceId={workspace.id}
            change={change}
            onDenied={onDenied}
          />
        )}
        {page === "operations" && (
          <Operations id={workspace.id} name={context} onDenied={onDenied} />
        )}
        {page === "team" &&
          session.agencies.some((a) => a.id === workspace.agencyId) && (
            <SupportAdmin
              workspace={workspace.id}
              name={context}
              onDenied={onDenied}
            />
          )}
        {page === "team" && (
          <Team
            workspaceId={workspace.id}
            workspaceName={context}
            onDenied={onDenied}
          />
        )}
        {page === "integrations" && (
          <Integrations
            workspaceId={workspace.id}
            workspaceName={context}
            onDenied={onDenied}
          />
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
              {!welcome && (
                <p>
                  {page === "overview"
                    ? "All opportunities at " + workspace.name
                    : page === "contacts"
                      ? data.contacts.length +
                        (data.contacts.length === 1
                          ? " person in "
                          : " people in ") +
                        workspace.name
                      : canEdit
                        ? "Move an opportunity by dragging it or choosing a stage."
                        : "View opportunities by stage."}
                </p>
              )}
            </div>
            {canEdit ? (
              !welcome && addContact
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
        {welcome && (
          <section
            className="crm-panel crm-welcome"
            aria-labelledby="welcome-heading"
          >
            <WelcomeArt />
            <div>
              <h2 id="welcome-heading">
                Welcome to{" "}
                {workspace.name.length > 36 ? "your workspace" : workspace.name}
              </h2>
              <p>
                {canEdit
                  ? "Add your first contact to start the pipeline. You can enter a deal value and stage now or fill them in later."
                  : "Your team hasn’t added any contacts yet. Once they do, you’ll see the sales pipeline here."}
              </p>
              {addContact}
            </div>
          </section>
        )}
        {page === "overview" && !welcome && <Overview {...common} show={go} />}
        {page === "contacts" && (
          <People
            {...common}
            onDenied={onDenied}
            onData={setData}
            editing={edit !== undefined}
            stage={stage}
            setStage={setStage}
          />
        )}
        {page === "forms" && workspace.role === "admin" && (
          <Forms workspace={workspace.id} onDenied={onDenied} />
        )}
        {page === "workday" && (
          <Workday
            data={data}
            workspace={workspace}
            user={session.id}
            onDenied={onDenied}
          />
        )}
        {page === "pipeline" && (
          <Pipeline
            {...common}
            user={session.id}
            workspace={workspace}
            onData={setData}
            onDenied={onDenied}
            busy={busy || !canEdit}
          />
        )}
        {page === "creative" && (
          <Studio
            admin={workspace.role === "admin"}
            workspaceId={workspace.id}
            workspaceName={context}
          />
        )}
      </div>
      {edit !== undefined && (
        <Editor
          onDenied={onDenied}
          workspaceName={context}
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
            <p className="find-context">{context}</p>
            <label>
              <Search size={18} />
              <input
                aria-label="Search contacts and pages"
                placeholder="Search contacts and pages…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    matchesFound.length &&
                    !e.nativeEvent.isComposing
                  ) {
                    // Consume Enter before the new sheet focuses its Close button.
                    e.preventDefault();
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
