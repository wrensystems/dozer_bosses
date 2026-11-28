import { getHouseholdToken, saveMyHousehold } from "../src/api/client.js";

beforeEach(() => {
  localStorage.clear();
  globalThis.fetch = vi.fn(async (url, opts) => ({
    ok: true,
    status: 200,
    json: async () => ({ id: 1, access_token: "tok-1", url, method: opts.method }),
  }));
});

test("first save creates a household and stores its token; later saves update it", async () => {
  await saveMyHousehold({ contact_name: "Ada" });
  expect(fetch.mock.calls[0][0]).toBe("/api/households/");
  expect(getHouseholdToken()).toBe("tok-1");

  await saveMyHousehold({ id: 1, contact_name: "Ada" });
  const [url, opts] = fetch.mock.calls[1];
  expect(url).toBe("/api/households/me/");
  expect(opts.method).toBe("PUT");
  expect(opts.headers["X-Household-Token"]).toBe("tok-1");
});

test("saving after the household disappeared server-side re-creates it", async () => {
  localStorage.setItem("evac_household_token", "stale");
  globalThis.fetch = vi.fn(async (url, opts) =>
    url === "/api/households/me/"
      ? { ok: false, status: 404, json: async () => ({ detail: "nf" }) }
      : { ok: true, status: 201, json: async () => ({ id: 9, access_token: "fresh" }) }
  );
  const saved = await saveMyHousehold({ id: 1, contact_name: "Ada" });
  expect(saved.id).toBe(9);
  expect(getHouseholdToken()).toBe("fresh");
});
