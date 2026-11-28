import React, { useEffect, useRef } from "react";
import { STEPS, stepStatus } from "../pages/onboarding/surveyModel.js";

// Horizontal progress stepper: filled+check = done, ringed = current, muted = upcoming.
export default function Stepper({ current, data, reached, onSelect, stickyTitle = true }) {
  const currentRef = useRef(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [current]);
  // The line fills only up to the last step that actually holds data.
  const lastDone = STEPS.reduce((n, _, i) => (stepStatus(i, data, reached) === "done" ? i : n), -1);
  const fill = (Math.max(lastDone, 0) / (STEPS.length - 1)) * 100;
  return (
    <>
    <nav className="stepper" aria-label="Questionnaire progress">
      <ol>
        <li className="stepper-line" aria-hidden="true"><span style={{ width: `${fill}%` }} /></li>
        {STEPS.map((s, i) => {
          const status = stepStatus(i, data, reached);
          const isCurrent = i === current;
          const cls = ["stepper-dot", isCurrent ? "current" : status === "done" ? "done" : status === "skipped" ? "skipped" : "upcoming"].join(" ");
          return (
            <li key={s.id}>
              <button
                type="button"
                ref={isCurrent ? currentRef : null}
                className={cls}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={`Step ${i + 1}: ${s.title}${status === "done" ? " (done)" : status === "todo" ? " (needs info)" : status === "skipped" ? " (skipped)" : ""}`}
                onClick={() => onSelect(i)}
              >
                {status === "done" && !isCurrent ? "\u2713" : i + 1}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
    <p className={`stepper-label${stickyTitle ? " sticky-title" : ""}`}>
      <span className="eyebrow">Step {current + 1} of {STEPS.length}</span>
      {STEPS[current].group ? `${STEPS[current].group}: ` : ""}{STEPS[current].title}
    </p>
    </>
  );
}
