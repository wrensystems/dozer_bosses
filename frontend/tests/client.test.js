import { getHouseholdToken, saveMyEvacuationResponse, saveMyHousehold, setHouseholdToken } from "../src/api/client.js";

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

const response = (status, data) => ({ ok: status < 400, status, json: async () => data });
const checkIn = { notice: 5, is_safe: true, has_food: true, has_water: true, needs_medical: false, has_transportation: true };

test.each(["existing", null])("an ended notice preserves the household for a check-in with starting token %s", async (token) => {
  setHouseholdToken(token);
  const operations = [];
  fetch.mockImplementation(async (url) => {
    operations.push(url);
    if (url === "/api/households/") return response(201, { id: 7, access_token: "registered" });
    return response(404, { detail: "No active evacuation notice." });
  });
  await expect(saveMyEvacuationResponse(checkIn)).rejects.toMatchObject({ status: 404 });
  expect(getHouseholdToken()).toBe(token ?? "registered");
  expect(operations).toEqual([
    ...(token ? [] : ["/api/households/"]),
    "/api/notices/active/response/",
  ]);
});

test("check-in renews a missing household and retries the same notice once", async () => {
  setHouseholdToken("expired");
  fetch.mockResolvedValueOnce(response(404, { detail: "Household not found." }))
    .mockResolvedValueOnce(response(201, { id: 7, access_token: "registered" }))
    .mockResolvedValueOnce(response(200, { ...checkIn, id: 4 }));
  expect(await saveMyEvacuationResponse(checkIn)).toMatchObject({ id: 4, notice: 5 });
  expect(getHouseholdToken()).toBe("registered");
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "/api/notices/active/response/", "/api/households/", "/api/notices/active/response/",
  ]);
  expect(fetch.mock.calls[2][1].headers["X-Household-Token"]).toBe("registered");
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual(checkIn);
});
