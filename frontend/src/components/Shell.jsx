import React from "react";
import HelpButton from "./HelpButton.jsx";

// Shared page frame: brand header, content, footer. Used for every screen.
export default function Shell({ wide = false, urgent = false, children }) {
  return (
    <div className={`entry-page${urgent ? " urgent" : ""}`}>
      <header className="entry-header">
        <div className="entry-brand">
          <span className="entry-brand-mark" aria-hidden="true">+</span>
          <span>IAPGo</span>
        </div>
        <span className="entry-header-label">A little more prepared.</span>
      </header>
      <main className={`entry-content${wide ? " wide" : ""}`}>{children}</main>
      <footer className="entry-footer">
        <span>IAPGo</span>
        <span>Prepared together.</span>
      </footer>
      <HelpButton />
    </div>
  );
}
