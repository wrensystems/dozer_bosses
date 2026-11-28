// Run against the production Compose preview with playwright-core and Chrome.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { mkdir, mkdtemp, rm } = require("node:fs/promises");

const { join } = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");

const url = new URL(process.argv[2] || "http://localhost:3001/map/");
const origin = url.origin;
assert.ok(
  ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
  "Use the isolated local preview.",
);
const hash = (data) => createHash("sha256").update(data).digest("hex");
const feedKeys = ["alerts", "orders", "perimeters", "wildfires"];
const scope = new URL("/map/", origin).href;

const catalogRoute = "**/map/offline-data/catalog.json";
const feedsRoute = "**/api/map/feeds/*/";
const activeResponse = async () => {
  const r = await caches.match("/map/offline/active-pack", {
    cacheName: "iapgo-map-pack-state-v1",
  });
  return r ? r.json() : null;
};
const ok = (name) => console.log("PASS " + name);

async function snapshots(page, store = "feeds") {
  return page.evaluate(async (store) => {
    const name = "iap-map-public-feeds-v1";
    if (!(await indexedDB.databases()).some((d) => d.name === name)) return [];
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(name);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const all = db.transaction(store).objectStore(store).getAll();
        all.onsuccess = () => resolve(all.result);
        all.onerror = () => reject(all.error);
        all.transaction.oncomplete = () => db.close();
      };
    });
  }, store);
}

async function until(test, name, timeout = 45000) {
  const stop = Date.now() + timeout;
  while (Date.now() < stop) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw Error("Timed out waiting for " + name);
}

