import { api, getHouseholdToken, saveMyHousehold } from "../../api/client.js";

import { inDemo, demoQuery, demoTokenKey } from "../../utils/scenario.js";
export { inDemo, demoQuery, demoTokenKey };
export const demoBoard = "/mutual-aid?" + demoQuery;
export const demoMap = "/map/?" + demoQuery;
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

// Schedule after completion so a slow reply cannot overtake a newer one.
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
      if (active) timer = setTimeout(refresh, inDemo() ? 3000 : 10000);
    }
  }
  refresh();
  return () => { active = false; clearTimeout(timer); };
}
