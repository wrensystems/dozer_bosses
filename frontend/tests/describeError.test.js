import { describeError } from "../src/pages/onboarding/Survey.jsx";

test("surfaces status and validation details", () => {
  expect(describeError({ status: 400, data: { phone: ["Too long."] } })).toContain('phone: ["Too long."]');
  expect(describeError({ status: 500, data: null })).toContain("server error 500");
  expect(describeError(new TypeError("fetch failed"))).toContain("cannot reach the server");
});
