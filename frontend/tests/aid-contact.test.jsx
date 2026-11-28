import React from "react";
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ContactLink } from "../src/map/emergency/CurrentAid.jsx";

test("shows the contact name and a tappable tel link labelled as simulated", () => {
  render(<ContactLink p={{ contact_name: "Exercise Pantry", contact_phone: "780-555-0150" }} />);
  expect(screen.getByRole("link", { name: /780-555-0150/ })).toHaveAttribute("href", "tel:7805550150");
  expect(screen.getByText("Exercise Pantry")).toBeInTheDocument();
  expect(screen.getByText(/Simulated contact/)).toBeInTheDocument();
});

test("renders nothing without a phone (live data)", () => {
  const { container } = render(<ContactLink p={{ provider_name: "Live" }} />);
  expect(container).toBeEmptyDOMElement();
});

import { prepareCurrentAid } from "../src/map/emergency/currentAid.js";

test("prepareCurrentAid keeps a valid contact and drops a malformed phone", () => {
  const feature = (extra) => ({
    type: "FeatureCollection",
    features: [{
      type: "Feature", id: "request-4", geometry: { type: "Point", coordinates: [-118.1, 52.9] },
      properties: {
        kind: "request", id: 4, provider_type: "individual", provider_name: "", aid_types: ["food"],
        priority: "low", priority_source: "automatic", availability: null, ...extra,
      },
    }],
  });
  const ok = prepareCurrentAid(feature({ contact_name: "Sim", contact_phone: "780-555-0104" }))[0].properties;
  expect(ok.contact_phone).toBe("780-555-0104");
  expect(prepareCurrentAid(feature({ contact_phone: "<script>" }))[0].properties.contact_phone).toBeUndefined();
});
