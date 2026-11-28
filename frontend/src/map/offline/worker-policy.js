import { readAidSelection } from "../../utils/aidSelection.js";

const PRIVATE_HEADERS = [
  "authorization",
  "proxy-authorization",
  "cookie",
  "x-api-key",
  "x-auth-token",
  "x-csrftoken",
  "range",
];
const DOCUMENTS = new Set(["/map/", "/map/index.html"]);
const MAP_QUERIES = new Set(["", "?view=history", "?scenario=fort-mcmurray", "?scenario=jasper-2024"]);
const LICENCES = "/map/licences.html";

function publicMapQuery(search) {
  if (MAP_QUERIES.has(search)) return true;
  const aid = "aid=(request|offer)-[1-9]\\d*";
  const jasper = "scenario=jasper-2024";
  return new RegExp(`^\\?(?:${aid}|${jasper}&${aid}|${aid}&${jasper})$`).test(search) &&
    Boolean(readAidSelection(search));
}

export function isMapClient(value, origin) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (
      url.origin === origin &&
      DOCUMENTS.has(url.pathname) &&
      publicMapQuery(url.search)
    );
  } catch {
    return false;
  }
}

// Matching is exact, independent of where a page links. Never apply an HTML
// fallback to unknown map routes, private endpoints or another application.
export function publicRoute(request, origin, shellAssets, packPaths) {
  if (
    request.method !== "GET" ||
    PRIVATE_HEADERS.some((h) => request.headers.has(h))
  )
    return null;
  const url = new URL(request.url);
  if (url.origin !== origin || url.username || url.password) return null;
  if (request.mode === "navigate") {
    if (DOCUMENTS.has(url.pathname) && publicMapQuery(url.search))
      return { kind: "shell", path: "/map/index.html" };
    if (url.pathname === LICENCES && !url.search)
      return { kind: "shell", path: LICENCES };
    return null;
  }
  if (
    url.search ||
    url.hash ||
    request.credentials === "include" ||
    request.cache === "no-store" ||
    request.headers.has("X-IAP-Map-Download")
  )
    return null;
  if (shellAssets.has(url.pathname))
    return { kind: "shell", path: url.pathname };
  return packPaths.has(url.pathname)
    ? { kind: "pack", path: url.pathname }
    : null;
}

const MIME = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
};

async function matches(bytes, entry) {
  if (bytes.byteLength !== entry.bytes) return false;
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return hex === entry.sha256;
}

export async function fetchVerifiedShellAsset(entry) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(entry.url, {
      signal: controller.signal,
      credentials: "omit",
      mode: "same-origin",
      redirect: "error",
      cache: "no-store",
      referrerPolicy: "no-referrer",
    });
    if (
      !response.ok ||
      response.status !== 200 ||
      response.redirected ||
      /(?:^|,)\s*(?:private|no-store)\b/i.test(
        response.headers.get("cache-control") || "",
      )
    ) {
      throw Error("Map shell response cannot be stored");
    }
    const bytes = await response.arrayBuffer();
    if (!(await matches(bytes, entry)))
      throw Error("Map shell checksum mismatch");
    // Only the verified public file bytes and their content type enter storage.
    const ext = entry.url.slice(entry.url.lastIndexOf("."));
    return new Response(bytes, {
      headers: {
        "Content-Type":
          MIME[ext] ||
          response.headers.get("content-type") ||
          "application/octet-stream",
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyShell(cache, entries) {
  // Bound concurrency and settle writes before the caller cleans a failed stage.
  const pending = entries.slice();
  const jobs = Array.from({ length: Math.min(3, entries.length) }, async () => {
    while (pending.length) {
      const entry = pending.shift();
      const cached = await cache.match(entry.url);
      if (cached && (await matches(await cached.arrayBuffer(), entry)))
        continue;
      const verified = await fetchVerifiedShellAsset(entry);
      await cache.put(entry.url, verified);
    }
  });
  const result = await Promise.allSettled(jobs);
  const failure = result.find((item) => item.status === "rejected");
  if (failure) throw failure.reason;
}
