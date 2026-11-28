import React, { useState } from "react";
import "./provider-fields.css";

export default function ProviderFields({ sourceOffer }) {
  const [type, setType] = useState(sourceOffer?.provider_type ?? "individual");
  return (
    <fieldset className="ma-provider-fields">
      <legend>Provider details</legend>
      <label>Provider type
        <select name="provider_type" value={type} onChange={(event) => setType(event.target.value)}>
          <option value="individual">Individual</option>
          <option value="business">Business</option>
          <option value="organization">Organization</option>
        </select>
      </label>
      {type !== "individual" && <label>Public {type} name
        <input name="provider_name" type="text" required pattern=".*\S.*" maxLength={120}
          defaultValue={sourceOffer?.provider_type === "individual" ? "" : sourceOffer?.provider_name ?? ""}
          aria-describedby="ma-provider-privacy" />
      </label>}
      <label>Availability
        <select name="availability" defaultValue={sourceOffer?.availability ?? "by_arrangement"}>
          <option value="available_now">Available now</option>
          <option value="by_arrangement">By arrangement</option>
          <option value="unavailable">Unavailable</option>
        </select>
      </label>
      <label>Capacity in households (optional)
        <input name="capacity" type="number" min={0} max={2147483647} step={1}
          defaultValue={sourceOffer?.capacity ?? ""} />
      </label>
      <label>Limitations (optional)
        <textarea name="limitations" rows={2} maxLength={500}
          defaultValue={sourceOffer?.limitations ?? ""} aria-describedby="ma-provider-privacy" />
      </label>
      <p id="ma-provider-privacy" className="ma-hint">
        These details appear on the board. Leave out personal names, contact details and exact locations.
      </p>
    </fieldset>
  );
}
