import { useEffect, useRef } from "react";

// For panels with one pending submit. Leaving a panel stops waiting for its
// response, including any late access errors that could redirect a new view.
// A write may already have committed on the server.
export function useActionSignal() {
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  return () => {
    pending.current?.abort();
    pending.current = new AbortController();
    return pending.current.signal;
  };
}
