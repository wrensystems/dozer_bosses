import React from "react";

export default function LoginPage() {
  return (
    <main className="entry-page">
      <header className="entry-header">
        <div className="entry-brand">
          <span className="entry-brand-mark" aria-hidden="true">+</span>
          <span>Evacuation Planner</span>
        </div>
        <span className="entry-header-label">A little more prepared.</span>
      </header>

      <section className="entry-content" aria-labelledby="entry-title">
        <div className="entry-intro">
          <span className="entry-eyebrow">A place to start</span>
          <h1 id="entry-title">Let&apos;s get you<br />where you need to be.</h1>
          <p>Choose an option below to get started.</p>
        </div>

        <div className="entry-actions">
          <button type="button" className="entry-button entry-button-emergency">I&apos;m in an emergency</button>
          <button type="button" className="entry-button entry-button-admin">I&apos;m an admin</button>
          <button type="button" className="entry-button entry-button-login">Login/Signup</button>
        </div>
      </section>

      <footer className="entry-footer">
        <span>EVACUATION PLANNER</span>
        <span>Prepared together.</span>
      </footer>
    </main>
  );
}
