import React, { useEffect, useState } from "react";

const PHASES = ["Breathe in", "Hold", "Breathe out", "Hold"];
const SECONDS = 4;

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

// 4-4-4-4 box breathing: a dot traces a square (CSS only) while the text label follows the phase.
export default function BoxBreathing() {
  const [reduced] = useState(prefersReducedMotion);
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (reduced) return undefined;
    const t = setInterval(() => setPhase((p) => (p + 1) % PHASES.length), SECONDS * 1000);
    return () => clearInterval(t);
  }, [reduced]);

  return (
    <div className={`box-breathing${reduced ? " still" : ""}`}>
      <div className="box-breathing-visual" aria-hidden="true">
        <span className="box-breathing-dot" />
      </div>
      <p className="box-breathing-label" data-testid="box-breathing-label">
        {reduced ? `${PHASES.map((p) => `${p} ${SECONDS}`).join(" \u00b7 ")} seconds` : `${PHASES[phase]}\u2026 ${SECONDS} seconds`}
      </p>
    </div>
  );
}
