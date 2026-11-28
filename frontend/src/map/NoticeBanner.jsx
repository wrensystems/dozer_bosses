import React, { useEffect, useState } from "react";

export function usePublishedNotice(simulated = false) {
  const [result, setResult] = useState({ notice: null });
  useEffect(() => {
    const path = (simulated ? "/api/demo/jasper" : "/api") + "/notices/public/";
    let controller, timer, stopped = false;
    const clear = () => {
      clearTimeout(timer);
      controller?.abort();
      controller = null;
    };
    async function check() {
      clear();
      if (!navigator.onLine) {
        setResult({ notice: null, offline: true });
        return;
      }
      const request = new AbortController();
      controller = request;
      const timeout = setTimeout(() => request.abort(), 8000);
      try {
        const response = await fetch(path, { credentials: "omit", cache: "no-store", redirect: "error", signal: request.signal });
        if (!response.ok) throw new Error();
        const body = await response.text();
        const notice = body ? JSON.parse(body) : null;
        if (notice !== null && (!notice.id || typeof notice.title !== "string")) throw new Error();
        if (controller === request && !stopped) setResult({ notice });
      } catch {
        if (controller === request && !stopped) setResult({ notice: null, failed: true });
      } finally {
        clearTimeout(timeout);
        if (controller === request && !stopped) timer = setTimeout(check, simulated ? 3000 : 10000);
      }
    }
    setResult({ notice: null });
    check();
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    return () => {
      stopped = true;
      clear();
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
    };
  }, [simulated]);
  return result;
}

export function PublishedNotice({ result, simulated = false, onLocate }) {
  const { notice, failed, offline } = result;
  if (offline || failed) return <p role="status" className="em-warning">Published evacuation notice status is unavailable{offline && " offline"}.</p>;
  if (!notice) return null;
  return <aside className="alert" role="status" aria-label="Published evacuation notice">
    <strong>{simulated ? "Exercise evacuation notice" : "Evacuation notice"} · {notice.title}</strong>
    {notice.message && <p>{notice.message}</p>}
    {notice.area_polygon?.length > 2 && onLocate && <button type="button" onClick={() => onLocate(notice.area_polygon)}>Show evacuation boundary</button>}
  </aside>;
}

export default function NoticeBanner() {
  return <PublishedNotice result={usePublishedNotice()} />;
}
