const TOKEN_KEY = "evac_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) =>
  t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY);

export async function api(path, { method = "GET", body } = {}) {
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Token ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error("Request failed"), { status: res.status, data });
  return data;
}

export const login = (username, password) =>
  api("/auth/login/", { method: "POST", body: { username, password } });
export const register = (username, email, password) =>
  api("/auth/register/", { method: "POST", body: { username, email, password } });
export const getMyHousehold = () => api("/households/me/");
export const saveMyHousehold = (data) => api("/households/me/", { method: "PUT", body: data });
export const listHouseholds = () => api("/admin/households/");
export const getHousehold = (id) => api(`/admin/households/${id}/`);
