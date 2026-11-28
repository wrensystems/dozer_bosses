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
