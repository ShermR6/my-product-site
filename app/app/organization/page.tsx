"use client";

// Organization: what the team is doing right now, its working hours, the
// people who share this account, and the alerts each of them gets on their own
// phone and email. Channels shared by everyone (Discord, Slack...) are on Integrations. The tracker backend decides who may do what
// (orgs.py); this page only leaves out what it would refuse.

import "./org.css";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Copy, Pencil, UserPlus } from "lucide-react";
import { useTracker } from "../_lib/store";
import { api, errorText } from "../_lib/tracker";
import { eventLabel } from "../_lib/format";
import { alertOff, accountAlerts } from "../_lib/steps";
import type { MyAlerts, Org, OrgInvite, OrgMember, OrgRole, SentInvite } from "../_lib/types";
import { Btn, Card, Empty, Field, Modal, PageHead, Toggle } from "../_components/kit";
import PhoneVerify from "../_components/PhoneVerify";
import Activity from "./Activity";
import RightNow from "./RightNow";
import Schedule from "./Schedule";
import Setup from "./Setup";
import { dateText, goTo, nextText, untilText, workingOf } from "./when";

/** How often the page reads the organization and its activity again by itself. */
const REFRESH_MS = 60_000;

const ROLE: Record<OrgRole, string> = { owner: "Owner", admin: "Admin", member: "Member" };

export default function OrganizationPage() {
  const t = useTracker();
  const [org, setOrg] = useState<Org | null>(null);
  const [err, setErr] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const welcome = useSearchParams().has("joined");

  // Goes up with every reload, so the activity list is read again too.
  const [rev, setRev] = useState(0);

  const load = useCallback(
    () => api<Org>("org").then((o) => { setOrg(o); setErr(""); }).catch((e) => setErr(errorText(e))).finally(() => setRev((n) => n + 1)),
    []
  );
  useEffect(() => {
    load();
    // A refresh that fails leaves the page as it was; the next one is a minute away.
    const id = window.setInterval(() => {
      if (document.hidden) return;
      api<Org>("org").then((o) => { setOrg(o); setErr(""); }).catch(() => {}).finally(() => setRev((n) => n + 1));
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [load]);

  if (!org) {
    return (
      <div className="fa-page">
        <PageHead title="Organization" />
        <Card><Empty title={err ? "Can't load your organization" : "Loading…"}>{err && <><p>{err}</p><div style={{ marginTop: 14 }}><Btn onClick={load}>Try again</Btn></div></>}</Empty></Card>
      </div>
    );
  }

  const manages = org.role !== "member";
  const people = org.members.length === 1 ? "1 person" : `${org.members.length} people`;

  return (
    <div className="fa-page">
      <PageHead
        title={org.name}
        sub={manages
          ? `${people}. Everyone here shares the same aircraft, map and alert history.`
          : `${people}. Admins look after the aircraft and channels. The alerts on your own phone and email are yours to choose.`}
      >
        {manages && <Btn onClick={() => setRenaming(true)}><Pencil size={14} aria-hidden="true" />Rename</Btn>}
        {org.role !== "owner" && <Btn onClick={() => setLeaving(true)}>Leave</Btn>}
      </PageHead>

      {err && <div className="fa-banner bad" role="alert">{err}</div>}
      {welcome && org.role !== "owner" && (
        <div className="fa-banner" role="status"><span>You&apos;re in. Choose below which alerts reach your own phone and email.</span></div>
      )}

      <div className="org-top">
        <Setup org={org} onRename={() => setRenaming(true)} />
        <RightNow org={org} reload={load} />
        <div id="org-schedule" className="org-anchor"><Schedule org={org} reload={load} /></div>
      </div>

      <div className="fa-split">
        <div className="fa-stack">
          <People org={org} reload={load} />
          {manages && <div id="org-invite" className="org-anchor"><Invites org={org} reload={load} /></div>}
          <Activity rev={rev} />
        </div>
        <div className="fa-stack">
          <Duty org={org} reload={load} />
          <div id="org-my-alerts" className="org-anchor"><OwnAlerts onSaved={load} /></div>
        </div>
      </div>

      {renaming && <Rename name={org.name} onClose={() => setRenaming(false)} onDone={() => { setRenaming(false); load(); t.reload(); }} />}
      {leaving && (
        <Confirm
          title={`Leave ${org.name}?`} action="Leave" doing="Leaving…" onClose={() => setLeaving(false)}
          run={async () => { await api("org/leave", { method: "POST" }); window.location.href = "/app"; }}
        >
          You&apos;ll stop getting its alerts and go back to your own account. To come back you need a new invite.
        </Confirm>
      )}
    </div>
  );
}

function Confirm({ title, action, doing, run, onClose, children }: {
  title: string; action: string; doing: string; run: () => Promise<void>; onClose: () => void; children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Modal title={title} sub={children} onClose={onClose}>
      {err && <p className="fa-error" role="alert">{err}</p>}
      <div className="fa-modal-actions">
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn variant="danger" disabled={busy} onClick={async () => {
          setBusy(true); setErr("");
          try { await run(); } catch (e) { setErr(errorText(e)); setBusy(false); }
        }}>{busy ? doing : action}</Btn>
      </div>
    </Modal>
  );
}

function Rename({ name, onClose, onDone }: { name: string; onClose: () => void; onDone: () => void }) {
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Modal title="Rename organization" onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr("");
        try { await api("org", { method: "PUT", body: { name: value } }); onDone(); }
        catch (x) { setErr(errorText(x)); setBusy(false); }
      }}>
        <Field label="Name" hint="Shown to its people and in invite emails.">
          <input className="fa-input" autoFocus maxLength={60} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Your flight school" />
        </Field>
        {err && <p className="fa-error" role="alert">{err}</p>}
        <div className="fa-modal-actions">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="primary" disabled={busy || !value.trim()}>{busy ? "Saving…" : "Save"}</Btn>
        </div>
      </form>
    </Modal>
  );
}

