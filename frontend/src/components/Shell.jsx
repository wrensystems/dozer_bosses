import React from "react";
import { inDemo } from "../utils/scenario.js";
import AidHeader from "./AidHeader.jsx";
import HelpButton from "./HelpButton.jsx";

// Shared page frame: brand header, content, footer. Used for every screen.
export default function Shell({ wide = false, urgent = false, workspace, children }) {
  return (
    <div className={`entry-page${urgent ? " urgent" : ""}`}>
      {workspace || inDemo() ? <AidHeader current={workspace} /> : <header className="entry-header">
        <div className="entry-brand">
          <span className="entry-brand-mark" aria-hidden="true">+</span>
          <span>IAPGo</span>
        </div>
        <span className="entry-header-label">A little more prepared.</span>
      </header>}
      <main className={`entry-content${wide ? " wide" : ""}`}>{children}</main>
      <footer className="entry-footer">
        <span>IAPGo</span>
        <span>Prepared together.</span>
      </footer>
      <HelpButton />
    </div>
  );
}
