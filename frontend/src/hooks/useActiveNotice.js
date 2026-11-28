import { useEffect, useState } from "react";
import { getActiveNotice } from "../api/client.js";

export const POLL_MS = 10000;

// Polling keeps the boilerplate simple; push notifications (web push/FCM) are future work.
export default function useActiveNotice(enabled = true, intervalMs = POLL_MS) {
  // An undefined notice means the first successful check is still pending.
  const [notice, setNotice] = useState(undefined);
  const [checkFailed, setCheckFailed] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setNotice(undefined);
      setCheckFailed(false);
      return;
    }
    let live = true;
    let requestNumber = 0;
    let lastApplied = 0;
    const poll = async () => {
      const number = ++requestNumber;
      try {
        const active = await getActiveNotice();
        if (live && number > lastApplied) {
          lastApplied = number;
          setNotice(active?.id ? active : null);
          setCheckFailed(false);
        }
      } catch {
        if (live && number > lastApplied) setCheckFailed(true);
      }
    };
    poll();
    const timer = setInterval(poll, intervalMs);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [enabled, intervalMs]);
  return { notice, checkFailed };
}
