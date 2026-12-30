"use client";

// What the team needs to know this minute: who is working, which aircraft
// somebody has, and which are on their way in with nobody on them.

import { useState } from "react";
import { useTracker } from "../_lib/store";
import { api, errorText } from "../_lib/tracker";
import { arrivingOf, clock, etaText, nm, parseUtc } from "../_lib/format";
import type { Org } from "../_lib/types";
import { Btn, Card, Tail } from "../_components/kit";
import { nextText, untilText, workingOf } from "./when";

export default function RightNow({ org, reload }: { org: Org; reload: () => Promise<void> }) {
  const t = useTracker();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  async function run(what: string, job: () => Promise<unknown>) {
    setBusy(what); setErr("");
    try { await job(); }
    catch (e) { setErr(errorText(e)); }
    finally { await Promise.all([t.reloadClaims(), reload()]); setBusy(null); }
  }

  const people = org.members.map((m) => ({ m, w: workingOf(m) }));
  const working = people.filter((p) => p.w.on);
  const next = people.filter((p) => !p.w.on && p.w.next).sort((a, b) => (a.w.next! < b.w.next! ? -1 : 1))[0];

  const arriving = arrivingOf(t.live);
  const open = arriving.filter((a) => !t.claims.some((c) => c.tail_number === a.tail_number));

  return (
    <Card title="Right now">
      <div className="org-now">
        <section aria-label="Working">
          <h3 className="org-now-head">Working</h3>
          {working.map(({ m, w }) => (
            <div key={m.id} className="org-now-row">
              <span className="org-strong org-clip">{m.you ? "You" : m.name}</span>
              {w.until && <span className="fa-note">until {untilText(w, org.timezone)}</span>}
            </div>
          ))}
          {working.length === 0 && (
            <p className="fa-note">
              Nobody right now.{" "}
              {next
                ? `${next.m.you ? "You're" : `${next.m.name} is`} next, ${nextText(next.w.next, org.timezone, t.now)}.`
                : org.role !== "member" && org.has_schedule === false ? "Add shifts to the schedule below to fill this in." : ""}
            </p>
          )}
        </section>

        <section aria-label="Claimed aircraft">
          <h3 className="org-now-head">Claimed</h3>
          {t.claims.map((c) => (
            <div key={c.id} className="org-now-row">
              <Tail>{c.tail_number}</Tail>
              <span className="fa-note org-clip" title={`Until ${clock(parseUtc(c.expires_at))}, unless released`}>{c.yours ? "You" : c.by}</span>
              {(c.yours || org.role !== "member") && (
                <Btn small className="org-end" disabled={busy !== null} aria-label={`Release ${c.tail_number}`}
                  onClick={() => run(c.id, () => api(`org/claims/${c.id}`, { method: "DELETE" }))}>
                  {busy === c.id ? "Releasing…" : "Release"}
                </Btn>
              )}
            </div>
          ))}
          {t.claims.length === 0 && <p className="fa-note">No aircraft claimed. Claim one to show the others it&apos;s covered.</p>}
        </section>

        <section aria-label="Arriving with nobody on it">
          <h3 className="org-now-head">{open.length > 0 && <span className="fa-dot live" />}Arriving, nobody on it</h3>
          {open.map((a) => {
            const id = t.aircraft.find((x) => x.tail_number === a.tail_number)?.id;
            const eta = etaText(a.distance_nm, a.velocity_kts);
            return (
              <div key={a.tail_number} className="org-now-row">
                <Tail>{a.tail_number}</Tail>
                <span className="org-live">{nm(a.distance_nm)}{eta !== "—" && ` · ${eta}`}</span>
                {id && (
                  <Btn small className="org-end" disabled={busy !== null} aria-label={`Claim ${a.tail_number}`}
                    onClick={() => run(a.tail_number, () => api("org/claims", { method: "POST", body: { aircraft_id: id } }))}>
                    {busy === a.tail_number ? "Claiming…" : "Claim"}
                  </Btn>
                )}
              </div>
            );
          })}
          {open.length === 0 && <p className="fa-note">{arriving.length > 0 ? "Everything on its way in is claimed." : "Nothing on its way in."}</p>}
        </section>
      </div>
      {err && <p className="fa-error" role="alert">{err}</p>}
    </Card>
  );
}
