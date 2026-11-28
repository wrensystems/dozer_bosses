import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { CATALOG_PATH, isPublicPackPath, MAX_ASSETS, MAX_BYTES } from "./src/map/offline/pack-policy.js";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const json = value => Buffer.from(JSON.stringify(value) + "\n");
const prefix = "/map/offline-data/";

// Format 1 is one gzip stream of concatenated, unmodified files, in manifest
// order. Member lengths delimit files. No archive filenames are interpreted as
// filesystem paths by the browser, and both data and metadata are hash-addressed.
export function buildOfflinePack(publicDir) {
  const base = resolve(publicDir, "map-data");
  const inventory = readFileSync(resolve(base, "alberta/manifest.json"));
  const index = JSON.parse(inventory);
  const byPath = new Map(index.assets.map(item => [item.path, item]));
  const assets = [];
  const buffers = [];
  const seen = new Set();
  function add(path, bytes, expectedSha256, expectedBytes) {
    const url = "/map-data/" + path;
    if (!isPublicPackPath(url) || seen.has(path)) throw new Error("Unapproved or duplicate pack member: " + path);
    seen.add(path);
    const hash = sha256(bytes);
    if (expectedSha256 !== hash || expectedBytes !== bytes.length) throw new Error("Stale inventory: " + path);
    assets.push({url, bytes: bytes.length, sha256: hash});
    buffers.push(bytes);
  }
  for (const path of index.packs.full.assets) {
    const item = byPath.get(path);
    if (!item || !isPublicPackPath(item.url) || item.url !== "/map-data/" + path) throw new Error("Invalid pack registry entry: " + path);
    add(path, readFileSync(resolve(base, path)), item.sha256, item.bytes);
  }
  add("alberta/manifest.json", inventory, sha256(inventory), inventory.length);
  const bytes = buffers.reduce((sum, member) => sum + member.length, 0);
  if (!assets.length || assets.length > MAX_ASSETS || bytes > MAX_BYTES) throw new Error("Pack exceeds browser installation bounds");
  const manifest = json({schemaVersion: 1, version: index.version, assets});
  const manifestSha256 = sha256(manifest);
  const archive = gzipSync(Buffer.concat(buffers), {level: 9});
  const archiveSha256 = sha256(archive);
  const manifestUrl = prefix + manifestSha256 + ".json";
  const archiveUrl = prefix + archiveSha256 + ".pack.bin";
  const catalog = {schemaVersion: 1, version: index.version, manifestUrl, manifestSha256, archiveUrl, archiveSha256,
    archiveBytes: archive.length, bytes, assetCount: assets.length};
  return new Map([[CATALOG_PATH, json(catalog)], [manifestUrl, manifest], [archiveUrl, archive]]);
}

export function offlinePackBuild() {
  let publicDir;
  let files;
  return {
    name: "alberta-offline-pack",
    configResolved(config) { publicDir = config.publicDir; },
    configureServer(server) {
      server.watcher.on("all", (_, path) => { if (path.startsWith(resolve(publicDir, "map-data"))) files = undefined; });
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split("?")[0];
        if (!path?.startsWith(prefix)) return next();
        if (!["GET", "HEAD"].includes(request.method)) { response.statusCode = 405; response.end(); return; }
        try {
          files ??= buildOfflinePack(publicDir);
          const content = files.get(path);
          if (!content) { response.statusCode = 404; response.end(); return; }
          response.setHeader("Content-Type", path.endsWith(".pack.bin") ? "application/octet-stream" : "application/json");
          response.setHeader("Content-Length", content.length);
          response.setHeader("Cache-Control", "no-store");
          response.end(request.method === "HEAD" ? undefined : content);
        } catch (error) { next(error); }
      });
    },
    generateBundle() {
      for (const [path, source] of buildOfflinePack(publicDir)) {
        this.emitFile({type: "asset", fileName: path.slice(1), source});
      }
    },
  };
}