function People({ org, reload }: { org: Org; reload: () => Promise<void> }) {
  const t = useTracker();
  const [removing, setRemoving] = useState<OrgMember | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  async function setRole(m: OrgMember, role: string) {
    setBusy(m.id); setErr("");
    try { await api(`org/members/${m.id}`, { method: "PUT", body: { role } }); await reload(); }
    catch (e) { setErr(errorText(e)); }
    finally { setBusy(null); }
  }

  return (
    <Card title="People" note={org.member_limit == null ? undefined : `${org.members.length} of ${org.member_limit} on your plan`}>
      {org.members.map((m) => {
        // The owner runs the admins; an admin runs the members.
        const removable = !m.you && m.role !== "owner" && (org.role === "owner" || (org.role === "admin" && m.role === "member"));
        const w = workingOf(m);
        // A claim carries the name only: with two people of one name, it is nobody's here.
        const alone = org.members.filter((x) => x.name === m.name).length === 1;
        const has = t.claims.filter((c) => (m.you ? c.yours : !c.yours && alone && c.by === m.name)).map((c) => c.tail_number);
        const ways = [m.email_on && "email", m.sms_on && "text"].filter(Boolean).join(" and ");
        const state = w.on ? `Working${w.until ? ` until ${untilText(w, org.timezone)}` : ""}` : w.next ? `Off, next ${nextText(w.next, org.timezone, t.now)}` : "Off";
        return (
          <div key={m.id} className="fa-person">
            <span className="fa-person-mark" aria-hidden="true">{initials(m.name)}</span>
            <div className="fa-person-who">
              <div style={{ fontSize: 14, fontWeight: 600 }}>{m.name}{m.you && <span className="fa-note" style={{ fontWeight: 400 }}> (you)</span>}</div>
              <div className="fa-note">{m.email}</div>
              <div className="org-person-more">
                <span className={`org-person-state${w.on ? " on" : ""}`}><span className={`fa-dot${w.on ? "" : " hollow"}`} aria-hidden="true" />{state}</span>
                {has.length > 0 && <> · Has {has.join(", ")}</>}
              </div>
              <div className="org-person-more">
                {[ways ? `Own alerts by ${ways}` : m.you ? "No alerts of your own" : "No alerts of their own", m.joined_at && `Joined ${dateText(m.joined_at)}`].filter(Boolean).join(" · ")}
              </div>
            </div>
            {org.role === "owner" && m.role !== "owner" ? (
              <select className="fa-input fa-person-role" aria-label={`What ${m.name} can do`} disabled={busy === m.id} value={m.role} onChange={(e) => setRole(m, e.target.value)}>
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
            ) : <span className="fa-pilltag dim">{ROLE[m.role]}</span>}
            {removable && <Btn small onClick={() => setRemoving(m)} aria-label={`Remove ${m.name}`}>Remove</Btn>}
          </div>
        );
      })}
      {err && <p className="fa-error" role="alert">{err}</p>}
      {org.role !== "member" && (
        <p className="fa-note" style={{ paddingTop: 12, borderTop: "1px solid #1E1E1E" }}>
          Admins can change aircraft, the airport, alerts and channels, and invite members. Members can see all of it and choose their own alerts. Billing is the owner&apos;s.
        </p>
      )}
      {removing && (
        <Confirm
          title={`Remove ${removing.name}?`} action="Remove" doing="Removing…" onClose={() => setRemoving(null)}
          run={async () => { await api(`org/members/${removing.id}`, { method: "DELETE" }); setRemoving(null); await reload(); }}
        >
          They lose access straight away and get no more alerts.
        </Confirm>
      )}
    </Card>
  );
}

