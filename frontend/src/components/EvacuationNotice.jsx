import React from "react";

export default function EvacuationNotice({ notice, children }) {
  const Heading = children ? "h2" : "h1";
  return (
    <div className="alert" role="alert">
      <span className="eyebrow">Evacuation alert</span>
      <Heading>{notice.title}</Heading>
      {notice.reason && <p className="alert-reason"><strong>Why you are being evacuated:</strong> {notice.reason}</p>}
      {notice.message && <p>{notice.message}</p>}
      {children}
    </div>
  );
}
