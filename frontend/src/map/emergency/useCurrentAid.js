import { useCallback, useEffect, useRef, useState } from "react";
import { EMPTY } from "../province/data.js";
import { prepareCurrentAid } from "./currentAid.js";

const REFRESH_INTERVAL_MS = 60000;
const REQUEST_TIMEOUT_MS = 15000;
export const DEMO_REFRESH_INTERVAL_MS = 3000;

function emptyFeed(state) {
  return { state, features: EMPTY };
}

export default function useCurrentAid(enabled, simulated = false) {
  const [feed, setFeed] = useState(() => emptyFeed("loading"));
  const active = useRef(null);
  const clear = useCallback((state) => {
    active.current?.abort();
    active.current = null;
    setFeed(emptyFeed(state));
  }, []);
  const refresh = useCallback(async () => {
    if (!enabled || document.visibilityState === "hidden") return;
    if (!navigator.onLine) {
      clear("offline");
      return;
    }
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    if (!simulated) setFeed(emptyFeed("loading"));
    const timeout = window.setTimeout(() => {
      if (active.current === controller) clear("unavailable");
    }, simulated ? DEMO_REFRESH_INTERVAL_MS : REQUEST_TIMEOUT_MS);
    controller.signal.addEventListener("abort", () => window.clearTimeout(timeout), { once: true });
    try {
      const response = await fetch(simulated ? "/api/demo/jasper/mutual-aid/map/" : "/api/mutual-aid/map/", {
        method: "GET",
        credentials: "omit",
        mode: "same-origin",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
      });
      if (!response.ok || response.redirected) throw Error("Current assistance unavailable");
      const features = prepareCurrentAid(await response.json());
      if (active.current === controller) {
        setFeed((old) => {
          if (!navigator.onLine) return emptyFeed("offline");
          if (simulated && old.state === "ready" && JSON.stringify(old.features) === JSON.stringify(features)) return old;
          return { state: "ready", features };
        });
      }
    } catch {
      if (active.current === controller) setFeed(emptyFeed("unavailable"));
    } finally {
      window.clearTimeout(timeout);
      if (active.current === controller) active.current = null;
    }
  }, [enabled, simulated, clear]);

  useEffect(() => {
    if (!enabled) {
      clear("loading");
      return;
    }
    const offline = () => clear("offline");
    const visibility = () => {
      if (document.visibilityState === "hidden")
        clear(navigator.onLine ? "loading" : "offline");
      else refresh();
    };
    const pageHide = () => clear(navigator.onLine ? "loading" : "offline");
    const pageShow = (event) => {
      if (event.persisted) visibility();
    };
    visibility();
    const interval = window.setInterval(refresh, simulated ? DEMO_REFRESH_INTERVAL_MS : REFRESH_INTERVAL_MS);
    window.addEventListener("offline", offline);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("pagehide", pageHide);
    window.addEventListener("pageshow", pageShow);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pagehide", pageHide);
      window.removeEventListener("pageshow", pageShow);
      document.removeEventListener("visibilitychange", visibility);
      active.current?.abort();
      active.current = null;
    };
  }, [enabled, simulated, refresh, clear]);

  return { ...feed, refresh };
}
