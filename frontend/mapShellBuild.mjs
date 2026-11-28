import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "vite";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

function assetBytes(output) {
  return Buffer.from(output.type === "chunk" ? output.code : output.source);
}

// Rollup's graph includes imports that are reached only after switching to a
// historical view. The other HTML application entry is deliberately excluded.
export function mapShellFiles(bundle) {
  const included = new Set();
  function include(file) {
    if (included.has(file)) return;
    const item = bundle[file];
    if (!item) throw Error("Missing offline map build dependency: " + file);
    included.add(file);
    if (item.type === "chunk") {
      for (const ref of [
        ...item.imports,
        ...item.dynamicImports,
        ...item.referencedFiles,
        ...(item.viteMetadata?.importedCss || []),
        ...(item.viteMetadata?.importedAssets || []),
      ])
        include(ref);
    }
  }
  const html = bundle["map/index.html"];
  if (!html) throw Error("Map HTML entry missing from production build");
  include("map/index.html");
  include("map/licences.html");
  // Vite generates HTML preload/CSS links in addition to Rollup imports.
  for (const match of assetBytes(html)
    .toString()
    .matchAll(/\b(?:src|href)=["']\/(assets\/[^"'?#]+)["']/g))
    include(match[1]);
  if (![...included].some((file) => bundle[file].type === "chunk"))
    throw Error("Map shell contains no JavaScript entry");
  return [...included].sort();
}

export function mapShellBuild() {
  let root;
  return {
    name: "iapgo-offline-map-shell",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      root = config.root;
    },
    async transformIndexHtml(html, context) {
      if (!context.filename.endsWith("/map/licences.html")) return;
      const metadata = JSON.parse(
        await readFile(
          path.join(root, "public/map-data/alberta/reference/manifest.json"),
          "utf8",
        ),
      );
      const escape = (text) =>
        String(text).replace(
          /[&<>"']/g,
          (c) =>
            ({
              "&": "&amp;",
              "<": "&lt;",
              ">": "&gt;",
              '"': "&quot;",
              "'": "&#39;",
            })[c],
        );
      const providers = metadata.sources.odhf.providers.map((record) => {
        const name = escape(record.Provider),
          dataset = escape(record.Dataset);
        const credit = escape(record.Attribution || record.Provider);
        const licence = escape(record["Licence Name"] || "Provider licence");
        const url = record["Licence URL"];
        const link =
          typeof url === "string" && url.startsWith("https://")
            ? '<a href="' + escape(url) + '">' + licence + "</a>"
            : licence;
        return (
          "<li><b>" +
          name +
          "</b> · " +
          dataset +
          ". " +
          credit +
          " " +
          link +
          ".</li>"
        );
      });
      return html.replace(
        "<!-- offline-health-attribution -->",
        "<details><summary>Healthcare directory source credits and licences</summary><ul>" +
          providers.join("") +
          "</ul></details>",
      );
    },
    async writeBundle(options, bundle) {
      const dir = path.resolve(root, options.dir);
      // Vite injects module-preload dependency lists late in generateBundle.
      // File content is authoritative only after Rollup has written the build.
      const assets = await Promise.all(
        mapShellFiles(bundle).map(async (file) => {
          const bytes = await readFile(path.join(dir, file));
          return { url: "/" + file, bytes: bytes.length, sha256: sha(bytes) };
        }),
      );
      const version = sha(JSON.stringify(assets)).slice(0, 24);
      const shell = {
        schemaVersion: 1,
        version,
        bytes: assets.reduce((n, a) => n + a.bytes, 0),
        assets,
      };
      const registry = JSON.parse(
        await readFile(
          path.join(root, "public/map-data/alberta/manifest.json"),
          "utf8",
        ),
      );
      const allowed = [
        "/map-data/alberta/manifest.json",
        ...registry.packs.full.assets.map((f) => "/map-data/" + f),
      ];
      // Bundle the worker independently to eliminate importScripts fetches and
      // cross-entry dependencies during offline startup or a worker update.
      const result = await build({
        configFile: false,
        root,
        publicDir: false,
        logLevel: "silent",
        define: {
          __MAP_SHELL__: JSON.stringify(shell),
          __MAP_PUBLIC_PATHS__: JSON.stringify(allowed),
        },
        build: {
          write: false,
          minify: "esbuild",
          target: "es2020",
          lib: {
            entry: path.join(root, "src/map/offline/service-worker.js"),
            name: "MapOfflineWorker",
            formats: ["iife"],
          },
          rollupOptions: { output: { inlineDynamicImports: true } },
        },
      });
      const outputs = (Array.isArray(result) ? result : [result]).flatMap(
        (r) => r.output,
      );
      if (outputs.length !== 1 || outputs[0].type !== "chunk")
        throw Error("Map worker must be self-contained");
      await Promise.all([
        writeFile(path.join(dir, "map/sw.js"), outputs[0].code),
        writeFile(
          path.join(dir, "map/shell-manifest.json"),
          JSON.stringify(shell) + "\n",
        ),
      ]);
    },
  };
}
