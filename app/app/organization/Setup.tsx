"use client";

// Getting an organization going: five steps, gone once they are done or the
// person hides them (remembered in this browser). For the owner and admins.

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { useTracker } from "../_lib/store";
import type { Org } from "../_lib/types";
import { Btn, Card } from "../_components/kit";
import { goTo } from "./when";

function hiddenKey(org: Org): string {
  return `fp-org-setup-hidden:${org.members.find((m) => m.role === "owner")?.id ?? ""}`;
}

export default function Setup({ org, onRename }: { org: Org; onRename: () => void }) {
  const t = useTracker();
  const [hidden, setHidden] = useState(() => {
    try { return window.localStorage.getItem(hiddenKey(org)) === "1"; } catch { return false; }
  });
  // An older tracker does not say what is set up yet.
  if (hidden || !t.loaded || org.role === "member" || org.named === undefined) return null;

  const me = org.members.find((m) => m.you);
  const steps = [
    { title: "Name it", why: "Shown to your team and in invite emails.", done: org.named, act: <Btn small onClick={onRename}>Name</Btn> },
    // A plan for one person has nobody to invite.
    ...(org.member_limit === 1 ? [] : [{
      title: "Invite someone", why: "They see the same map, and can claim aircraft.",
      done: org.members.length > 1 || org.invites.length > 0, act: <Btn small onClick={() => goTo("org-invite", true)}>Invite</Btn>,
    }]),
    { title: "Fill in the schedule", why: "So everyone knows who is working.", done: !!org.has_schedule, act: <Btn small onClick={() => goTo("org-schedule")}>Add shifts</Btn> },
    { title: "Choose your own alerts", why: "Sent to your phone or email.", done: !!me && (me.email_on || me.sms_on), act: <Btn small onClick={() => goTo("org-my-alerts")}>Choose</Btn> },
    { title: "Connect a channel", why: "Discord, Slack or another everyone shares.", done: t.integrations.some((i) => i.enabled && i.verified !== false), act: <Link className="fa-btn small" href="/app/integrations">Connect</Link> },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;

  return (
    <Card title="Get set up" note={`${done} of ${steps.length} done`}>
      <ul className="org-steps">
        {steps.map((s) => (
          <li key={s.title} className="org-step">
            <span className={`org-tick${s.done ? " done" : ""}`}>{s.done && <Check size={13} strokeWidth={3} aria-label="Done" />}</span>
            <span className="org-step-text">
              <span className={s.done ? "org-step-done" : "org-strong"}>{s.title}</span>
              {!s.done && <span className="fa-note">{s.why}</span>}
            </span>
            {!s.done && s.act}
          </li>
        ))}
      </ul>
      <div className="org-foot">
        <button className="fa-link" onClick={() => {
          setHidden(true);
          try { window.localStorage.setItem(hiddenKey(org), "1"); } catch { /* hidden until the page is opened again */ }
        }}>Hide this</button>
      </div>
    </Card>
  );
}
