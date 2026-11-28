// Run against an already started louis-map preview: node tools/map/smoke.mjs [URL]
// Optional env: CHROME_BIN, EXPECTED_NOTICE (text of an active isolated Django notice).
import assert from "node:assert/strict";
import { SOURCES } from "../../frontend/src/map/offline/syncModel.js";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = fileURLToPath(new URL("../../", import.meta.url));
const url = new URL(process.argv[2] || "http://localhost:3001/map/");
assert.ok(
  ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
  "Use a local map preview.",
);
const chromeBin =
  process.env.CHROME_BIN ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
await access(chromeBin);
const scratch = join(root, ".venv");
await mkdir(scratch, { recursive: true });
await mkdir(join(root, "artifacts"), { recursive: true });
const profile = await mkdtemp(join(scratch, "map-smoke-"));
const chrome = spawn(
  chromeBin,
  [
    "--headless=new",
    "--no-first-run",
    "--disable-background-networking",
    "--disable-sync",
    "--disable-crash-reporter",
    "--disable-gpu",
    "--remote-debugging-port=0",
    "--user-data-dir=" + profile,
    "about:blank",
  ],
  { stdio: "ignore" },
);

const selector = (id) => '[data-testid="' + id + '"]';
const pending = new Map();
const exceptions = [];
const requests = [];
const samples = {};
let socket;
let seq = 0;
let feedFailures = 0;
let intercepted = {};

async function waitFor(description, predicate, timeout = 18000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await predicate();
    if (result) return result;
    await delay(100);
  }
  throw Error("Timed out waiting for " + description);
}

