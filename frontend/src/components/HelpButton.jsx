import React, { useEffect, useRef, useState } from "react";
import { BENEFITS } from "../pages/Welcome.jsx";

// Always-available help: a floating button that opens a short summary of the welcome screen.
export default function HelpButton() {
  const [open, setOpen] = useState(false);
  const closeRef = useRef(null);
  const openerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => { setOpen(false); openerRef.current?.focus(); };

  return (
    <>
      <button ref={openerRef} type="button" className="help-fab no-print" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span aria-hidden="true">?</span> Help
      </button>
      {open && (
        <div className="help-backdrop no-print" onClick={close}>
          <div className="help-panel" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="help-title">How Evacuation Planner helps</h2>
            <ol>
              {BENEFITS.map(([title, text]) => (
                <li key={title}><strong>{title}.</strong> {text}</li>
              ))}
            </ol>
            <button ref={closeRef} type="button" className="btn btn-primary" onClick={close}>Close</button>
          </div>
        </div>
      )}
    </>
  );
}
