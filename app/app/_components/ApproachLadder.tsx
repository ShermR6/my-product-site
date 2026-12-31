"use client";

// A flight as a row of steps: "Took off", one per alert ring, then "Landed".
// Shows which alerts have gone out and which comes next. The steps themselves
// are worked out in _lib/steps.ts.

import { Check } from "lucide-react";
import type { LadderStep } from "../_lib/steps";

export default function ApproachLadder({ steps, vertical }: { steps: LadderStep[]; vertical?: boolean }) {
  if (vertical) {
    return (
      <div>
        {steps.map((s) => (
          <div key={s.key} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0" }}>
            <Mark state={s.state} size={18} />
            <span style={{ flex: 1, fontSize: 13, color: s.state === "waiting" || s.state === "none" ? "var(--muted)" : "var(--text)" }}>
              {s.key === "landing" || s.key === "takeoff" ? s.label : s.state === "done" ? `Crossed ${s.label}` : `Crosses ${s.label}`}
            </span>
            <span className="mono" style={{ fontSize: 11.5, color: s.state === "next" ? "var(--accent)" : "var(--faint)" }}>
              {s.note.replace(/^Sent /, "").replace(/^Next · /, "")}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={`fa-ladder${steps.length > 5 ? " many" : ""}`}>
      {steps.map((s, i) => (
        <LadderPiece key={s.key} step={s} prev={steps[i - 1]} first={i === 0} />
      ))}
    </div>
  );
}

function LadderPiece({ step, prev, first }: { step: LadderStep; prev?: LadderStep; first: boolean }) {
  const line = step.state === "done" ? "done" : step.state === "next" && prev?.state === "done" ? "active" : "";
  return (
    <>
      {!first && <div className={`fa-ladder-line ${line}`} />}
      <div className="fa-ladder-step">
        <Mark state={step.state} />
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: step.state === "waiting" || step.state === "none" ? "var(--muted)" : "var(--text)" }}>{step.label}</div>
          <div className="mono" style={{ fontSize: 11, color: step.state === "next" ? "var(--accent)" : "var(--faint)" }}>{step.note}</div>
        </div>
      </div>
    </>
  );
}

function Mark({ state, size = 22 }: { state: LadderStep["state"]; size?: number }) {
  return (
    <span className={`fa-ladder-mark ${state === "done" ? "done" : state === "next" ? "next" : ""}`} style={{ width: size, height: size }}>
      {state === "done" && <Check size={size - 9} strokeWidth={3} aria-hidden="true" />}
    </span>
  );
}
