import React from "react";
import { Link } from "../utils/scenarioRouter.jsx";

export const BENEFITS = [
  ["Get your family ready", "Answer a few short questions about who lives in your home, where you live, and the people and pets who depend on you."],
  ["Build a safety plan", "Choose meeting places and escape routes, list vehicles and medications, and keep it all in one printable plan."],
  ["Evacuate with confidence", "If an evacuation notice is issued, the app switches to an alert and shows your plan and what to do next."],
  ["Stay up to date", "Follow official wildfire alerts, including those shared on social media, so you hear about changes early. Check trusted local authority accounts alongside this app."],
];

export default function Welcome() {
  return (
    <div className="page welcome">
      <span className="eyebrow">Welcome</span>
      <h1>Be ready to leave a wildfire safely</h1>
      <p className="lead">
        IAPGo helps you and your family prepare before a wildfire, so you know where to go and what to bring if you are told to leave. It takes about 20 minutes and your answers are saved as you go.
      </p>
      <ol className="benefits">
        {BENEFITS.map(([title, text], i) => (
          <li key={title}>
            <span className="benefit-num" aria-hidden="true">{i + 1}</span>
            <div><h2>{title}</h2><p>{text}</p></div>
          </li>
        ))}
      </ol>
      <Link className="btn btn-primary" to="/initalSurvey">Get started</Link>
      <Link className="btn btn-secondary" to="/mutual-aid">Mutual aid dashboard</Link>
      <a className="btn btn-secondary" href="/mutual-aid?scenario=jasper-2024">Explore the Jasper 2024 demonstration</a>
    </div>
  );
}