/** Going on and off duty by hand, on top of the schedule, and whether people's own alerts wait for it. */
function Duty({ org, reload }: { org: Org; reload: () => Promise<void> }) {
  const t = useTracker();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const me = org.members.find((m) => m.you);
  const mine = me ? workingOf(me) : null;
  const working = org.members.filter((m) => workingOf(m).on);

  async function run(what: string, job: () => Promise<unknown>) {
    setBusy(what); setErr("");
    try { await job(); await reload(); }
    catch (e) { setErr(errorText(e)); }
    finally { setBusy(null); }
  }

  const why = !mine?.on
    ? `${mine?.next ? `Your next shift starts ${nextText(mine.next, org.timezone, t.now)}. ` : ""}Switching on lasts 12 hours.`
    : mine.why === "shift"
      ? `You're on the schedule until ${untilText(mine, org.timezone)}. Switch off to finish early.`
      : `Until ${untilText(mine, org.timezone)}, then it switches off by itself.`;

  return (
    <Card title="On duty" note={working.length ? working.map((m) => (m.you ? "You" : m.name)).join(", ") : "Nobody right now"}>
      <div className="fa-own" style={{ borderTop: 0, paddingTop: 0 }}>
        <div className="fa-own-head">
          <span>
            <span style={{ fontSize: 14, fontWeight: 600, display: "block" }}>I&apos;m on duty</span>
            <span className="fa-note">{why}</span>
          </span>
          <Toggle label="I'm on duty" on={!!mine?.on} disabled={busy !== null}
            onChange={(v) => run("me", () => api("org/my-duty", { method: "PUT", body: { on: v } }))} />
        </div>
      </div>
      <div className="fa-own">
        <div className="fa-own-head">
          <span>
            <span style={{ fontSize: 14, fontWeight: 600, display: "block" }}>Only people on duty get their own alerts</span>
            <span className="fa-note">
              {org.duty_only
                ? "On duty means in their scheduled hours, or switched on here. When nobody is, only the shared channels get alerts. An emergency squawk still goes to everyone."
                : "Off: everyone's own alerts arrive whether they're working or not. Switch on to follow the schedule."}
            </span>
          </span>
          <Toggle label="Only people on duty get their own alerts" on={org.duty_only} disabled={org.role === "member" || busy !== null}
            onChange={(v) => run("org", () => api("org", { method: "PUT", body: { duty_only: v } }))} />
        </div>
      </div>
      {org.members.length === 1 ? (
        <p className="fa-note" style={{ marginTop: 12 }}>
          It&apos;s just you so far. Invite your team to use this, and everyone sees who is working.{" "}
          {org.role !== "member" && org.member_limit !== 1 && <button className="fa-link" onClick={() => goTo("org-invite", true)}>Invite someone</button>}
        </p>
      ) : (
        <p className="fa-note" style={{ marginTop: 12 }}>
          By text: reply DUTY ON, DUTY OFF or WHOSON to any FinalPing alert text. ACK answers the alert, CLAIM says you have that aircraft.
        </p>
      )}
      {err && <p className="fa-error" role="alert">{err}</p>}
    </Card>
  );
}

