"use client";

// Accepting an invite to an organization. The app's frame leaves this page
// alone (no plan check, no preview lock): an invite can be taken by someone
// with no plan, or one that has ended.

import { useCallback, useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ApiError, api, errorText } from "../_lib/tracker";
import type { OrgRole } from "../_lib/types";
import { Btn } from "../_components/kit";

type Look = { org_name: string; role: OrgRole; problem: string | null; own_aircraft: number };

export default function JoinPage() {
  const token = useSearchParams().get("token") ?? "";
  const [look, setLook] = useState<Look | null>(null);
  const [err, setErr] = useState(token ? "" : "This link is incomplete. Open it again from the email.");
  const [busy, setBusy] = useState(false);
  // Something went wrong on our side: the invite itself may be fine.
  const [hiccup, setHiccup] = useState(false);

  const open = useCallback(async () => {
    if (!token) return;
    for (let tries = 1; ; tries++) {
      try {
        setLook(await api<Look>(`org/join?token=${encodeURIComponent(token)}`));
        return;
      } catch (e) {
        const ours = !(e instanceof ApiError) || e.status === 0 || e.status >= 500;
        if (ours && tries < 3) { await new Promise((r) => setTimeout(r, tries * 1000)); continue; }
        setHiccup(ours); setErr(errorText(e));
        return;
      }
    }
  }, [token]);
  useEffect(() => { open(); }, [open]);

  async function accept() {
    setBusy(true); setErr("");
    try {
      await api("org/join", { method: "POST", body: { token } });
      // A full load: everything on screen now belongs to another account.
      window.location.href = "/app/organization?joined=1";
    } catch (e) {
      setErr(errorText(e)); setBusy(false);
    }
  }

  const here = `/join?token=${encodeURIComponent(token)}`;

  return (
    <div className="fa-page" style={{ maxWidth: 520, paddingTop: 72 }}>
      <section className="fa-card" style={{ padding: 28 }}>
        {look ? (
          <>
            <h1 className="fa-title" style={{ fontSize: 26 }}>Join {look.org_name}</h1>
            {look.problem ? (
              <>
                <p className="fa-sub">{look.problem}</p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 22 }}>
                  <Btn onClick={() => signOut({ callbackUrl: here })}>Sign in as someone else</Btn>
                  <Link className="fa-btn" href="/app/organization">Open Organization</Link>
                </div>
              </>
            ) : (
              <>
                <p className="fa-sub">
                  {look.role === "admin"
                    ? "As an admin you can change its aircraft, airport, alerts and channels, and invite people."
                    : "You'll see its aircraft, live map and alert history, and choose which alerts reach your own phone and email."}
                </p>
                {look.own_aircraft > 0 && (
                  <p className="fa-note" style={{ marginTop: 14 }}>
                    Your own account has {look.own_aircraft} aircraft. It stays saved and keeps alerting, but you won&apos;t see it while you are in {look.org_name}. Leave at any time to go back to it.
                  </p>
                )}
                <div style={{ marginTop: 22 }}>
                  <Btn variant="primary" disabled={busy} onClick={accept}>{busy ? "Joining…" : `Join ${look.org_name}`}</Btn>
                </div>
              </>
            )}
          </>
        ) : (
          <h1 className="fa-title" style={{ fontSize: 26 }}>{!err ? "Opening your invite…" : hiccup ? "Your invite didn't open" : "This invite can't be used"}</h1>
        )}
        {err && <p className="fa-error" role="alert" style={{ marginTop: 14 }}>{err}</p>}
        {err && !look && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 18 }}>
            {hiccup && <Btn variant="primary" onClick={() => { setErr(""); setHiccup(false); open(); }}>Try again</Btn>}
            <Link className="fa-btn" href="/app">Open FinalPing</Link>
          </div>
        )}
      </section>
    </div>
  );
}
