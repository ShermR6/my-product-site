"use client";

// Claiming an aircraft: someone in the organization saying "I have this one",
// so the others know it is covered. Shown for one person too, so an owner sees
// it before anyone joins. A claim stays through touch-and-goes. Anyone may claim; releasing someone else's claim is for
// admins. The tracker backend decides (orgs.py); this only leaves out what it
// would refuse.

import { useState } from "react";
import { UserCheck } from "lucide-react";
import { useTracker } from "../_lib/store";
import { api, errorText } from "../_lib/tracker";
import { clock, parseUtc } from "../_lib/format";
import { Btn } from "./kit";

const HOW_LONG = "A claim stays through touch-and-goes and ends about 15 minutes after a full stop, or after 3 hours.";

/** Whether to offer claiming at all: not without a plan, nor for an aircraft that is paused. */
export function claimable(t: ReturnType<typeof useTracker>, aircraftId: string | undefined): aircraftId is string {
  const aircraft = t.aircraft.find((a) => a.id === aircraftId);
  return !!aircraft && !aircraft.paused && !!t.me && t.me.license_tier !== "free";
}

/** A "Claimed by" line for an aircraft's card or sheet. */
export function ClaimRow({ aircraftId }: { aircraftId: string | undefined }) {
  const t = useTracker();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!claimable(t, aircraftId)) return null;
  const claim = t.claims.find((c) => c.aircraft_id === aircraftId);
  const admin = t.me?.org_role !== "member";

  async function run(job: () => Promise<unknown>) {
    setBusy(true); setErr("");
    try { await job(); }
    catch (e) { setErr(errorText(e)); }
    finally { await t.reloadClaims(); setBusy(false); }
  }

  return (
    <div className="fa-kv" style={{ alignItems: "center" }}>
      <span>Claimed by</span>
      <span className="fa-claim">
        {claim ? (
          <>
            <span title={`Until ${clock(parseUtc(claim.expires_at))} for now. ${HOW_LONG}`}>
              <UserCheck size={14} aria-hidden="true" style={{ verticalAlign: -2, marginRight: 6 }} />
              {claim.yours ? "You" : claim.by}
            </span>
            {(claim.yours || admin) && (
              <Btn small disabled={busy} onClick={() => run(() => api(`org/claims/${claim.id}`, { method: "DELETE" }))}>
                {busy ? "Releasing…" : "Release"}
              </Btn>
            )}
          </>
        ) : (
          <>
            <span className="fa-note">Nobody</span>
            <Btn small disabled={busy} title={`Tell everyone you have this one. ${HOW_LONG}`}
              onClick={() => run(() => api("org/claims", { method: "POST", body: { aircraft_id: aircraftId } }))}>
              {busy ? "Claiming…" : "Claim"}
            </Btn>
          </>
        )}
        {err && <span className="fa-error" role="alert" style={{ width: "100%", textAlign: "right" }}>{err}</span>}
      </span>
    </div>
  );
}
