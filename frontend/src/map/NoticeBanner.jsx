import React, { useEffect, useState } from "react";
import { fetchPublicJSON } from "./data.js";

export default function NoticeBanner() {
  const [notice, setNotice] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function check() {
      try {
        const result = await fetchPublicJSON("/api/notices/active/", controller.signal);
        if (result !== null && (!result?.id || typeof result.title !== "string")) throw new Error("Invalid notice");
        if (!controller.signal.aborted) { setNotice(result); setFailed(false); }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(check, 10000);
      }
    }
    check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);
  if (!notice && !failed) return null;
  return <aside className="alert" role="status">
    {notice && <><small>Evacuation Planner · Internal notice</small><br/><strong>{failed ? "Last received notice" : "Evacuation notice"} · {notice.title}</strong><p>{notice.message}</p></>}
    {failed && <span>Current evacuation notice status is unavailable.</span>}
  </aside>;
}
