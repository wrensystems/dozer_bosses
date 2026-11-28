import { useEffect, useState } from "react";
import { fetchPublicJSON } from "./data.js";

const LOADING = { state: "loading", value: null };
const IDLE = { state: "idle", value: null };
const POLL_MS = 5 * 60 * 1000;

// The scoped worker resolves installed geographic files at their original public URLs.
export function useDocument(url, parse, revision, poll = false) {
  const [entry, setEntry] = useState(null);
  useEffect(() => {
    if (!url) return;
    let cancelled = false,
      timer,
      active;
    async function load() {
      active = new AbortController();
      const timeout = setTimeout(() => active.abort(), poll ? 40000 : 25000);
      try {
        const value = parse(await fetchPublicJSON(url, active.signal));
        if (!cancelled)
          setEntry({ url, state: poll ? value.state : "ready", value });
      } catch {
        if (!cancelled)
          setEntry((old) =>
            old?.url === url && old.value
              ? { ...old, state: "stale" }
              : { url, state: "unavailable", value: null },
          );
      } finally {
        clearTimeout(timeout);
        if (!cancelled && poll) timer = setTimeout(load, POLL_MS);
      }
    }
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      active?.abort();
    };
  }, [url, parse, revision, poll]);
  return !url ? IDLE : entry?.url === url ? entry : LOADING;
}
