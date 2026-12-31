"use client";

// A phone number and the proof that it is theirs: type it, get a 6-digit code
// by text, type that in. Used for someone's own alerts (Organization) and for
// the shared SMS channel (Integrations). The tracker sends the code, checks
// it, and moves the alerts to the number itself; until then the number saved
// before stays in use. Nothing is ever texted to a number that isn't verified.

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { api, ApiError, errorText } from "../_lib/tracker";
import { Btn } from "./kit";

type Sent = { verified: boolean; resend_in?: number };

function problemOf(e: unknown): string {
  // The website can be a few minutes ahead of the tracker.
  if (e instanceof ApiError && (e.status === 404 || e.status === 405)) return "This isn't ready yet. Try again in a few minutes.";
  return errorText(e);
}

export default function PhoneVerify({ at, phone, verified, onVerified, children }: {
  /** Whose number: the tracker path its /phone/code and /phone/verify are under. */
  at: "org/my-alerts" | "integrations";
  /** The number saved now, if any, and whether it is verified. */
  phone: string | null;
  verified: boolean;
  /** Alerts go to the new number from now on: read the settings again. */
  onVerified: () => Promise<void>;
  /** Shown next to a verified number. */
  children?: React.ReactNode;
}) {
  const [step, setStep] = useState<"saved" | "number" | "code">("saved");
  const [number, setNumber] = useState(verified ? "" : phone ?? "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"send" | "check" | null>(null);
  const [err, setErr] = useState("");
  const [wait, setWait] = useState(0);
  const codeBox = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const id = window.setTimeout(() => setWait((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [wait]);

  const has = !!phone && verified;

  async function done() {
    await onVerified();
    setStep("saved"); setCode(""); setNumber(""); setWait(0);
  }

  async function send() {
    if (!number.trim()) { setErr("Enter your mobile number."); return; }
    setBusy("send"); setErr("");
    try {
      const r = await api<Sent>(`${at}/phone/code`, { method: "POST", body: { phone: number } });
      if (r.verified) { await done(); return; }       // they proved this one before
      setCode(""); setStep("code"); setWait(r.resend_in ?? 60);
      codeBox.current?.focus();
    } catch (e) { setErr(problemOf(e)); }
    finally { setBusy(null); }
  }

  async function check() {
    if (code.length !== 6) { setErr("Enter the 6 digits from the text."); return; }
    setBusy("check"); setErr("");
    try {
      await api(`${at}/phone/verify`, { method: "POST", body: { phone: number, code } });
      await done();
    } catch (e) {
      setErr(problemOf(e));
      codeBox.current?.select();
    } finally { setBusy(null); }
  }

  if (has && step === "saved") {
    return (
      <div className="fa-phone">
        <div className="fa-phone-row">
          <span className="mono fa-phone-number">{phone}</span>
          <span className="fa-pilltag"><Check size={13} strokeWidth={3} aria-hidden="true" />Verified</span>
        </div>
        <div className="fa-phone-row">
          {children}
          <Btn small onClick={() => { setNumber(""); setErr(""); setStep("number"); }}>Change number</Btn>
        </div>
      </div>
    );
  }

  if (step === "code") {
    return (
      <form className="fa-phone" onSubmit={(e) => { e.preventDefault(); check(); }}>
        <p className="fa-note" role="status">We texted a code to {number}. It works for 10 minutes.</p>
        <div className="fa-phone-row">
          <input
            ref={codeBox} className="fa-input mono fa-phone-code" type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus
            aria-label="6-digit code" aria-invalid={!!err} placeholder="123456" value={code}
            onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setErr(""); }}
          />
          <Btn square type="submit" variant="primary" style={{ height: 40 }} disabled={busy !== null || code.length !== 6}>{busy === "check" ? "Checking…" : "Verify"}</Btn>
        </div>
        {err && <p className="fa-error" role="alert">{err}</p>}
        <div className="fa-phone-row">
          <Btn small disabled={busy !== null || wait > 0} onClick={send}>{busy === "send" ? "Sending…" : wait > 0 ? `Send again in ${wait} s` : "Send again"}</Btn>
          <Btn small disabled={busy !== null} onClick={() => { setErr(""); setStep("number"); }}>Different number</Btn>
        </div>
      </form>
    );
  }

  return (
    <form className="fa-phone" onSubmit={(e) => { e.preventDefault(); send(); }}>
      {phone && !verified && (
        <p className="fa-note" role="status"><b style={{ color: "var(--warn)" }}>Not verified.</b> Nothing is texted to this number until you enter a code we send to it.</p>
      )}
      {has && <p className="fa-note">Texts keep going to {phone} until the new number is verified.</p>}
      <div className="fa-phone-row">
        <input
          className="fa-input" type="tel" autoComplete="tel" autoFocus={step === "number" || at === "integrations"} aria-label="Mobile number" aria-invalid={!!err} placeholder="+19405551234"
          value={number} onChange={(e) => { setNumber(e.target.value); setErr(""); }}
        />
        <Btn square type="submit" variant="primary" style={{ height: 40 }} disabled={busy !== null || !number.trim()}>{busy === "send" ? "Sending…" : "Send code"}</Btn>
      </div>
      {err && <p className="fa-error" role="alert">{err}</p>}
      {has && <div className="fa-phone-row"><Btn small disabled={busy !== null} onClick={() => { setErr(""); setStep("saved"); }}>Keep the old number</Btn></div>}
      <p className="fa-note">
        Include the country code, like +1 for the US. By verifying you agree to get alert texts from FinalPing at this number. How many depends on the flying. Message and data rates may apply. Reply STOP to end them, HELP for help.
      </p>
    </form>
  );
}