function initials(name: string): string {
  return name.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("") || "?";
}

function Invites({ org, reload }: { org: Org; reload: () => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState<SentInvite | null>(null);
  const full = org.member_limit != null && org.members.length + org.invites.length >= org.member_limit;

  async function run(what: string, job: () => Promise<SentInvite | null>) {
    setBusy(what); setErr(""); setSent(null);
    try { setSent(await job()); await reload(); return true; }
    catch (e) { setErr(errorText(e)); return false; }
    finally { setBusy(null); }
  }
  async function cancel(i: OrgInvite) {
    await run(i.id, async () => { await api(`org/invites/${i.id}`, { method: "DELETE" }); return null; });
  }

  return (
    <Card title="Invite someone">
      {full ? (
        <p className="fa-note">
          Your plan covers {org.member_limit === 1 ? "one person" : `${org.member_limit} people`}.
          {" "}<a href="/pricing" style={{ fontWeight: 600, textDecoration: "underline" }}>The Organization plan</a> has no limit.
        </p>
      ) : (
        <form className="fa-invite-form" onSubmit={async (e) => {
          e.preventDefault();
          if (await run("new", () => api<SentInvite>("org/invites", { method: "POST", body: { email, role } }))) setEmail("");
        }}>
          <input className="fa-input" type="email" required aria-label="Their email address" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <select className="fa-input" aria-label="What they can do" value={role} onChange={(e) => setRole(e.target.value)} disabled={org.role !== "owner"}>
            <option value="member">Member</option>
            {org.role === "owner" && <option value="admin">Admin</option>}
          </select>
          <Btn type="submit" variant="primary" disabled={busy !== null}><UserPlus size={15} aria-hidden="true" />{busy === "new" ? "Sending…" : "Send invite"}</Btn>
        </form>
      )}
      {err && <p className="fa-error" role="alert">{err}</p>}
      {sent && <SentNote sent={sent} />}
      {org.invites.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <div className="fa-note" style={{ paddingBottom: 8 }}>Waiting for an answer</div>
          {org.invites.map((i) => (
            <div key={i.id} className="fa-person">
              <div className="fa-person-who">
                <div style={{ fontSize: 14 }}>{i.email}</div>
                <div className="fa-note">{ROLE[i.role]} · link works until {day(i.expires_at)}</div>
              </div>
              {(org.role === "owner" || i.role === "member") && (
                <>
                  <Btn small disabled={busy !== null} onClick={() => run(i.id, () => api<SentInvite>(`org/invites/${i.id}/resend`, { method: "POST" }))}>Send again</Btn>
                  <Btn small disabled={busy !== null} onClick={() => cancel(i)}>Cancel</Btn>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function day(iso: string): string {
  const d = new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

function SentNote({ sent }: { sent: SentInvite }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={`fa-banner${sent.emailed ? "" : " warn"}`} role="status" style={{ marginTop: 14, marginBottom: 0, flexWrap: "wrap" }}>
      <span style={{ flex: 1, minWidth: 180 }}>
        {sent.emailed ? `Invite sent to ${sent.email}.` : `The email to ${sent.email} didn't go out. Send them the link yourself.`}
      </span>
      <Btn small onClick={async () => {
        try { await navigator.clipboard.writeText(sent.link); setCopied(true); }
        catch { window.prompt("Copy this link", sent.link); }
      }}><Copy size={13} aria-hidden="true" />{copied ? "Copied" : "Copy link"}</Btn>
    </div>
  );
}

function OwnAlerts({ onSaved }: { onSaved: () => Promise<void> }) {
  const t = useTracker();
  const [saved, setSaved] = useState<MyAlerts | null>(null);
  const [draft, setDraft] = useState<MyAlerts | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  // Texts were switched on, but there is no verified number for them yet.
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api<MyAlerts>("org/my-alerts").then((p) => { setSaved(p); setDraft(p); }).catch((e) => setNote({ ok: false, text: errorText(e) }));
  }, []);

  // Every alert there is. One switched off on the Alerts page reaches nobody, so it is no choice here.
  const all = accountAlerts(t);
  const events = all.filter((x) => !alertOff(x, t));
  const offForAll = all.filter((x) => alertOff(x, t)).map((x) => eventLabel(x).replace("Crossed ", ""));

  if (!draft || !saved) return <Card title="My alerts">{note ? <p className="fa-error" role="alert">{note.text}</p> : <p className="fa-note">Loading…</p>}</Card>;

  const set = (change: Partial<MyAlerts>) => { setDraft({ ...draft, ...change }); setNote(null); };
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const toggled = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const picked = draft.aircraft_ids ?? t.aircraft.map((a) => a.id);
  const verified = !!draft.phone && draft.phone_verified !== false;
  const texts = draft.sms_on || adding;

  async function save() {
    setBusy(true); setNote(null);
    try {
      // The number is not among them: verifying it is what saves it.
      const { email, email_on, sms_on, muted, aircraft_ids, off_types } = draft!;
      const p = await api<MyAlerts>("org/my-alerts", { method: "PUT", body: { email, email_on, sms_on, muted, aircraft_ids, off_types } });
      setSaved(p); setDraft(p); setNote({ ok: true, text: "Saved." });
      onSaved();
    } catch (e) { setNote({ ok: false, text: errorText(e) }); }
    finally { setBusy(false); }
  }
  function switchTexts(on: boolean) {
    setNote(null);
    setAdding(on && !verified);
    setDraft({ ...draft!, sms_on: on && (verified || saved!.sms_on) });
  }
  /** The tracker has switched texts on for the new number. Other changes not saved yet stay as they are. */
  async function phoneVerified() {
    try {
      const p = await api<MyAlerts>("org/my-alerts");
      setSaved(p);
      setDraft((d) => ({ ...(d ?? p), phone: p.phone, phone_verified: p.phone_verified, sms_on: p.sms_on }));
      setAdding(false);
      setNote({ ok: true, text: "Number verified. Your alert texts go there now." });
      onSaved();
    } catch (e) { setNote({ ok: false, text: errorText(e) }); }
  }
  async function test(channel: "email" | "sms") {
    setTesting(channel); setNote(null);
    try {
      await api("org/my-alerts/test", { method: "POST", body: { channel } });
      setNote({ ok: true, text: channel === "sms" ? "Test text sent." : "Test email sent." });
    } catch (e) { setNote({ ok: false, text: errorText(e) }); }
    finally { setTesting(null); }
  }

  return (
    <Card title="My alerts">
      <p className="fa-note" style={{ paddingBottom: 14 }}>Sent only to you, on top of the channels everyone shares.</p>

      <div className="fa-own">
        <div className="fa-own-head">
          <span style={{ fontSize: 14, fontWeight: 600 }}>Email</span>
          <Toggle label="Alerts to my email" on={draft.email_on} disabled={!draft.channels.includes("email") && !draft.email_on} onChange={(v) => set({ email_on: v })} />
        </div>
        {draft.email_on && (
          <div className="fa-own-to">
            <input className="fa-input" type="email" aria-label="My email address for alerts" value={draft.email} onChange={(e) => set({ email: e.target.value })} />
            <Btn square style={{ height: 40 }} disabled={testing !== null || dirty || !draft.email} title={dirty ? "Save first" : undefined} onClick={() => test("email")}>{testing === "email" ? "Sending…" : "Test"}</Btn>
          </div>
        )}
      </div>

      <div className="fa-own">
        <div className="fa-own-head">
          <span style={{ fontSize: 14, fontWeight: 600 }}>Text messages</span>
          <Toggle label="Alerts to my phone" on={texts} disabled={!draft.channels.includes("sms") && !texts} onChange={switchTexts} />
        </div>
        {!draft.channels.includes("sms") && <p className="fa-note" style={{ marginTop: 6 }}>This plan doesn&apos;t include texts.</p>}
        {texts && (
          <PhoneVerify at="org/my-alerts" phone={draft.phone} verified={verified} onVerified={phoneVerified}>
            <Btn small disabled={testing !== null || dirty} title={dirty ? "Save first" : undefined} onClick={() => test("sms")}>{testing === "sms" ? "Sending…" : "Test"}</Btn>
          </PhoneVerify>
        )}
      </div>

      <div className="fa-own">
        <div className="fa-own-head">
          <span style={{ fontSize: 14, fontWeight: 600 }}>Aircraft</span>
          {t.aircraft.length > 0 && (
            <span className="fa-seg" role="group" aria-label="Which aircraft">
              <button aria-pressed={draft.aircraft_ids === null} onClick={() => set({ aircraft_ids: null })}>All</button>
              <button aria-pressed={draft.aircraft_ids !== null} onClick={() => set({ aircraft_ids: picked })}>Choose</button>
            </span>
          )}
        </div>
        {draft.aircraft_ids !== null && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            {t.aircraft.map((a) => (
              <button key={a.id} className="fa-chip selectable mono" aria-pressed={picked.includes(a.id)} onClick={() => set({ aircraft_ids: toggled(picked, a.id) })}>{a.tail_number}</button>
            ))}
            {picked.length === 0 && <p className="fa-note" style={{ width: "100%" }}>None picked, so nothing will reach you.</p>}
          </div>
        )}
      </div>

      <div className="fa-own">
        <span style={{ fontSize: 14, fontWeight: 600 }}>Events</span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
          {events.map((x) => (
            <button key={x} className="fa-chip selectable" aria-pressed={!draft.off_types.includes(x)} onClick={() => set({ off_types: toggled(draft.off_types, x) })}>{eventLabel(x).replace("Crossed ", "")}</button>
          ))}
        </div>
        {offForAll.length > 0 && <p className="fa-note" style={{ marginTop: 10 }}>Off for everyone on the Alerts page: {offForAll.join(", ")}.</p>}
      </div>

      <div className="fa-own">
        <div className="fa-own-head">
          <span>
            <span style={{ fontSize: 14, fontWeight: 600, display: "block" }}>Mute</span>
            <span className="fa-note">Stop all of them, and keep these choices.</span>
          </span>
          <Toggle label="Mute my alerts" on={draft.muted} onChange={(v) => set({ muted: v })} />
        </div>
      </div>

      {note && <p className={note.ok ? "fa-ok" : "fa-error"} role={note.ok ? "status" : "alert"}>{note.text}</p>}
      <div className="fa-modal-actions" style={{ marginTop: 14 }}>
        {dirty && <Btn onClick={() => { setDraft(saved); setNote(null); }}>Undo</Btn>}
        <Btn variant="primary" disabled={busy || !dirty} onClick={save}>{busy ? "Saving…" : "Save"}</Btn>
      </div>
    </Card>
  );
}
