// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  mkdtemp,
  realpath,
  readFile,
  writeFile,
  mkdir,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "vite";
import { createHash } from "node:crypto";
import {
  publicRoute,
  isMapClient,
  fetchVerifiedShellAsset,
  verifyShell,
} from "../src/map/offline/worker-policy.js";
import { mapShellFiles, mapShellBuild } from "../mapShellBuild.mjs";

const origin = "https://map.test";
const shells = new Set([
  "/map/index.html",
  "/map/licences.html",
  "/assets/map-sharing.js",
]);
const pack = new Set(["/map-data/alberta/base/boundary.geojson"]);
const packPath = [...pack][0];
const request = (path, props = {}) => ({
  url: new URL(path, origin).href,
  method: "GET",
  mode: "cors",
  headers: new Headers(),
  ...props,
});
const route = (url, props) =>
  publicRoute(request(url, props), origin, shells, pack);
const entry = (url, body) => ({
  url,
  bytes: Buffer.byteLength(body),
  sha256: createHash("sha256").update(body).digest("hex"),
});
afterEach(() => vi.unstubAllGlobals());

describe("scoped service worker routing", () => {
  it("recognizes only the public map navigations and its exact shell or pack members", () => {
    for (const path of [
      "/map/",
      "/map/index.html",
      "/map/?view=history",
      "/map/?scenario=fort-mcmurray",
      "/map/?scenario=jasper-2024",
      "/map/?scenario=jasper-2024&aid=request-27",
      "/map/?aid=offer-31&scenario=jasper-2024",
      "/map/?aid=request-27",
      "/map/?aid=offer-31",
    ]) {
      expect(route(path, { mode: "navigate" })).toEqual({
        kind: "shell",
        path: "/map/index.html",
      });
      expect(isMapClient(origin + path, origin)).toBe(true);
    }
    expect(route("/map/licences.html", { mode: "navigate" })).toEqual({
      kind: "shell",
      path: "/map/licences.html",
    });
    expect(route("/assets/map-sharing.js")).toEqual({
      kind: "shell",
      path: "/assets/map-sharing.js",
    });
    expect(route(packPath)).toEqual({ kind: "pack", path: packPath });
  });
  it("bypasses private requests, unsupported paths, cross-origin URLs and pack downloads", () => {
    for (const path of [
      "/",
      "/intake/",
      "/map/private",
      "/map/?token=hidden",
      "/map/?view=history&token=hidden",
      "/map/?aid=request-27&token=hidden",
      "/map/?aid=request-27&aid=offer-31",
      "/map/?aid=request-0",
      "/map/?scenario=jasper-2024&aid=request-0",
      "/map/?scenario=jasper-2024&aid=request-27&token=hidden",
      "/api/notices/active/",
      "/api/map/feeds/wildfires/",
      "/api/mutual-aid/map/",
      "/api/demo/jasper/mutual-aid/map/",
      "/api/demo/jasper/scenario/",
      "/django-admin/",
      "https://another.test/map/",
    ]) {
      expect(route(path, { mode: "navigate" })).toBeNull();
      expect(route(path)).toBeNull();
    }
    for (const h of [
      "Authorization",
      "Cookie",
      "Range",
      "X-API-Key",
      "X-CSRFToken",
      "Proxy-Authorization",
    ]) {
      expect(
        route(packPath, { headers: new Headers({ [h]: "redacted" }) }),
      ).toBeNull();
    }
    for (const p of [
      "/assets/unrelated.js",
      packPath + "?token=private",
      "/map-data/alberta/resources/medical.geojson",
    ])
      expect(route(p)).toBeNull();
    for (const path of [packPath, "/assets/map-sharing.js"]) {
      expect(route(path, { credentials: "include" })).toBeNull();
      expect(route(path, { cache: "no-store" })).toBeNull();
    }
    expect(route(packPath, { method: "POST" })).toBeNull();
    expect(route(packPath, { cache: "no-store" })).toBeNull();
    expect(
      route(packPath, { headers: new Headers({ "X-IAP-Map-Download": "1" }) }),
    ).toBeNull();
    expect(isMapClient(origin + "/other", origin)).toBe(false);
  });
});

