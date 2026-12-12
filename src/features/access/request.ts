import { createContext, useContext } from "react";
import type { Session } from "@/server/types";

export class AccessError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Only the API can establish a session or authorize a workspace action.
// Keep credentials and temporary codes in request bodies, never in URLs.
async function send<T>(
  path: string,
  body?: object,
  signal?: AbortSignal,
  tag?: string,
  method = body ? "POST" : "GET",
) {
  const response = await fetch(path, {
    method,
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(tag && { "X-Groovy-Session": tag }),
    },
    body: body && JSON.stringify(body),
    cache: "no-store",
    credentials: "same-origin",
    mode: "same-origin",
    redirect: "error",
    signal,
  });
  const result = await response.json().catch(() => null);
  signal?.throwIfAborted();
  if (!response.ok || !result) {
    throw new AccessError(
      response.status,
      result?.code ?? "",
      typeof result?.error === "string"
        ? result.error
        : "The request could not be completed. Please try again.",
    );
  }
  return { data: result as T, headers: response.headers };
}

export async function authenticate<T>(body: object) {
  return (await send<T>("/api/session", body)).data;
}

export async function loadSession(signal: AbortSignal) {
  const { data: profile, headers } = await send<Session>(
    "/api/session",
    undefined,
    AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  );
  const tag = headers.get("X-Groovy-Session");
  if (!tag)
    throw new AccessError(
      503,
      "MISSING_SESSION",
      "Unable to verify this session.",
    );
  return { profile, tag };
}

// Bind the tag to the mounted tree. A mutable global would let an old form
// silently pick up the replacement account's tag.
export function bindSession(
  tag: string,
  lifetime: AbortSignal,
  refresh: () => void,
) {
  return async function request<T>(
    path: string,
    body?: object,
    signal?: AbortSignal,
    method?: "PATCH",
  ): Promise<T> {
    const active = signal ? AbortSignal.any([lifetime, signal]) : lifetime;
    active.throwIfAborted();
    try {
      return (await send<T>(path, body, active, tag, method)).data;
    } catch (e) {
      if (!active.aborted && e instanceof AccessError && e.status === 401)
        refresh();
      throw e;
    }
  };
}

export type SessionRequest = ReturnType<typeof bindSession>;
export const SessionApi = createContext<SessionRequest | null>(null);
export function useSessionRequest() {
  const request = useContext(SessionApi);
  if (!request) throw new Error("Missing session context");
  return request;
}

export function messageFor(error: unknown) {
  return error instanceof AccessError
    ? error.message
    : "Unable to connect. Check your connection and try again.";
}
