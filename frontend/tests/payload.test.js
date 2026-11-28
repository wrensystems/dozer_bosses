import { buildPayload } from "../src/pages/onboarding/payload.js";

test("drops blank rows and coerces numbers", () => {
  const out = buildPayload(
    {
      members: [{ name: "Ada", age: "40" }, { name: "", age: "" }],
      dependents: [{ name: "Gran", age: "" }],
      vehicles: [{ description: "Truck", capacity: "" }],
    },
    true
  );
  expect(out.members).toEqual([{ name: "Ada", age: 40 }]);
  expect(out.dependents[0].age).toBeNull();
  expect(out.vehicles[0].capacity).toBe(1);
  expect(out.survey_completed).toBe(true);
});
