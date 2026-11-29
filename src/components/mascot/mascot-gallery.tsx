"use client";
/** Development-only preview of every puppy state (served at /dev/mascot when `next dev` runs). */
import { useState } from "react";
import { Mascot } from "./mascot";
import { MASCOT_STATES, celebrate, signalMascot, type MascotState } from "./mascot-state";
import { useMascotBus } from "./use-mascot";

const WHEN: Record<MascotState, string> = {
  idle: "Resting",
  hello: "Panel opened, sign-in",
  thinking: "Assistant is busy",
  answered: "Answer arrived",
  sorry: "Refused or failed",
  alert: "High Fraud Shield warning",
  sleeping: "AI Inbox all caught up",
  celebrate: "Month closed",
  offline: "AI off, books only",
};

export function MascotGallery({ still = false, only }: { still?: boolean; only?: string }) {
  const [dark, setDark] = useState(false);
  const bus = useMascotBus();
  const states = only ? MASCOT_STATES.filter((state) => only.split(",").includes(state)) : MASCOT_STATES;
  const live: MascotState = bus.alerts > 0 ? "alert" : bus.signal ?? "idle";
  return (
    <main style={{ minHeight: "100vh", background: dark ? "#071a36" : "#ffffff", padding: 16 }}>
      <h1 style={{ font: "800 20px system-ui, sans-serif", color: dark ? "#ecf5ff" : "#172337", margin: "0 16px" }}>AccordAI puppy</h1>
      <p style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", margin: "8px 16px", font: "13px system-ui, sans-serif", color: dark ? "#b9d5f2" : "#526176" }}>
        <button type="button" className="btn" onClick={() => setDark((value) => !value)}>{dark ? "Light" : "Dark"} background</button>
        <button type="button" className="btn" onClick={() => celebrate()}>celebrate()</button>
        <button type="button" className="btn" onClick={() => signalMascot("sorry")}>signalMascot(&quot;sorry&quot;)</button>
        <span>Live puppy:</span> <Mascot state={live} size={48} />
      </p>
      <section className={`mascot-gallery${dark ? " is-dark" : ""}`} aria-label="All states">
        {states.map((state) => (
          <figure key={state} data-state={state}>
            <Mascot state={state} size={120} still={still} />
            <figcaption>{state}<small>{WHEN[state]}</small></figcaption>
          </figure>
        ))}
      </section>
      <section className={`mascot-gallery${dark ? " is-dark" : ""}`} aria-label="Sizes">
        {[22, 28, 38, 64].map((size) => (
          <figure key={size}><Mascot state="idle" size={size} still={still} /><figcaption>{size}px</figcaption></figure>
        ))}
      </section>
    </main>
  );
}
