const WORKER = "/map/sw.js";
const SCOPE = "/map/";

export function mapWorkerSupport() {
  if (!import.meta.env.PROD)
    return {
      supported: false,
      reason: "Offline downloads are available in the production map preview.",
    };
  if (
    !window.isSecureContext ||
    !("serviceWorker" in navigator) ||
    !window.caches ||
    !window.indexedDB ||
    !crypto.subtle
  ) {
    return {
      supported: false,
      reason:
        "Offline downloads need secure browser storage and service worker support.",
    };
  }
  if (!navigator.locks || typeof DecompressionStream !== "function") {
    return {
      supported: false,
      reason:
        "This browser lacks the storage locking or gzip support required to install a complete map.",
    };
  }
  return { supported: true, reason: "" };
}

function listen(promise, signal) {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

async function awaitControl(registration, signal) {
  const service = navigator.serviceWorker;
  const script = new URL(WORKER, location.origin).href;
  function matches() {
    return service.controller?.scriptURL === script;
  }
  if (matches()) return service.controller;
  const seen = new Set();
  let notify;
  const controlled = new Promise((resolve, reject) => {
    notify = () => {
      if (matches()) {
        resolve(service.controller);
        return;
      }
      for (const worker of [
        registration.installing,
        registration.waiting,
        registration.active,
      ]) {
        if (!worker || seen.has(worker)) continue;
        seen.add(worker);
        worker.addEventListener("statechange", notify);
      }
      if (registration.active?.state === "activated") {
        registration.active.postMessage({ type: "MAP_SHELL_CLAIM" });
      } else if (
        !registration.active &&
        [...seen].some((worker) => worker.state === "redundant") &&
        !registration.installing &&
        !registration.waiting
      ) {
        reject(
          Error(
            "The offline map application could not be installed. Reconnect and retry.",
          ),
        );
      }
    };
    service.addEventListener("controllerchange", notify);
    registration.addEventListener("updatefound", notify);
    notify();
  });
  try {
    return await listen(controlled, signal);
  } finally {
    service.removeEventListener("controllerchange", notify);
    registration.removeEventListener("updatefound", notify);
    for (const worker of seen)
      worker.removeEventListener("statechange", notify);
  }
}

export async function ensureMapWorkerReady({ signal } = {}) {
  const support = mapWorkerSupport();
  if (!support.supported) throw Error(support.reason);
  const deadline = new AbortController();
  const abort = () =>
    deadline.abort(
      signal.reason ||
        new DOMException("Map installation cancelled", "AbortError"),
    );
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(
    () =>
      deadline.abort(
        new Error(
          "The map application did not finish preparing offline. Try again online.",
        ),
      ),
    60000,
  );
  let channel;
  try {
    deadline.signal.throwIfAborted();
    const service = navigator.serviceWorker;
    const scope = new URL(SCOPE, location.origin).href;
    const script = new URL(WORKER, location.origin).href;
    let registration = await listen(
      service.getRegistration(scope),
      deadline.signal,
    );
    if (
      registration?.scope !== scope ||
      registration.active?.scriptURL !== script
    ) {
      registration = await listen(
        service.register(WORKER, { scope: SCOPE, updateViaCache: "none" }),
        deadline.signal,
      );
    }
    const worker = await awaitControl(registration, deadline.signal);
    channel = new MessageChannel();
    const confirmation = new Promise((resolve, reject) => {
      channel.port1.onmessage = ({ data }) => {
        if (
          data?.ok &&
          typeof data.version === "string" &&
          Number.isSafeInteger(data.bytes) &&
          data.bytes > 0 &&
          Number.isSafeInteger(data.assets) &&
          data.assets > 0
        ) {
          resolve({
            version: data.version,
            bytes: data.bytes,
            assets: data.assets,
          });
        } else
          reject(
            Error(
              data?.error ||
                "Unable to verify the complete offline map application.",
            ),
          );
      };
    });
    worker.postMessage({ type: "MAP_SHELL_ENSURE" }, [channel.port2]);
    return await listen(confirmation, deadline.signal);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
    channel?.port1.close();
  }
}
