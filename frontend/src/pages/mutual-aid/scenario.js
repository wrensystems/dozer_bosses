import { api, getHouseholdToken, saveMyHousehold } from "../../api/client.js";

export const demoQuery = "scenario=jasper-2024";
export const demoBoard = "/mutual-aid?" + demoQuery;
export const demoMap = "/map/?" + demoQuery;
export const demoTokenKey = "jasper_demo_household";

export function inDemo() {
  return ["/mutual-aid", "/mutual-aid/", "/map", "/map/"].includes(window.location.pathname) &&
    new URLSearchParams(window.location.search).get("scenario") === "jasper-2024";
}

export async function aidApi(path, options = {}) {
  if (!inDemo()) return api(path, options);
  const token = localStorage.getItem(demoTokenKey);
  const response = await fetch("/api/demo/jasper" + path, {
    method: options.method || "GET",
    headers: { "Content-Type": "application/json", ...(token ? { "X-Household-Token": token } : {}) },
    credentials: "omit", cache: "no-store", redirect: "error",
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error("Scenario request failed"), { status: response.status, data });
  return data;
}

export async function ensureAidHousehold() {
  if (!inDemo()) {
    if (!getHouseholdToken()) await saveMyHousehold({});
  } else if (!localStorage.getItem(demoTokenKey)) {
    const household = await aidApi("/households/", { method: "POST", body: {} });
    localStorage.setItem(demoTokenKey, household.access_token);
  }
}

// Poll only shared exercises. Schedule after completion so a slow reply cannot overtake a newer one.
export function observeAid(read, receive, fail) {
  let active = true;
  let timer;
  async function refresh() {
    try {
      const data = await read();
      if (active) receive(data);
    } catch (error) {
      if (active) fail(error);
    } finally {
      if (active && inDemo()) timer = setTimeout(refresh, 3000);
    }
  }
  refresh();
  return () => { active = false; clearTimeout(timer); };
}