async function run() {
  const load = async (path) => {
    const r = await fetch(new URL(path, origin), {
      signal: AbortSignal.timeout(15000),
    });
    assert.equal(r.status, 200);
    return Buffer.from(await r.arrayBuffer());
  };
  const catalog = JSON.parse(await load("/map/offline-data/catalog.json"));
  const archiveRoute = "**" + catalog.archiveUrl;
  const rawManifest = await load(catalog.manifestUrl);
  assert.equal(hash(rawManifest), catalog.manifestSha256);
  const manifest = JSON.parse(rawManifest);
  const archive = await load(catalog.archiveUrl);
  assert.equal(archive.length, catalog.archiveBytes);
  assert.equal(hash(archive), catalog.archiveSha256);
  const broken = Buffer.from(archive);
  broken[broken.length - 7] ^= 1;
  const shell = JSON.parse(await load("/map/shell-manifest.json"));
  for (const asset of shell.assets) {
    assert.equal(hash(await load(asset.url)), asset.sha256, asset.url);
  }
  ok("production shell checksums match the bytes served by nginx");
  const scratch = join(__dirname, "../../.venv");
  await mkdir(scratch, { recursive: true });
  const profile = await mkdtemp(join(scratch, "iap-map-qa-"));
  let context;
  let page;
  const errors = [];
  async function launch(offline) {
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.CHROME_BIN ? undefined : "chrome",
      executablePath: process.env.CHROME_BIN,
      headless: true,
      offline,
      viewport: { width: 1152, height: 880 },
    });
    page = context.pages()[0] || (await context.newPage());
    page.on("pageerror", (e) => errors.push(String(e)));
    page.setDefaultTimeout(25000);
  }
  const button = (name) => page.getByRole("button", { name, exact: true });
  const status = () => page.getByTestId("map-offline-status");
  const installed = () =>
    status().filter({ hasText: "Map downloaded" }).waitFor();
  const alert = () => page.locator(".offline-error");
  const close = () => button("Close offline map settings").click();
  const open = () => page.locator(".offline-open").click();
  try {
    await launch(false);
    await page.goto(url.href);
    await page.locator(".ec-place-name").first().waitFor();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    assert.deepEqual(
      await page.evaluate(async () =>
        (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope),
      ),
      [scope],
    );
    assert.equal(await page.evaluate(activeResponse), null);
    assert.equal(
      await page.locator("[data-assistance][aria-pressed=false]").count(),
      11,
    );
    ok("fresh map, scoped worker, eleven assistance filters disabled");
    await open();
    await button("Download map to device").waitFor();
    let intercepted;
    await context.route(archiveRoute, (route) => {
      intercepted = route;
    });
    await button("Download map to device").click();
    await until(() => !!intercepted, "archive request");
    await button("Cancel download").click();
    await intercepted.abort().catch(() => {});
    await alert()
      .filter({ hasText: /cancelled/i })
      .waitFor();
    assert.equal(await page.evaluate(activeResponse), null);
    await context.unroute(archiveRoute);
    ok("interrupted download cancels without publication");

    const corrupt = (route) =>
      route.fulfill({ body: broken, contentType: "application/octet-stream" });
    await context.route(archiveRoute, corrupt);
    await button("Retry download").click();
    await alert()
      .filter({ hasText: /checksum/i })
      .waitFor();
    assert.equal(await page.evaluate(activeResponse), null);
    await context.unroute(archiveRoute);
    ok("archive checksum rejection without publication");

    const cdp = await context.newCDPSession(page);
    await cdp.send("Storage.overrideQuotaForOrigin", {
      origin,
      quotaSize: 1000000,
    });
    await button("Retry download").click();
    await alert()
      .filter({ hasText: /storage is full|insufficient/i })
      .waitFor();
    assert.equal(await page.evaluate(activeResponse), null);
    await cdp.send("Storage.overrideQuotaForOrigin", { origin });
    ok("insufficient quota reports recovery action");
    await button("Retry download").click();
    await installed();
    const first = await page.evaluate(activeResponse);
    assert.equal(first.version, catalog.version);
    const verified = await page.evaluate(
      async ({ members, cacheName }) => {
        const cache = await caches.open(cacheName);
        const keys = await cache.keys();
        let bytes = 0;
        for (const member of members) {
          const body = await (await cache.match(member.url)).arrayBuffer();
          const digest = Array.from(
            new Uint8Array(await crypto.subtle.digest("SHA-256", body)),
            (v) => v.toString(16).padStart(2, "0"),
          ).join("");
          if (digest !== member.sha256 || body.byteLength !== member.bytes)
            throw Error(member.url);
          bytes += body.byteLength;
        }
        const shells = (await caches.keys()).filter((k) =>
          k.startsWith("iapgo-map-shell-"),
        );
        if (shells.length !== 1) throw Error("unexpected shell count");
        const shell = await caches.open(shells[0]);
        const shellKeys = await shell.keys();
        let shellBytes = 0;
        for (const key of shellKeys)
          shellBytes += (await (await shell.match(key)).arrayBuffer())
            .byteLength;
        return {
          files: keys.length,
          bytes,
          shellFiles: shellKeys.length,
          shellBytes,
          usage: (await navigator.storage.estimate()).usage,
        };
      },
      { members: manifest.assets, cacheName: first.cacheName },
    );
    assert.equal(verified.files, catalog.assetCount);
    assert.equal(verified.bytes, catalog.bytes);
    console.log(
      JSON.stringify({
        version: first.version,
        archiveBytes: archive.length,
        ...verified,
      }),
    );
    ok(
      "installed bytes independently verified against every published checksum",
    );

    await close();
    const newVersion = catalog.version + "-qa";
    const modified = Buffer.from(
      JSON.stringify({ ...manifest, version: newVersion }),
    );
    const digest = hash(modified);
    const newPath = "/map/offline-data/" + digest + ".json";
    await context.route(catalogRoute, (r) =>
      r.fulfill({
        json: {
          ...catalog,
          version: newVersion,
          manifestUrl: newPath,
          manifestSha256: digest,
        },
      }),
    );
    await context.route("**" + newPath, (r) =>
      r.fulfill({ body: modified, contentType: "application/json" }),
    );
    await context.route(archiveRoute, corrupt);
    await open();
    await button("Update Alberta Map").click();
    await alert()
      .filter({ hasText: /checksum/i })
      .waitFor();
    assert.deepEqual(await page.evaluate(activeResponse), first);
    await context.unroute(catalogRoute);
    await context.unroute("**" + newPath);
    await context.unroute(archiveRoute);
    await close();
    ok("failed version update retains the exact previous active pack");
    await page.evaluate(async (active) => {
      const c = await caches.open(active.cacheName);
      if (!(await c.delete(active.paths.find((p) => p.includes("roads-")))))
        throw Error("missing test asset");
    }, first);
    await open();
    await status().filter({ hasText: "Map needs repair" }).waitFor();
    await page
      .getByRole("button", { name: /^(Repair Alberta Map|Retry download)$/ })
      .click();
    await installed();
    const repaired = await page.evaluate(activeResponse);
    assert.notEqual(first.cacheName, repaired.cacheName);
    assert.equal(
      await page.evaluate(
        async (a) => (await (await caches.open(a.cacheName)).keys()).length,
        repaired,
      ),
      catalog.assetCount,
    );
    await close();
    ok(
      "missing cached asset detected and repaired with a complete replacement",
    );
    await until(
      async () => (await snapshots(page)).length === 4,
      "four successful public feed records",
    );
    const before = await snapshots(page);
    assert.deepEqual(before.map((row) => row.key).sort(), feedKeys);
    console.log(
      "Synchronized reports",
      Object.fromEntries(before.map((row) => [row.key, row.snapshot.count])),
    );
    await context.close();
    await launch(true);
    const workerResponses = new Set();
    page.on("response", (r) => {
      if (r.fromServiceWorker() && r.ok())
        workerResponses.add(new URL(r.url()).pathname);
    });
    const blockNetwork = (route) => route.abort("internetdisconnected");
    await context.route("**/*", blockNetwork);
    const offlinePage = await page.goto(url.href);
    assert.equal(offlinePage.fromServiceWorker(), true);
    await status()
      .filter({ hasText: /Offline · Map downloaded/ })
      .waitFor();
    await page.locator(".ec-place-name").first().waitFor();
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll("img.leaflet-image-layer")).some(
        (i) => i.naturalWidth > 0,
      ),
    );
    await page.locator(".em-origin-toggle").click();
    await page.getByTestId("em-community").fill("High Level");
    await page
      .locator(".em-place-list button")
      .filter({ hasText: /^High Level/ })
      .first()
      .click();
    await page
      .locator(".em-map-heading h2")
      .filter({ hasText: "High Level" })
      .waitFor();
    await until(
      () =>
        [...workerResponses].some((p) => p.includes("emergency-base/roads-")),
      "offline regional roads",
    );
    await page.locator(".leaflet-control-zoom-in").first().click();
    const rect = await page.locator(".leaflet-container").first().boundingBox();
    await page.mouse.move(
      rect.x + rect.width * 0.4,
      rect.y + rect.height * 0.5,
    );
    await page.mouse.down();
    await page.mouse.move(
      rect.x + rect.width * 0.65,
      rect.y + rect.height * 0.6,
      { steps: 7 },
    );
    await page.mouse.up();
    ok(
      "cold Chrome restart offline; terrain, search, regional roads, pan and zoom",
    );
    await page.goto(new URL("?view=history", scope).href);
    for (const event of [
      "ab_2023_spring",
      "ab_2024_fortmcmurray",
      "ab_2025_north",
      "ab_2024_jasper",
    ]) {
      await page.getByTestId("historical-event").selectOption(event);
      for (const selector of [
        ".history-role-evacuated",
        ".history-role-host",
        '[data-testid="event-assistance"]',
      ]) {
        await page.locator(selector).first().waitFor({ state: "attached" });
      }
    }
    await page
      .locator("[data-testid=event-communities] details:first-of-type summary")
      .click();
    assert.match(
      await page.getByTestId("event-communities").innerText(),
      /0.{1,4}25/,
    );
    await until(
      () => [...workerResponses].some((p) => /research\/perimeters-/.test(p)),
      "offline historical NBAC polygons",
    );
    assert.ok(
      (await page.getByTestId("event-assistance").innerText()).length > 30,
    );
    assert.equal(
      (
        await page.goto(new URL("/map/licences.html", origin).href)
      ).fromServiceWorker(),
      true,
    );
    assert.match(await page.locator("body").innerText(), /OpenStreetMap/);
    ok(
      "four historical events, NBAC, both community roles, distance bands, aggregate assistance and licences offline",
    );

    await page.goto(url.href);
    await page.locator(".em-report-foot summary").click();
    await page
      .locator(".em-feed-menu")
      .filter({ hasText: /last successful/i })
      .waitFor();
    assert.match(
      await page.locator(".em-reports").innerText(),
      /cached|stale|expired/i,
    );
    assert.deepEqual(await snapshots(page), before);
    await context.unroute("**/*", blockNetwork);
    const failed = new Set();
    await context.route(feedsRoute, (r) => {
      failed.add(new URL(r.request().url()).pathname.split("/").at(-2));
      return r.fulfill({ status: 503, body: "unavailable" });
    });
    await context.setOffline(false);
    await until(
      () => failed.size === 4,
      "automatic reconnect after offline restart",
    );
    await page
      .getByTestId("official-sync-status")
      .filter({ hasText: "4 source checks failed" })
      .waitFor();
    assert.deepEqual(await snapshots(page), before);
    await context.unroute(feedsRoute);
    await context.setOffline(true);
    await context.setOffline(false);
    const successful = (r) => r.lastSuccessfulAt;
    await until(async () => {
      const rows = await snapshots(page);
      return (
        rows.length === 4 &&
        rows.every(
          (r, i) => successful(r) && successful(r) > successful(before[i]),
        )
      );
    }, "four newer successful synchronization timestamps");
    ok(
      "offline freshness, failed reconnect retains snapshots and timestamps, successful reconnect replaces all four",
    );

    await page.evaluate(async () => {
      await fetch("/api/private-map-qa/", {
        headers: { Authorization: "Bearer qa-privacy-sentinel" },
        cache: "no-store",
      });
      await fetch("/api/notices/active/", { cache: "no-store" });
    });
    // A browser-only replay exercises a nonempty report when real publishers return zero.
    const fireRoute = "**/api/map/feeds/wildfires/";
    const published = before.find((r) => r.key === "wildfires").snapshot;
    await context.route(fireRoute, (route) => {
      const now = new Date().toISOString();
      return route.fulfill({
        json: {
          ...published,
          state: "fresh",
          count: 1,
          checked_at: now,
          retrieved_at: now,
          source_updated_at: now,
          features: [
            {
              type: "Feature",
              id: "ab-fire-0-123",
              geometry: { type: "Point", coordinates: [-113.5, 54.5] },
              properties: {
                name: "QA historical replay",
                incident_id: "QA-123",
                source_layer: 0,
                status: "Historical replay",
                observed_at: now,
                updated_at: now,
                household_token: "qa-privacy-sentinel",
              },
            },
          ],
        },
      });
    });
    await button("Check again").click();
    await until(
      async () =>
        (await snapshots(page)).find((r) => r.key === "wildfires")?.snapshot
          .features[0]?.id === "ab-fire-0-123",
      "validated replay",
    );
    await context.unroute(fireRoute);
    await context.setOffline(true);
    await page.reload();
    await page
      .locator('[data-feed="wildfires"][data-state="cached"]')
      .waitFor();
    assert.equal(await page.getByTestId("report-wildfires").innerText(), "1");
    ok(
      "manual sync and nonempty replay restored offline with its cached label",
    );
    await context.grantPermissions(["geolocation"], { origin });
    await context.setGeolocation({
      latitude: 55.12345678,
      longitude: -113.98765432,
      accuracy: 31,
    });
    await page.locator(".em-origin-toggle").click();
    await page.locator(".em-geolocate").click();
    await page
      .locator(".em-map-heading h2")
      .filter({ hasText: "My location" })
      .waitFor();
    const audit = await page.evaluate(async () => {
      const urls = [];
      for (const name of await caches.keys()) {
        for (const key of await (await caches.open(name)).keys())
          urls.push(key.url);
      }
      return {
        urls,
        dbs: (await indexedDB.databases()).map((d) => d.name),
        local: { ...localStorage },
        session: { ...sessionStorage },
      };
    });
    const allowedPaths = new Set(
      [...manifest.assets, ...shell.assets].map((a) => a.url),
    );
    allowedPaths.add("/map/offline/active-pack");
    assert.ok(
      audit.urls.every(
        (u) =>
          new URL(u).origin === origin && allowedPaths.has(new URL(u).pathname),
      ),
    );
    assert.deepEqual(audit.dbs, ["iap-map-public-feeds-v1"]);
    assert.doesNotMatch(
      JSON.stringify([
        audit,
        await snapshots(page),
        await snapshots(page, "attempts"),
      ]),
      /qa-privacy-sentinel|55\.12345678|113\.98765432|\/api\/private-map-qa|\/api\/notices\/active\/|raw_social|household_token|staff_token/,
    );
    ok(
      "storage audit after authenticated probe, internal notice and device geolocation",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await open();
    assert.ok(
      await page
        .locator("dialog")
        .evaluate(
          (d) =>
            d.getBoundingClientRect().width <= innerWidth &&
            document.documentElement.scrollWidth <= innerWidth,
        ),
    );
    await button("Remove downloaded map").click();
    await button("Confirm removal").click();
    await status().filter({ hasText: "Map not downloaded" }).waitFor();
    assert.equal(await page.evaluate(activeResponse), null);
    await until(
      async () =>
        await page.evaluate(
          async () =>
            !(await caches.keys()).some((k) =>
              k.startsWith("iapgo-map-pack-data"),
            ),
        ),
      "data cache deletion",
    );
    await context.setOffline(false);
    const other = await context.newPage();
    assert.equal((await other.goto(origin)).fromServiceWorker(), false);
    assert.equal(
      await other.evaluate(
        () => navigator.serviceWorker.controller?.scriptURL || null,
      ),
      null,
    );
    assert.deepEqual(errors, []);
    ok(
      "mobile-width settings, confirmed removal, unrelated application route outside map scope",
    );
  } catch (error) {
    if (page && !page.isClosed())
      console.error(
        "Page at failure:",
        page.url(),
        (
          await page
            .locator("body")
            .innerText({ timeout: 2000 })
            .catch(() => "")
        ).slice(0, 3500),
      );
    throw error;
  } finally {
    if (context) await context.close();
    await rm(profile, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
