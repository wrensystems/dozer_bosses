import { readActivePackAsset } from "./pack-reader.js";
import {
  isMapClient,
  publicRoute,
  verifyShell,
  fetchVerifiedShellAsset,
} from "./worker-policy.js";

// These constants are embedded from the finished Vite outputs at build time.
const shell = __MAP_SHELL__;
const shellAssets = new Map(shell.assets.map((file) => [file.url, file]));
const allowedPack = new Set(__MAP_PUBLIC_PATHS__);
const prefix = "iapgo-map-shell-v1-";
const cacheName = prefix + shell.version;
let verification;

function prepare() {
  if (!verification) {
    verification = (async () => {
      const existed = await caches.has(cacheName);
      const cache = await caches.open(cacheName);
      try {
        await verifyShell(cache, shell.assets);
      } catch (error) {
        if (!existed) await caches.delete(cacheName);
        throw error;
      }
    })().finally(() => {
      verification = null;
    });
  }
  return verification;
}

self.addEventListener("install", (event) => event.waitUntil(prepare()));
// Use the normal waiting-worker lifecycle for upgrades. An open map can still
// request lazy chunks belonging to its original build until that map closes.
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== cacheName)
          await caches.delete(key);
      }
    })(),
  ),
);

self.addEventListener("message", (event) => {
  if (!isMapClient(event.source?.url, self.location.origin)) return;
  if (event.data?.type === "MAP_SHELL_CLAIM") {
    event.waitUntil(self.clients.claim());
    return;
  }
  if (event.data?.type !== "MAP_SHELL_ENSURE" || !event.ports[0]) return;
  const port = event.ports[0];
  event.waitUntil(
    (async () => {
      try {
        await prepare();
        port.postMessage({
          ok: true,
          version: shell.version,
          bytes: shell.bytes,
          assets: shell.assets.length,
        });
      } catch {
        port.postMessage({
          ok: false,
          error: "The complete offline map application could not be verified.",
        });
      } finally {
        port.close();
      }
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const route = publicRoute(
    event.request,
    self.location.origin,
    shellAssets,
    allowedPack,
  );
  if (!route) return;
  if (route.kind === "pack") {
    event.respondWith(
      (async () => {
        // A storage error must leave the online application usable. The pack
        // reader never exposes staging caches or creates them on a miss.
        let response;
        try {
          response = await readActivePackAsset(event.request);
        } catch {
          /* network fallback */
        }
        return response || fetch(event.request);
      })(),
    );
    return;
  }
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const existing = await cache.match(route.path);
      if (existing) return existing;
      const response = await fetchVerifiedShellAsset(
        shellAssets.get(route.path),
      );
      await cache.put(route.path, response.clone());
      return response;
    })(),
  );
});
