import { useEffect, useState } from "react";
import { getActiveNotice } from "../api/client.js";

export const POLL_MS = 10000;

// Polling keeps the boilerplate simple; push notifications (web push/FCM) are future work.
export default function useActiveNotice(enabled = true, intervalMs = POLL_MS) {
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    const poll = () =>
      getActiveNotice()
        .then((n) => live && setNotice(n && n.id ? n : null))
        .catch(() => {}); // keep the last known state when offline
    poll();
    const timer = setInterval(poll, intervalMs);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [enabled, intervalMs]);
  return notice;
}