describe("build-scoped shell validation", () => {
  it("includes lazy imports and CSS, and excludes the other application entry", () => {
    const chunk = (code, imports = [], dynamicImports = [], styles = []) => ({
      type: "chunk",
      code,
      imports,
      dynamicImports,
      referencedFiles: [],
      viteMetadata: { importedAssets: new Set(), importedCss: new Set(styles) },
    });
    const asset = (source) => ({ type: "asset", source });
    const output = {
      "map/index.html": asset('<script src="/assets/map.js"></script>'),
      "map/licences.html": asset("source credits"),
      "assets/map.js": chunk("map", ["assets/react.js"], ["assets/history.js"]),
      "assets/react.js": chunk("react"),
      "assets/history.js": chunk("history", [], [], ["assets/history.css"]),
      "assets/history.css": asset("a{color:black}"),
      "assets/private-app.js": chunk("another app"),
    };
    const items = mapShellFiles(output);
    expect(items).toEqual([
      "assets/history.css",
      "assets/history.js",
      "assets/map.js",
      "assets/react.js",
      "map/index.html",
      "map/licences.html",
    ]);
    delete output["assets/history.js"];
    expect(() => mapShellFiles(output)).toThrow(
      "Missing offline map build dependency",
    );
  });
  it("hashes all final on-disk files after every generateBundle transform", async () => {
    const root = await mkdtemp(
      path.join(await realpath(tmpdir()), "map-shell-build-"),
    );
    try {
      const fixture = {
        "map/index.html": '<script type="module" src="/map/app.js"></script>',
        "map/app.js": 'window.loadHistory = () => import("./history.js")',
        "map/history.js": 'export default "history"',
        "map/licences.html": "<p>Public credits</p>",
        "src/map/offline/service-worker.js": "self.shell = __MAP_SHELL__;",
        "public/map-data/alberta/manifest.json": JSON.stringify({
          packs: { full: { assets: [] } },
        }),
        "public/map-data/alberta/reference/manifest.json": JSON.stringify({
          sources: { odhf: { providers: [] } },
        }),
      };
      for (const [file, source] of Object.entries(fixture)) {
        const location = path.join(root, file);
        await mkdir(path.dirname(location), { recursive: true });
        await writeFile(location, source);
      }
      // Reproduce a late Vite transform (module preload injection) that changes
      // the written map entry after a normal generateBundle hook would run.
      const lateTransform = {
        name: "late-module-preload",
        enforce: "post",
        generateBundle: {
          order: "post",
          handler(_, bundle) {
            for (const item of Object.values(bundle))
              if (item.type === "chunk" && item.isEntry)
                item.code += "\n/* late preload metadata */";
          },
        },
      };
      await build({
        root,
        configFile: false,
        logLevel: "silent",
        plugins: [mapShellBuild(), lateTransform],
        build: {
          rollupOptions: {
            input: [
              path.join(root, "map/index.html"),
              path.join(root, "map/licences.html"),
            ],
          },
        },
      });
      const dist = path.join(root, "dist"),
        shell = JSON.parse(
          await readFile(path.join(dist, "map/shell-manifest.json"), "utf8"),
        );
      expect(shell.assets.some((f) => f.url.includes("history-"))).toBe(true);
      for (const asset of shell.assets) {
        const file = await readFile(path.join(dist, asset.url.slice(1)));
        expect(asset).toEqual(entry(asset.url, file));
      }
      expect(await readFile(path.join(dist, "map/sw.js"), "utf8")).toContain(
        shell.version,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it("uses anonymous hash-verified bytes and stores only a public response type", async () => {
    const mock = vi.fn(
      async () =>
        new Response("map", {
          headers: { "Content-Type": "text/javascript", "X-Private": "canary" },
        }),
    );
    vi.stubGlobal("fetch", mock);
    const r = await fetchVerifiedShellAsset(entry("/assets/map.js", "map"));
    expect(mock.mock.calls[0][1]).toMatchObject({
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    expect(await r.text()).toBe("map");
    expect(r.headers.get("content-type")).toBe("text/javascript");
    expect(r.headers.has("X-Private")).toBe(false);
    mock.mockResolvedValueOnce(new Response("bad"));
    await expect(
      fetchVerifiedShellAsset(entry("/assets/map.js", "map")),
    ).rejects.toThrow("checksum");
    mock.mockResolvedValueOnce(
      new Response("map", {
        headers: { "Cache-Control": "private, max-age=60" },
      }),
    );
    await expect(
      fetchVerifiedShellAsset(entry("/assets/map.js", "map")),
    ).rejects.toThrow("cannot be stored");
  });
  it("checks cached bytes, repairs only missing/corrupt members, and fails if repairs cannot be verified", async () => {
    const bodies = new Map([
      ["/a", "working"],
      ["/b", "damaged"],
    ]);
    const cache = {
      match: async (k) => (bodies.has(k) ? new Response(bodies.get(k)) : null),
      put: async (k, v) => bodies.set(k, await v.text()),
    };
    const files = [
      entry("/a", "working"),
      entry("/b", "good"),
      entry("/c", "new"),
    ];
    const mock = vi.fn(
      async (url) => new Response(url === "/b" ? "good" : "new"),
    );
    vi.stubGlobal("fetch", mock);
    await verifyShell(cache, files);
    expect([...bodies.values()]).toEqual(["working", "good", "new"]);
    expect(mock.mock.calls.flat()).not.toContain("/a");
    bodies.delete("/b");
    mock.mockResolvedValueOnce(new Response("bad"));
    await expect(verifyShell(cache, files)).rejects.toThrow("checksum");
    expect(bodies.get("/a")).toBe("working");
    expect(bodies.has("/b")).toBe(false);
  });
});
