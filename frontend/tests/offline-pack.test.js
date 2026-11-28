// @vitest-environment node
import {afterEach, beforeEach, expect, it, vi} from "vitest";
import {createHash, webcrypto} from "node:crypto";
import {gzipSync, gunzipSync} from "node:zlib";
import {fileURLToPath} from "node:url";
import {buildOfflinePack} from "../offlinePackBuild.mjs";
import {getAvailablePack, installPack, deletePack, getPackStatus, subscribePackChanges} from "../src/map/offline/pack.js";
import {ACTIVE_URL, DATA_PREFIX, PACK_STATE, readActivePackAsset} from "../src/map/offline/pack-reader.js";
import {CATALOG_PATH} from "../src/map/offline/pack-policy.js";

vi.mock("../src/map/offline/worker.js", () => ({ensureMapWorkerReady: vi.fn(async () => {})}));

const origin = "http://localhost";
const assetUrl = "/map-data/alberta/research/context.json";
const inventoryUrl = "/map-data/alberta/manifest.json";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const json = value => Buffer.from(JSON.stringify(value));
const absolute = key => new URL(typeof key === "string" || key instanceof URL ? key : key.url, origin).href;

class MemoryCache {
  files = new Map();
  async put(key, response) { this.files.set(absolute(key), response.clone()); }
  async match(key) { return this.files.get(absolute(key))?.clone(); }
  async keys() { return [...this.files.keys()].map(url => new Request(url)); }
  async delete(key) { return this.files.delete(absolute(key)); }
}

class MemoryStorage {
  stores = new Map();
  async open(name) {
    if (!this.stores.has(name)) this.stores.set(name, new MemoryCache());
    return this.stores.get(name);
  }
  async keys() { return [...this.stores.keys()]; }
  async has(name) { return this.stores.has(name); }
  async match(key, {cacheName}) { return this.stores.get(cacheName)?.match(key); }
  async delete(name) { return this.stores.delete(name); }
}

function bundle(version, {memberUrl = assetUrl, badMember = false, badRegistry = false} = {}) {
  const bytes = json({history: version});
  const item = {url: memberUrl, bytes: bytes.length, sha256: badMember ? "3".repeat(64) : sha(bytes)};
  const inventory = json({version, assets: [{...item, bytes: badRegistry ? 0 : item.bytes}],
    packs: {full: {assets: [memberUrl.replace("/map-data/", "")]}}});
  const manifest = json({schemaVersion: 1, version, assets: [item, {url: inventoryUrl, bytes: inventory.length, sha256: sha(inventory)}]});
  const archive = gzipSync(Buffer.concat([bytes, inventory]));
  const manifestUrl = "/map/offline-data/" + sha(manifest) + ".json";
  const archiveUrl = "/map/offline-data/" + sha(archive) + ".pack.bin";
  const descriptor = {schemaVersion: 1, version, manifestUrl, manifestSha256: sha(manifest), archiveUrl, archiveSha256: sha(archive),
    bytes: bytes.length + inventory.length, assetCount: 2, archiveBytes: archive.length};
  return {descriptor, files: new Map([[CATALOG_PATH, json(descriptor)], [manifestUrl, manifest], [archiveUrl, archive]])};
}