function command(method, params = {}) {
  return new Promise((resolveCommand, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(Error("No Chrome reply for " + method));
    }, 18000);
    pending.set(id, (message) => {
      clearTimeout(timer);
      if (message.error) reject(Error(method + ": " + message.error.message));
      else resolveCommand(message.result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

function onMessage(event) {
  const message = JSON.parse(event.data);
  if (message.id) {
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  } else if (message.method === "Runtime.exceptionThrown") {
    const detail = message.params.exceptionDetails;
    exceptions.push(detail.exception?.description || detail.text);
  } else if (message.method === "Network.requestWillBeSent") {
    requests.push(message.params.request.url);
  } else if (message.method === "Fetch.requestPaused") {
    const pathname = new URL(message.params.request.url).pathname;
    const key = pathname.split("/").filter(Boolean).at(-1);
    const body = intercepted[key];
    if (!body) {
      command("Fetch.continueRequest", { requestId: message.params.requestId });
      return;
    }
    feedFailures++;
    command("Fetch.fulfillRequest", {
      requestId: message.params.requestId,
      responseCode: body.code,
      responseHeaders: [{ name: "Content-Type", value: "application/json" }],
      body: Buffer.from(JSON.stringify(body.data)).toString("base64"),
    }).catch((e) => exceptions.push(e.message));
  }
}

async function inPage(fn, ...args) {
  const result = await command("Runtime.evaluate", {
    expression: "(" + fn.toString() + ")(..." + JSON.stringify(args) + ")",
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails)
    throw Error(
      result.exceptionDetails.exception?.description ||
        result.exceptionDetails.text,
    );
  return result.result.value;
}

const textOf = (css) =>
  inPage((s) => document.querySelector(s)?.innerText || "", css);
const exists = (css) => inPage((s) => !!document.querySelector(s), css);
async function click(css) {
  await waitFor("clickable " + css, () =>
    inPage((s) => {
      const element = document.querySelector(s);
      if (!element || element.disabled) return false;
      element.click();
      return true;
    }, css),
  );
}
async function pointerClick(css) {
  const xy = await waitFor("visible marker " + css, () =>
    inPage((s) => {
      const el = document.querySelector(s);
      if (!el) return false;
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, css),
  );
  const hit = await inPage(
    (css, xy) => {
      const top = document.elementFromPoint(xy.x, xy.y);
      return {
        hit: document.querySelector(css).contains(top),
        element: top?.tagName,
        pane: top?.closest(".leaflet-pane")?.className,
      };
    },
    css,
    xy,
  );
  assert.ok(
    hit.hit,
    "Marker pointer blocked " + css + " " + JSON.stringify(hit),
  );
  await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...xy });
  await command("Input.dispatchMouseEvent", {
    type: "mousePressed",
    ...xy,
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  await command("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    ...xy,
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
}
async function setControl(id, value) {
  const css = selector(id);
  await waitFor(id + " to accept " + value, () =>
    inPage(
      (s, v) => {
        const element = document.querySelector(s);
        if (!element || element.disabled) return false;
        const isSelect = element instanceof HTMLSelectElement;
        if (
          isSelect &&
          !Array.from(element.options).some((option) => option.value === v)
        )
          return false;
        const proto = isSelect
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value").set.call(element, v);
        element.dispatchEvent(
          new Event(isSelect ? "change" : "input", { bubbles: true }),
        );
        return true;
      },
      css,
      value,
    ),
  );
}
async function ready(name) {
  await waitFor(
    "local terrain, geographic labels and current assistance status",
    () =>
      inPage(() => {
        return (
          document.querySelector(".ec-terrain")?.naturalWidth > 0 &&
          document.querySelector(".ec-place-name") &&
          !!document.querySelector('[data-testid="assistance-status"]') &&
          !document.querySelector(".em-map-wrap .em-map-failed")
        );
      }),
  );
  if (name)
    samples[name] = await inPage(() => ({
      observedReadyMs: Math.round(performance.now()),
      markers: document.querySelectorAll(".ec-pin").length,
      labels: document.querySelectorAll(".ec-place-name").length,
      viewport: document
        .querySelector(".emergency-canvas")
        .getBoundingClientRect()
        .toJSON(),
      sameOriginTransferBytes: performance
        .getEntriesByType("resource")
        .reduce((n, r) => n + r.transferSize, 0),
    }));
}
const shots = [];
async function capture(name) {
  await inPage(async () => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
  });
  await delay(300);
  const png = await command("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  const file = "artifacts/map-02.4-" + name + ".png";
  await writeFile(join(root, file), Buffer.from(png.data, "base64"));
  shots.push(file);
}
const filter = (k) => click('[data-filter="' + k + '"]');
async function origin(name) {
  await click(".em-origin-toggle");
  await setControl("em-community", name);
  await waitFor("exact community " + name, () =>
    inPage((n) => {
      const b = [...document.querySelectorAll(".em-place-list button")].find(
        (b) => b.firstChild && b.textContent.startsWith(n),
      );
      if (!b) return false;
      b.click();
      return true;
    }, name),
  );
  await waitFor(
    "focused community",
    async () => (await textOf(".em-map-heading h2")) === name,
  );
}
const setPatterns = (patterns) =>
  command("Fetch.enable", {
    patterns: patterns.map((urlPattern) => ({
      urlPattern,
      requestStage: "Request",
    })),
  });
async function navigate(path = url.href) {
  await command("Page.navigate", { url: new URL(path, url).href });
}
const firstScreen = async () =>
  waitFor(
    "settled official feeds",
    () =>
      inPage(
        () =>
          [...document.querySelectorAll(".em-metric small")].length === 4 &&
          ![...document.querySelectorAll(".em-metric small")].some(
            (e) => e.innerText === "Checking",
          ),
      ),
    65000,
  );
async function dragMap() {
  const xy = await inPage(() => {
    const bounds = document
      .querySelector(".leaflet-container")
      .getBoundingClientRect();
    return {
      x: bounds.left + bounds.width * 0.27,
      y: bounds.top + bounds.height * 0.54,
    };
  });
  const transform = () =>
    inPage(() =>
      Math.round(
        document.querySelector(".ec-terrain").getBoundingClientRect().left,
      ),
    );
  const initial = await transform();
  await command("Input.dispatchMouseEvent", {
    type: "mousePressed",
    ...xy,
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  for (const delta of [12, 40, 78]) {
    await command("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: xy.x + delta,
      y: xy.y - 12,
      button: "left",
      buttons: 1,
    });
    await delay(30);
  }
  await command("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: xy.x + 78,
    y: xy.y - 12,
    button: "left",
    buttons: 0,
  });
  await waitFor(
    "map pan movement",
    async () => (await transform()) !== initial,
  );
}
const setSize = (width, height, mobile) =>
  command("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile,
  });

try {
  const port = await waitFor("Chrome debugger", async () => {
    try {
      return (
        await readFile(resolve(profile, "DevToolsActivePort"), "utf8")
      ).split("\n")[0];
    } catch (error) {
      if (error.code === "ENOENT") return false;
      throw error;
    }
  });
  const tabs = await (
    await fetch("http://127.0.0.1:" + port + "/json/list")
  ).json();
  socket = new WebSocket(
    tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl,
  );
  await once(socket, "open");
  socket.onmessage = onMessage;
  await command("Runtime.enable");
  await command("Network.enable");
  await command("Page.enable");
  await command("Network.setCacheDisabled", { cacheDisabled: true });
  await setSize(1440, 960, false);
  await navigate();
  await ready("desktop");
  await firstScreen();
  if (process.env.EXPECTED_NOTICE) {
    await waitFor("isolated active Django notice", async () =>
      (await textOf(".alert")).includes(process.env.EXPECTED_NOTICE),
    );
    assert.ok(await exists('[data-testid="assistance-status"]'));
    if (process.env.NOTICE_ONLY === "1") {
      console.log(
        "Verified active Django notice alongside the working map and directory",
      );
    }
  }
  if (process.env.NOTICE_ONLY !== "1") {
    await capture("province");
    assert.equal(await exists(".em-warning,.em-map-failed"), false);
    const commercial = (u) => u.includes("/alberta/resources/");
    assert.ok(
      !requests.some(
        (u) => commercial(u) || /infrastructure.geojson|research\//.test(u),
      ),
    );
    assert.deepEqual(
      await inPage(() =>
        [...document.querySelectorAll('[data-filter][aria-pressed="true"]')]
          .map((b) => b.dataset.filter)
          .sort(),
      ),
      ["alerts", "current-aid", "wildfires"],
    );
    assert.ok(!(await exists(".leaflet-resources-pane .ec-pin")));
    assert.match(
      await textOf("[data-testid=assistance-status]"),
      /unavailable|no confirmed/i,
    );
    await click(".em-page details:has([data-assistance]) > summary");
    assert.equal(
      await inPage(
        () =>
          document.querySelectorAll("[data-assistance][aria-pressed=false]")
            .length,
      ),
      11,
    );
    await click("[data-assistance=shelter]");
    assert.equal(
      await inPage(() =>
        document
          .querySelector("[data-assistance=shelter]")
          .getAttribute("aria-pressed"),
      ),
      "true",
    );
    assert.ok(!(await exists(".leaflet-resources-pane .ec-pin")));
    await click("[data-assistance=shelter]");
    await click(".em-page details:has([data-assistance]) > summary");
    await waitFor("provincial city labels", async () =>
      /Edmonton/.test(await textOf(".leaflet-labels-pane")),
    );
    const scale = () =>
      inPage(
        () =>
          document.querySelector(".ec-terrain").getBoundingClientRect().width,
      );
    const width = await scale();
    await click(".leaflet-control-zoom-in");
    await waitFor("zoom change", async () => (await scale()) > width * 1.2);
    await delay(550);
    await dragMap();
    await click(".ec-home");
    await waitFor(
      "overview reset",
      async () => Math.abs((await scale()) - width) < 2,
    );
    await origin("Fort McMurray");
    await filter("infrastructure");
    await waitFor("hospital reference fetched", () =>
      requests.some((u) => u.includes("reference/infrastructure.geojson")),
    );
    await setControl("em-query", "Hospital");
    assert.ok(!requests.some(commercial));
    await filter("infrastructure");
    await waitFor("optional reference removed", () =>
      inPage(() => !document.querySelector(".leaflet-resources-pane .ec-pin")),
    );
    await click(".em-origin-toggle");
    await command("Browser.grantPermissions", {
      permissions: ["geolocation"],
      origin: url.origin,
    });
    await command("Emulation.setGeolocationOverride", {
      latitude: 53.55,
      longitude: -113.49,
      accuracy: 85,
    });
    await click(".em-geolocate");
    await waitFor("location accuracy radius", async () =>
      /85 m/.test(await textOf(".em-page")),
    );
    await click(".em-origin-toggle");
    await command("Browser.setPermission", {
      permission: { name: "geolocation" },
      setting: "denied",
      origin: url.origin,
    });
    await click(".em-geolocate");
    await waitFor(
      "permission denial plus manual search",
      async () =>
        /permission denied/i.test(await textOf(".em-origin-menu")) &&
        (await exists('[data-testid="em-community"]')),
    );
    await click(".em-origin-toggle");
    await click('.em-views a[href*="history"]');
    const eventIds = [
      "ab_2023_spring",
      "ab_2024_fortmcmurray",
      "ab_2025_north",
      "ab_2024_jasper",
    ];
    for (const event of eventIds) {
      await setControl("historical-event", event);
      await waitFor(event + " historical roles", () =>
        inPage(
          (id) =>
            document.querySelector("[data-testid=historical-event]")?.value ===
              id &&
            !!document.querySelector(".history-role-evacuated") &&
            !!document.querySelector(".history-role-host") &&
            !!document.querySelector("[data-testid=event-assistance]"),
          event,
        ),
      );
      assert.ok(await exists("[data-testid=event-communities]"));
    }
    await click(
      '[data-testid="event-communities"] details:first-of-type summary',
    );
    await waitFor("Jasper register with published bands", async () =>
      /0.{1,4}25/i.test(await textOf("[data-testid=event-communities]")),
    );
    await capture("history");
    await setControl("historical-event", "season-archive");
    await setControl("year", "2023");
    await waitFor("season archive", () =>
      requests.some((u) => u.includes("fires-2023.geojson")),
    );
    await click('.em-views a[href*="fort-mcmurray"]');
    await waitFor(
      "isolated historical simulation",
      async () =>
        /simulated/i.test(await textOf("body")) &&
        (await exists(".resource-list button")),
    );
    await setSize(390, 844, true);
    await navigate();
    await ready("mobile");
    await firstScreen();
    assert.ok(
      await inPage(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    await capture("mobile");
    await origin("High Level");
    await setSize(1440, 960, false);
    // Isolated browser-only replay of a real archived location. These responses never reach the server or screenshots.
    const archive = JSON.parse(
      await readFile(
        join(
          root,
          "frontend/public/map-data/alberta/research/fires-2024.geojson",
        ),
        "utf8",
      ),
    ).features[0];
    const stamp = new Date().toISOString();
    const historical = {
      ...archive,
      id: "ab-fire-0-1",
      properties: {
        ...archive.properties,
        name: "Archived renderer check",
        incident_id: archive.id,
        source_layer: 0,
        status: "Historical test record",
        observed_at: new Date(archive.properties.startDate).toISOString(),
      },
    };
    const envelope = (key, features) => ({
      type: "FeatureCollection",
      features,
      count: features.length,
      retrieved_at: stamp,
      state: "cached",
      checked_at: stamp,
      source_updated_at: key === "alerts" ? stamp : null,
      ...SOURCES[key],
    });
    const archivedArea = JSON.parse(
      await readFile(
        join(
          root,
          "frontend/public/map-data/alberta/research/perimeters-2024.geojson",
        ),
        "utf8",
      ),
    ).features[0];
    intercepted = {
      wildfires: { code: 200, data: envelope("wildfires", [historical]) },
      perimeters: {
        code: 200,
        data: envelope("perimeters", [
          {
            ...archivedArea,
            id: "ab-fire-4-1",
            properties: {
              name: "Archived perimeter check",
              status: "Historical test record",
              source_layer: 4,
              incident_id: archive.id,
            },
          },
        ]),
      },
      alerts: {
        code: 200,
        data: envelope("alerts", [
          {
            ...archivedArea,
            id: "aea-000000000000000000000001",
            geometry: null,
            properties: {
              name: "Unmapped test bulletin",
              status: "Severe",
              area_role: "warning_coverage",
              observed_at: stamp,
              updated_at: stamp,
              expires_at: new Date(Date.now() + 3600000).toISOString(),
            },
          },
        ]),
      },
      orders: {
        code: 200,
        data: envelope("orders", [
          {
            ...archivedArea,
            id: "ab-order-1",
            properties: {
              name: "Archived polygon renderer check",
              status: "Active",
              area_role: "order_boundary",
              evacuation_type: "order",
            },
          },
        ]),
      },
    };
    await setPatterns(["*/api/map/feeds/*"]);
    await navigate();
    await ready();
    await firstScreen();
    await waitFor("province fire pin", () => exists(".ec-symbol-fire"));
    await waitFor("province evacuation order pin", () => exists(".ec-symbol-order"));
    await pointerClick('.ec-hazard[title*="Archived renderer check"]');
    await waitFor("regional wildfire details", async () =>
      /Archived renderer check|perimeter/i.test(await textOf(".em-details")),
    );
    assert.ok(await exists(".ec-symbol-fire"));
    await waitFor("regional zoom", async () => (await scale()) > width * 1.2);
    await click(".em-details .em-back");
    await click(".em-urgent:last-child");
    await waitFor("unmapped bulletin details", async () =>
      /no mappable boundary/i.test(await textOf(".em-details")),
    );
    intercepted = {
      wildfires: { code: 503, data: {} },

      active: {
        code: 200,
        data: {
          id: "qa",
          title: "Active notice · browser verification",
          message: "Verification fixture",
        },
      },
    };
    await setPatterns([
      "*/api/map/feeds/wildfires/*",
      "*/api/notices/active/*",
    ]);
    await navigate();
    await ready();
    await waitFor(
      "failed check preserves the last successful wildfire snapshot",
      async () =>
        (await exists('[data-feed="wildfires"][data-state="stale"]')) &&
        (await textOf('[data-testid="report-wildfires"]')) === "1",
    );
    assert.match(await textOf(".alert"), /Active notice/);
    assert.ok(await exists('[data-testid="assistance-status"]'));
    assert.ok(!requests.some(commercial));
    await command("Fetch.disable");
    assert.deepEqual(exceptions, []);
    console.log(
      JSON.stringify(
        {
          url: url.href,
          samples,
          shots,
          browserErrors: exceptions,
          requests: requests.length,
          checks: [
            "default hazard and current assistance layers",
            "no commercial data requests or markers",
            "11 opt-in assistance filters",
            "explicit assistance coverage",
            "optional hospital reference",
            "community search",
            "pan, zoom and reset",
            "device permission granted and denied",
            "four historical event selections",
            "host and evacuated markers",
            "published distance bands",
            "season archive",
            "separate demonstration",
            "mobile layout",
            "nonempty fire and order layers from isolated replay",
            "text-only bulletin",
            "failed wildfire source",
            "active-notice access",
          ],
        },
        null,
        2,
      ),
    );
  }
} catch (error) {
  if (socket?.readyState === WebSocket.OPEN) {
    const page = await textOf("body").catch(() => "");
    console.error("Page text at failure:\n" + page.slice(0, 6500));
  }
  throw error;
} finally {
  socket?.close();
  chrome.kill();
  if (chrome.exitCode === null && chrome.signalCode === null) {
    await Promise.race([once(chrome, "exit"), delay(3000)]);
  }
  await rm(profile, {
    recursive: true,
    force: true,
    maxRetries: 3,
    retryDelay: 100,
  });
}
