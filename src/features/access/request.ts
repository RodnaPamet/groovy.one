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
export async function request<T>(
  path: string,
  body?: object,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body && { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    cache: "no-store",
    credentials: "same-origin",
    mode: "same-origin",
    redirect: "error",
    signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new AccessError(
      response.status,
      result?.code ?? "",
      typeof result?.error === "string"
        ? result.error
        : "The request could not be completed. Please try again.",
    );
  }
  return result;
}

export function messageFor(error: unknown) {
  return error instanceof AccessError
    ? error.message
    : "Unable to connect. Check your connection and try again.";
}