let current;
let disk;
let busy;
let requests;
beforeEach(() => {
  current = bundle("version-1");
  disk = new MemoryStorage();
  requests = [];
  busy = false;
  vi.stubGlobal("location", new URL(origin));
  vi.stubGlobal("caches", disk);
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("navigator", {storage: {estimate: async () => ({quota: 500000, usage: 0})},
    locks: {request: async (_, options, run) => {
      expect(options).toEqual({mode: "exclusive", ifAvailable: true});
      if (busy) return run(null);
      busy = true;
      try { return await run({}); } finally { busy = false; }
    }}});
  vi.stubGlobal("fetch", vi.fn(async (path, options) => {
    expect(options).toMatchObject({credentials: "omit", cache: "no-store", redirect: "error"});
    requests.push(path);
    const body = current.files.get(path);
    return new Response(body || "unavailable", {status: body ? 200 : 404});
  }));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const getRecord = async () => (await disk.match(ACTIVE_URL, {cacheName: PACK_STATE})).json();
const getPublicAsset = () => readActivePackAsset(new Request(origin + assetUrl));

it("offers the measured download, validates members, publishes once and deletes only pack storage", async () => {
  await disk.open("unrelated-cache");
  expect(await getPackStatus()).toMatchObject({state: "absent"});
  expect(await getAvailablePack()).toEqual(current.descriptor);
  const onChange = vi.fn();
  const unsubscribe = subscribePackChanges(onChange);
  const progress = [];
  const active = await installPack({onProgress: info => progress.push(info)});
  expect(active).toMatchObject({version: "version-1", bytes: current.descriptor.bytes, archiveBytes: current.descriptor.archiveBytes, assetCount: 2});
  expect(progress.at(-1)).toEqual({phase: "activating", receivedBytes: active.archiveBytes, totalBytes: active.archiveBytes, completedAssets: 2, totalAssets: 2});
  expect(await getPackStatus()).toEqual({state: "installed", active, missing: 0});
  expect(await (await getPublicAsset()).json()).toEqual({history: "version-1"});
  expect(onChange).toHaveBeenCalledTimes(1);
  await deletePack();
  expect(await getPublicAsset()).toBeUndefined();
  expect(await disk.keys()).toEqual(["unrelated-cache"]);
  expect(onChange).toHaveBeenCalledTimes(2);
  unsubscribe();
});

it.each(["archive", "manifest", "member", "registry", "truncated", "quota", "actualWrite"])("preserves the existing pack after %s failure and permits retry", async reason => {
  await installPack();
  const before = await getRecord();
  current = bundle("version-2", {badMember: reason === "member", badRegistry: reason === "registry"});
  const {archiveUrl, manifestUrl} = current.descriptor;
  if (reason === "archive" || reason === "manifest") {
    const data = current.files.get(reason === "archive" ? archiveUrl : manifestUrl);
    data[0] ^= 4;
  } else if (reason === "truncated") {
    current.files.set(archiveUrl, current.files.get(archiveUrl).subarray(0, 21));
  } else if (reason === "quota") {
    navigator.storage.estimate = async () => ({quota: 10, usage: 1});
  } else if (reason === "actualWrite") {
    vi.spyOn(MemoryCache.prototype, "put").mockRejectedValueOnce(new DOMException("Full", "QuotaExceededError"));
  }
  await expect(installPack()).rejects.toThrow(/checksum|inventory|truncated|storage|full/i);
  expect(await getRecord()).toEqual(before);
  expect(await (await getPublicAsset()).json()).toEqual({history: "version-1"});
  expect((await disk.keys()).filter(name => name.startsWith(DATA_PREFIX))).toEqual([before.cacheName]);
  current = bundle("version-2");
  navigator.storage.estimate = async () => ({});
  expect(await installPack()).toMatchObject({version: "version-2"});
  expect(await disk.has(before.cacheName)).toBe(false);
});

it("blocks overlapping writers, cancels staging and reclaims an abandoned stage on retry", async () => {
  await installPack();
  const prior = await getRecord();
  const controller = new AbortController();
  const result = installPack({signal: controller.signal, onProgress: event => {
    if (event.completedAssets === 1) controller.abort();
  }});
  await expect(deletePack()).rejects.toThrow("Another tab");
  await expect(result).rejects.toMatchObject({name: "AbortError"});
  expect(await getRecord()).toEqual(prior);
  await disk.open(DATA_PREFIX + "abandoned");
  await installPack();
  expect(await disk.has(DATA_PREFIX + "abandoned")).toBe(false);
});

it("detects missing cached members and repairs by activating a fresh complete copy", async () => {
  await installPack();
  const first = await getRecord();
  await (await disk.open(first.cacheName)).delete(assetUrl);
  expect(await getPackStatus()).toMatchObject({state: "incomplete", missing: 1});
  expect(await getPublicAsset()).toBeUndefined();
  await installPack();
  expect(await getPackStatus()).toMatchObject({state: "installed", missing: 0});
  expect((await getRecord()).cacheName).not.toBe(first.cacheName);
  expect(await disk.has(first.cacheName)).toBe(false);
});

it("prevents a missing staged member or corrupt stored body from being activated", async () => {
  const original = MemoryCache.prototype.keys;
  const keys = vi.spyOn(MemoryCache.prototype, "keys").mockImplementation(async function () {
    return (await original.call(this)).slice(1);
  });
  await expect(installPack()).rejects.toThrow("staged map member is missing");
  expect(await disk.keys()).toEqual([]);
  keys.mockRestore();
  vi.spyOn(MemoryCache.prototype, "put").mockImplementationOnce(async function(key) { this.files.set(absolute(key), new Response("bad storage")); });
  await expect(installPack()).rejects.toThrow("Stored map checksum mismatch");
  expect(await disk.keys()).toEqual([]);
});

it("rejects unapproved manifest paths before download and ignores private or credential-bearing requests", async () => {
  for (const memberUrl of ["/api/private/household", "/map-data/alberta/resources/food.geojson", "/map-data/alberta/research/context.json?token=example"]) {
    current = bundle("version-2", {memberUrl});
    await expect(installPack()).rejects.toThrow("unapproved member");
    expect(requests).not.toContain(current.descriptor.archiveUrl);
    expect(await disk.keys()).toEqual([]);
  }
  const lookup = vi.spyOn(disk, "match");
  for (const request of [new Request(origin + "/api/private/household"), new Request(origin + assetUrl, {headers: {authorization: "test"}}),
    new Request(origin + assetUrl, {credentials: "include"}), new Request("https://example.invalid" + assetUrl)]) {
    expect(await readActivePackAsset(request)).toBeUndefined();
  }
  expect(lookup).not.toHaveBeenCalled();
});

it("builds a deterministic full Alberta download and verifies every real file against the published inventory", () => {
  const publicDir = fileURLToPath(new URL("../public/", import.meta.url));
  const files = buildOfflinePack(publicDir);
  const descriptor = JSON.parse(files.get(CATALOG_PATH));
  const manifest = JSON.parse(files.get(descriptor.manifestUrl));
  const archive = files.get(descriptor.archiveUrl);
  const data = gunzipSync(archive);
  expect(buildOfflinePack(publicDir).get(CATALOG_PATH)).toEqual(files.get(CATALOG_PATH));
  expect(manifest.assets.length).toBe(131);
  expect(data.length).toBe(descriptor.bytes);
  expect(archive.length).toBe(descriptor.archiveBytes);
  expect(sha(archive)).toBe(descriptor.archiveSha256);
  let offset = 0;
  for (const member of manifest.assets) {
    expect(sha(data.subarray(offset, offset + member.bytes))).toBe(member.sha256);
    expect(member.url).not.toMatch(/resources|fort-mcmurray|\/api\//);
    offset += member.bytes;
  }
  expect(offset).toBe(data.length);
}, 20000);
