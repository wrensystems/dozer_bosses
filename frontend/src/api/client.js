import { inDemo, storageKey, demoTokenKey } from "../utils/scenario.js";

const TOKEN_KEY = "evac_token";
const HOUSEHOLD_KEY = "evac_household_token";

export const getToken = () => localStorage.getItem(storageKey(TOKEN_KEY));
export const setToken = (t) =>
  t ? localStorage.setItem(storageKey(TOKEN_KEY), t) : localStorage.removeItem(storageKey(TOKEN_KEY));

export const getHouseholdToken = () => localStorage.getItem(inDemo() ? demoTokenKey : HOUSEHOLD_KEY);
export const setHouseholdToken = (t) =>
  t ? localStorage.setItem(inDemo() ? demoTokenKey : HOUSEHOLD_KEY, t) : localStorage.removeItem(inDemo() ? demoTokenKey : HOUSEHOLD_KEY);

export async function api(path, { method = "GET", body } = {}) {
  const token = getToken();
  const householdToken = getHouseholdToken();
  const res = await fetch(`/api${inDemo() ? "/demo/jasper" : ""}${path}`, {
    method,
    credentials: "omit", cache: "no-store", redirect: "error",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Token ${token}` } : {}),
      ...(householdToken ? { "X-Household-Token": householdToken } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error("Request failed"), { status: res.status, data });
  return data;
}

export const login = (username, password) =>
  api("/auth/login/", { method: "POST", body: { username, password } });

// Residents are anonymous: the first save creates a household and we keep its token.
export const getMyHousehold = () => api("/households/me/");
export async function saveMyHousehold(data) {
  if (data.id && getHouseholdToken()) {
    try {
      return await api("/households/me/", { method: "PUT", body: data });
    } catch (e) {
      // Household vanished server-side (e.g. database reset): re-create it from local answers.
      if (e.status !== 404) throw e;
    }
  }
  const created = await api("/households/", { method: "POST", body: data });
  setHouseholdToken(created.access_token);
  return created;
}
export const listHouseholds = () => api("/admin/households/");
export const getHousehold = (id) => api(`/admin/households/${id}/`);

// Evacuation notices: residents poll for the active one and check in; admins issue/end them.
export const getActiveNotice = () => api("/notices/active/");
export const getMyEvacuationResponse = () => api("/notices/active/response/");
export async function saveMyEvacuationResponse(form) {
  if (!getHouseholdToken()) await saveMyHousehold({});
  try {
    return await api("/notices/active/response/", { method: "PUT", body: form });
  } catch (e) {
    if (e.status !== 404 || e.data?.detail !== "Household not found." || !getHouseholdToken()) throw e;
    // Stored household no longer exists server-side: register a blank one and retry once.
    setHouseholdToken(null);
    await saveMyHousehold({});
    return api("/notices/active/response/", { method: "PUT", body: form });
  }
}
export const getMyCheckIn = () => (getHouseholdToken() ? api("/households/me/checkin/") : Promise.resolve(null));
export async function saveMyCheckIn(form) {
  if (!getHouseholdToken()) await saveMyHousehold({});
  try {
    return await api("/households/me/checkin/", { method: "PUT", body: form });
  } catch (e) {
    if (e.status !== 404 || !getHouseholdToken()) throw e;
    setHouseholdToken(null);
    await saveMyHousehold({});
    return api("/households/me/checkin/", { method: "PUT", body: form });
  }
}
export const saveMyLocation = (location) => api("/households/me/location/", { method: "PUT", body: location });
export const listCheckIns = () => api("/admin/checkins/");
export const listNotices = () => api("/admin/notices/");
export const createNotice = (title, reason, message) =>
  api("/admin/notices/", { method: "POST", body: { title, reason, message } });
export const deactivateNotice = (id) => api(`/admin/notices/${id}/deactivate/`, { method: "POST" });
export const listNoticeResponses = (id) => api(`/admin/notices/${id}/responses/`);

// Incident Commander only: map of geocoded homes, send a notice or MOCK SMS to a drawn area.
export const getMapHouseholds = () => api("/admin/map/households/");
export const sendToArea = (payload) => api("/admin/send-to-area/", { method: "POST", body: payload });
export const listSms = () => api("/admin/sms/");
export const getSmsConfig = () => api("/admin/sms/config/");
