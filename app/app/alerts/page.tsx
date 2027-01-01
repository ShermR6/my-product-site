"use client";

// Alerts: which alerts exist, which channel each goes to, quiet hours, and the wording.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useTracker } from "../_lib/store";
import { api, errorText } from "../_lib/tracker";
import { Plus, X } from "lucide-react";
import { airportRings, channelLabel, planOf, ringKey } from "../_lib/format";
import { deviceZone, quietChange, quietNote, quietView, quietWhose, type QuietView } from "../_lib/quietHours";
import { alertOff, ownOnlyRings, ringsOn } from "../_lib/steps";
import type { AlertSetting, Routing } from "../_lib/types";
import { Btn, Card, PageHead, Toggle } from "../_components/kit";
import ChannelIcon from "../_components/ChannelIcon";
import AirportSearch from "../_components/AirportSearch";
import MessageEditor, { EMERGENCY_FIELD_KEYS, EMERGENCY_FIELDS, MESSAGE_FIELD_KEYS } from "../_components/MessageEditor";
import { RING_MAX, RING_MIN } from "../_components/RingEditor";

type EventRow = { type: string; label: string; hint: string; ring?: number };

/** The wording the tracker uses when no custom message is saved. Keep in step with tracker.get_default_template. */
function defaultTemplate(type: string): string {
  if (type === "landing") return "✅ **{tail_number}** has landed at **{airport}** – {runway}";
  if (type === "takeoff") return "🛫 **{tail_number}** – takeoff from **{airport}** – {runway}\nAlt {altitude}ft MSL, {speed}kts";
  if (type === "emergency") return "**{tail_number}** is squawking {code} ({meaning}).\n{where}";
  return `**{tail_number}** – **${type}** from **{airport}**\nETA ~{eta}min, Alt {altitude}ft MSL, {speed}kts`;
}

function unknownVariables(template: string, type: string): string[] {
  const known = type === "emergency" ? EMERGENCY_FIELD_KEYS : MESSAGE_FIELD_KEYS;
  const bad: string[] = [];
  for (const m of template.matchAll(/\{([^{}]*)\}/g)) if (!known.has(m[1])) bad.push(`{${m[1]}}`);
  const stripped = template.replace(/\{[^{}]*\}/g, "");
  if (/[{}]/.test(stripped)) bad.push("a stray { or }");
  return [...new Set(bad)];
}

function fill(template: string, sample: Record<string, string>): string {
  return template.replace(/\{([^{}]*)\}/g, (whole, k: string) => sample[k] ?? whole);
}

/** Discord-style **bold** as real bold, for the preview only. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) => (p.startsWith("**") && p.endsWith("**") && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>))}
    </>
  );
}

export default function AlertsPage() {
  const t = useTracker();
  const plan = planOf(t.me?.license_tier);
  const savedRings = useMemo(() => airportRings(t.airport), [t.airport]);
  // ── which distance alerts exist: null until the person adds or removes one ──
  const [ringDraft, setRingDraft] = useState<number[] | null>(null);
  const rings = ringDraft ?? savedRings;
  const ringsDirty = ringDraft !== null;
  const [adding, setAdding] = useState(false);
  const [newRing, setNewRing] = useState("");
  const [addErr, setAddErr] = useState("");

  const events = useMemo<EventRow[]>(() => {
    const hints = ["The first heads-up", "Getting close", "On short final"];
    const rows: EventRow[] = rings.map((r, i) => ({
      type: ringKey(r),
      ring: r,
      label: `Crosses ${r} nm`,
      hint: !savedRings.includes(r) ? "New. Starts when you save" : i === 0 ? hints[0] : i === rings.length - 1 ? hints[2] : hints[1],
    }));
    // Rings only some aircraft have are switched on and off here too.
    for (const { ring, tails } of ownOnlyRings(rings, t.aircraft)) {
      const at = rows.findIndex((x) => parseFloat(x.type) < ring);
      rows.splice(at < 0 ? rows.length : at, 0, { type: ringKey(ring), label: `Crosses ${ring} nm`, hint: `Only ${tails.join(", ")}` });
    }
    rows.push({ type: "landing", label: "Landed", hint: "Wheels down at your airport" });
    rows.push({ type: "takeoff", label: "Took off", hint: "Departed your airport" });
    rows.push({ type: "emergency", label: "Emergency squawk", hint: "7500, 7600 or 7700, wherever it is. Also sent in quiet hours" });
    rows.push({ type: "overdue", label: "Overdue", hint: "Not back by the end of its flight. Sent in quiet hours too" });
    return rows;
  }, [rings, savedRings, t.aircraft]);

  // ── routing ──
  // What is saved, until the person changes a switch.
  const [routingDraft, setRoutingDraft] = useState<Routing | null>(null);
  const routing = routingDraft ?? t.routing;
  const routingDirty = routingDraft !== null;
  // ── quiet hours, in the viewer's own time ──
  const [quiet, setQuiet] = useState<QuietView | null>(null);
  const [quietDirty, setQuietDirty] = useState(false);
  const [quietTimes, setQuietTimes] = useState(false);   // the start or end was changed, not just the switch
  // ── landings and takeoffs at other airports ──
  const [away, setAway] = useState<boolean | null>(null);
  const [awayAirports, setAwayAirports] = useState<string[]>([]);
  const [awayDirty, setAwayDirty] = useState(false);
  const [awayPicks, setAwayPicks] = useState(0);   // resets the search box after each pick
  // ── messages ──
  const [settings, setSettings] = useState<AlertSetting[] | null>(null);
  const [editing, setEditing] = useState<string>("");
  const [text, setText] = useState("");
  const [textDirty, setTextDirty] = useState(false);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [msgNote, setMsgNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    api<AlertSetting[]>("settings/alerts").then((s) => { if (live) setSettings(s); }).catch(() => { if (live) setSettings([]); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (quietDirty || !t.airport) return;
    setQuiet(quietView(t.airport, deviceZone(), Date.now()));
  }, [t.airport, quietDirty]);

  useEffect(() => {
    if (awayDirty || !t.airport) return;
    setAway(!!t.airport.away_field_alerts);
    setAwayAirports(t.airport.away_airports ?? []);
  }, [t.airport, awayDirty]);

  const editType = editing || events[0]?.type || "landing";
  const savedTemplate = settings?.find((s) => s.alert_type === editType)?.message_template;
  useEffect(() => {
    if (textDirty || settings === null) return;
    setText(savedTemplate ?? defaultTemplate(editType));
  }, [editType, savedTemplate, settings, textDirty]);

  const isOn = (type: string, id: string) => !(routing?.[type] ?? []).includes(id);

  function toggle(type: string, id: string, on: boolean) {
    setRoutingDraft((r) => {
      const next: Routing = { ...(r ?? t.routing ?? {}) };
      const off = new Set(next[type] ?? []);
      if (on) off.delete(id); else off.add(id);
      if (off.size) next[type] = [...off]; else delete next[type];
      return next;
    });
    setOk(""); setErr("");
  }

  function changeRings(next: number[]) {
    const sorted = [...next].sort((a, b) => b - a);
    setRingDraft(sorted.join() === savedRings.join() ? null : sorted);
    setOk(""); setErr("");
  }

  function addRing() {
    const n = Number(newRing);
    if (!newRing.trim() || !Number.isInteger(n) || n < RING_MIN || n > RING_MAX) { setAddErr(`Enter a whole number from ${RING_MIN} to ${RING_MAX}.`); return; }
    if (rings.includes(n)) { setAddErr(`There is already a ${n} nm alert.`); return; }
    // A new ring starts on in every channel, whatever an old one like it had.
    if (routing?.[ringKey(n)] && !events.some((ev) => ev.type === ringKey(n))) {
      const rest = { ...routing };
      delete rest[ringKey(n)];
      setRoutingDraft(rest);
    }
    changeRings([...rings, n]);
    setNewRing(""); setAddErr(""); setAdding(false);
  }

  function removeRing(r: number) {
    changeRings(rings.filter((x) => x !== r));
    if (editType === ringKey(r)) { setEditing(""); setTextDirty(false); setMsgNote(null); }
  }

  async function save() {
    if (ringsDirty && rings.length === 0) { setErr("Keep at least one distance alert. To silence one, switch it off for every channel."); return; }
    setBusy(true); setErr(""); setOk("");
    try {
      // Rings first: saving them drops the routing of any ring that was removed.
      if (ringsDirty) {
        await api("airport/config", { method: "POST", body: { alert_distances_nm: rings } });
      }
      if (routingDirty && routing) {
        const inUse = new Set(events.map((ev) => ev.type));
        const kept = Object.fromEntries(Object.entries(routing).filter(([type]) => !type.endsWith("nm") || inUse.has(type)));
        await api("settings/routing", { method: "PUT", body: { routing: kept } });
      }
      if (quietDirty && quiet) {
        await api("airport/config", { method: "POST", body: quietChange(quiet, quietTimes) });
      }
      if (awayDirty && away !== null) {
        await api("airport/config", { method: "POST", body: { away_field_alerts: away, away_airports: awayAirports } });
      }
      // The rest of the app first, then let go of the changes, so nothing here
      // jumps back to the old settings in between.
      await t.reload();
      setRingDraft(null); setRoutingDraft(null); setQuietDirty(false); setQuietTimes(false); setAwayDirty(false);
      setOk("Saved.");
    } catch (e) {
      setErr(errorText(e));
      void t.reload();   // part of it may be saved
    } finally {
      setBusy(false);
    }
  }

  const problems = unknownVariables(text, editType);
  const editable = /^(\d+nm|landing|takeoff|emergency)$/.test(editType);

  async function saveMessage(template: string) {
    setMsgNote(null);
    if (!template.trim()) { setMsgNote({ ok: false, text: "The message can't be empty." }); return; }
    setBusy(true);
    try {
      const s = await api<AlertSetting>("settings/alerts", { method: "POST", body: { alert_type: editType, enabled: true, message_template: template } });
      setSettings((list) => [...(list ?? []).filter((x) => x.alert_type !== editType), s]);
      setText(template); setTextDirty(false);
      setMsgNote({ ok: true, text: "Message saved." });
    } catch (e) {
      setMsgNote({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  const sampleTail = t.aircraft[0]?.tail_number ?? "N172AK";
  const sample: Record<string, string> = {
    tail: sampleTail, tail_number: sampleTail,
    distance: editType.endsWith("nm") ? editType.replace("nm", "") : "0.4",
    altitude: "1400", eta: "3", speed: "92",
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }),
    airport: t.airport?.airport_code ?? "KDTO", runway: "Runway 18L",
    ...(editType === "emergency" && {
      code: "7700", meaning: "general emergency", altitude: "3400", distance: "12.0",
      where: `12 nm NW of ${t.airport?.airport_code || "your airport"} at 3,400 ft.`,
    }),
  };

  // ── aircraft with their own rings, which these rings don't reach ──
  const customRings = t.aircraft.filter((a) => (a.alert_distances ?? []).some((n) => Number(n) > 0));
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  async function resetAircraftRings() {
    setResetting(true); setErr(""); setOk("");
    let done = 0;
    try {
      // One at a time: each save reloads that user's aircraft in the tracker.
      for (const a of customRings) {
        await api(`aircraft/${a.id}`, { method: "PUT", body: { alert_distances: [] } });
        done++;
      }
      setOk(`${done === 1 ? "1 aircraft now uses" : `All ${done} aircraft now use`} these rings.`);
    } catch (e) {
      setErr(`${done ? `${done} of ${customRings.length} switched, then: ` : ""}${errorText(e)}`);
    } finally {
      setConfirmReset(false);
      setResetting(false);
      await t.reload();
    }
  }

  const dirty = routingDirty || quietDirty || ringsDirty || awayDirty;
  const quietLine = quiet && t.airport ? quietNote(quiet, t.airport, quietTimes) : "";
  const cols = t.integrations;
  const ringsFull = plan.rings != null && rings.length >= plan.rings;

  return (
    <div className="fa-page">
      <PageHead title="Alerts" sub="What triggers an alert, where it goes and what it says.">
        <Btn variant="primary" disabled={!dirty || busy} onClick={save}>{busy && dirty ? "Saving…" : "Save changes"}</Btn>
      </PageHead>

      {err && <div className="fa-banner bad" role="alert">{err}</div>}
      {ok && <div className="fa-banner" role="status">{ok}</div>}

      <div className="fa-table-wrap" style={{ marginBottom: 16 }}>
        <div style={{ padding: "16px 22px 12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <span className="fa-card-title">Alerts</span>
            <div className="fa-card-note" style={{ marginTop: 2 }}>
              {cols.length ? "Switch one off to keep that alert out of that channel." : "One alert each time a tracked aircraft crosses a distance inbound."}
            </div>
          </div>
          {t.hasAirport !== false && (adding ? (
            <form style={{ display: "inline-flex", gap: 6, alignItems: "center" }} onSubmit={(e) => { e.preventDefault(); addRing(); }}>
              <span className="fa-note">Alert at</span>
              <input className="fa-input mono" style={{ width: 84, height: 34 }} inputMode="numeric" autoFocus placeholder="nm"
                aria-label="Alert distance in nautical miles" value={newRing}
                onChange={(e) => { setNewRing(e.target.value); setAddErr(""); }}
                onKeyDown={(e) => { if (e.key === "Escape") { setAdding(false); setAddErr(""); setNewRing(""); } }} />
              <Btn small type="submit">Add</Btn>
              <button type="button" className="fa-link fa-note" onClick={() => { setAdding(false); setAddErr(""); setNewRing(""); }}>Cancel</button>
            </form>
          ) : (
            <Btn small disabled={ringsFull} title={ringsFull ? `${plan.name} includes up to ${plan.rings} distance alerts` : undefined}
              onClick={() => setAdding(true)}>
              <Plus size={14} aria-hidden="true" />Add alert
            </Btn>
          ))}
        </div>
        {addErr && <div className="fa-error" role="alert" style={{ padding: "0 22px 10px", marginTop: 0 }}>{addErr}</div>}
        {ringsFull && !adding && <div className="fa-note" style={{ padding: "0 22px 10px" }}>{plan.name} includes up to {plan.rings} distance alerts. <a className="fa-link" href="/pricing">See plans</a></div>}
        {t.hasAirport === false ? (
          <div className="fa-empty"><strong>No airport yet</strong>Alerts appear once you <Link className="fa-link" href="/app/airport">pick your airport</Link>.</div>
        ) : (
          <div className="fa-table-scroll">
            <table className="fa-table fa-routing" style={{ "--cols": cols.length } as React.CSSProperties}>
              <thead>
                <tr>
                  <th>Alert</th>
                  {cols.map((c) => (
                    <th key={c.id} className="ch">
                      <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                        <ChannelIcon type={c.type} size={15} />{channelLabel(c.type)}{!c.enabled && " (off)"}
                      </span>
                    </th>
                  ))}
                  <th className="fa-rm" aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => {
                  const off = alertOff(ev.type, { ...t, routing });
                  const paused = cols.length > 0 && !cols.some((c) => c.enabled);
                  return (
                    <tr key={ev.type}>
                      <td style={{ height: 58 }}>
                        <div style={{ fontWeight: 600 }}>{ev.label}</div>
                        <div className="fa-note" style={off || paused ? { color: "var(--warn)" } : undefined}>{off ? "Off. Nobody gets it" : paused ? "Every channel is paused" : ev.hint}</div>
                      </td>
                      {cols.map((c) => (
                        <td key={c.id} style={{ textAlign: "center" }}>
                          <Toggle on={c.enabled && isOn(ev.type, c.id)} disabled={!c.enabled || routing === null}
                            label={`Send “${ev.label}” to ${channelLabel(c.type)}`} onChange={(on) => toggle(ev.type, c.id, on)} />
                        </td>
                      ))}
                      <td className="fa-rm">
                        {ev.ring != null && (
                          <button type="button" className="fa-icon-btn" style={{ width: 28, height: 28 }} aria-label={`Remove the ${ev.ring} nm alert`}
                            title="Remove this alert" onClick={() => removeRing(ev.ring as number)}>
                            <X size={14} aria-hidden="true" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {t.hasAirport !== false && (
          <div className="fa-note" style={{ padding: "12px 22px 16px", borderTop: "1px solid #1E1E1E" }}>
            {cols.length === 0
              ? <>These have nowhere to go yet. <Link className="fa-link" href="/app/integrations">Connect a channel</Link></>
              : <>Switched off in every channel, an alert is off for everyone, on their own phone and email too, and leaves the rest of the app. It stays listed here to switch back on.</>}
          </div>
        )}
        {t.hasAirport !== false && away !== null && (
          <div style={{ padding: "12px 22px 16px", borderTop: "1px solid #1E1E1E" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5 }}>Landings and takeoffs at other airports</div>
                <div className="fa-note">
                  {!away
                    ? <>Off: Landed and Took off only at {t.airport?.airport_code || "your airport"}.</>
                    : awayAirports.length
                      ? <>Also sent for these airports, named after them, like &ldquo;Took off from {awayAirports[0]}&rdquo;. Anywhere else sends nothing.</>
                      : <>Pick the airports to alert for. Until then, only {t.airport?.airport_code || "your airport"}.</>}
                </div>
              </div>
              <Toggle on={away} label="Landings and takeoffs at other airports" onChange={(on) => { setAway(on); setAwayDirty(true); setOk(""); setErr(""); }} />
            </div>
            {away && (
              <div style={{ marginTop: 12 }}>
                {awayAirports.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                    {awayAirports.map((code) => (
                      <span key={code} className="mono" style={{ display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid #2A2A2A", borderRadius: 999, padding: "3px 6px 3px 10px", fontSize: 12.5 }}>
                        {code}
                        <button type="button" className="fa-icon-btn" style={{ width: 22, height: 22 }} aria-label={`Stop alerting for ${code}`}
                          onClick={() => { setAwayAirports(awayAirports.filter((c) => c !== code)); setAwayDirty(true); setOk(""); setErr(""); }}>
                          <X size={12} aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {awayAirports.length < 20 ? (
                  <AirportSearch key={awayPicks} onPick={(a) => {
                    const code = a.icao.toUpperCase();
                    if (code === (t.airport?.airport_code || "").toUpperCase()) { setErr(`${code} is your own airport: it always alerts.`); return; }
                    if (!awayAirports.includes(code)) { setAwayAirports([...awayAirports, code]); setAwayDirty(true); setOk(""); setErr(""); }
                    setAwayPicks((n) => n + 1);
                  }} />
                ) : <div className="fa-note">Up to 20 airports.</div>}
              </div>
            )}
          </div>
        )}
        {t.hasAirport !== false && customRings.length > 0 && (
          <div style={{ padding: "12px 22px 16px", borderTop: "1px solid #1E1E1E", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div className="fa-note" style={{ minWidth: 0, flex: "1 1 280px" }}>
              {confirmReset ? (
                <>Remove the own rings of {customRings.map((a) => a.tail_number).join(", ")}? {customRings.length === 1 ? "It" : "They"} will use {ringsOn(null, t).length ? <>{ringsOn(null, t).join(", ")} nm</> : "the airport's rings"} like the rest.</>
              ) : (
                <>
                  {customRings.length === 1 ? "1 aircraft has" : `${customRings.length} aircraft have`} {customRings.length === 1 ? "its" : "their"} own rings and {customRings.length === 1 ? "doesn't" : "don't"} use these:{" "}
                  <span className="mono">{customRings.map((a) => a.tail_number).join(", ")}</span>.{" "}
                  Change one on <Link className="fa-link" href="/app/aircraft">Aircraft</Link>.
                </>
              )}
            </div>
            <div style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
              {confirmReset ? (
                <>
                  <Btn small variant="primary" disabled={resetting} onClick={resetAircraftRings}>
                    {resetting ? "Switching…" : `Switch ${customRings.length === 1 ? "it" : `all ${customRings.length}`}`}
                  </Btn>
                  <Btn small disabled={resetting} onClick={() => setConfirmReset(false)}>Cancel</Btn>
                </>
              ) : (
                <Btn small disabled={ringsDirty || busy} title={ringsDirty ? "Save your ring changes first" : undefined}
                  onClick={() => { setConfirmReset(true); setOk(""); setErr(""); }}>
                  Use these rings for all aircraft
                </Btn>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="fa-grid fa-cols-2" style={{ alignItems: "start" }}>
        <Card title="Quiet hours" note={quiet ? quietWhose(quiet, deviceZone()) : undefined}>
          {!quiet ? (
            <p className="fa-note">{t.hasAirport === false ? "Pick your airport first." : "Loading…"}</p>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
                <span style={{ fontSize: 13.5 }}>Hold alerts overnight</span>
                <Toggle on={quiet.on} label="Quiet hours" onChange={(on) => { setQuiet({ ...quiet, on }); setQuietDirty(true); setOk(""); }} />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", opacity: quiet.on ? 1 : 0.5 }}>
                <span className="fa-note">No alerts between</span>
                <input type="time" className="fa-input mono" style={{ width: 150 }} aria-label="Quiet hours start" value={quiet.start} disabled={!quiet.on}
                  onChange={(e) => { setQuiet({ ...quiet, start: e.target.value || quiet.start }); setQuietDirty(true); setQuietTimes(true); setOk(""); }} />
                <span className="fa-note">and</span>
                <input type="time" className="fa-input mono" style={{ width: 150 }} aria-label="Quiet hours end" value={quiet.end} disabled={!quiet.on}
                  onChange={(e) => { setQuiet({ ...quiet, end: e.target.value || quiet.end }); setQuietDirty(true); setQuietTimes(true); setOk(""); }} />
              </div>
              <QuietBar on={quiet.on} start={quiet.start} end={quiet.end} />
              {quietLine && <p className="fa-note" style={{ marginTop: 12 }}>{quietLine}</p>}
              {quiet.on && quiet.start === quiet.end && <p className="fa-note" role="status" style={{ marginTop: 12 }}>The start and end are the same, so no alerts are held.</p>}
              <p className="fa-note" style={{ marginTop: 12 }}>Emergency squawks and overdue aircraft are still sent.</p>
            </>
          )}
        </Card>

        <Card title="Message">
          <div className="fa-label">When this happens</div>
          <select className="fa-input" value={editType} aria-label="Event to edit"
            onChange={(e) => { setEditing(e.target.value); setTextDirty(false); setMsgNote(null); }}>
            {events.filter((ev) => ev.type !== "overdue").map((ev) => <option key={ev.type} value={ev.type}>{ev.label}</option>)}
          </select>

          {!editable ? (
            <p className="fa-note" style={{ marginTop: 12 }}>Custom wording is available for whole-number rings. This ring uses the standard message.</p>
          ) : (
            <>
              <div style={{ marginTop: 12 }}>
                <MessageEditor label="Message wording" fields={editType === "emergency" ? EMERGENCY_FIELDS : undefined} value={text} onChange={(next) => { setText(next); setTextDirty(true); setMsgNote(null); }} />
              </div>
              {text.length > 500 && <div className="fa-error" role="alert">That is {text.length - 500} characters too long.</div>}
              {problems.length > 0 && (
                <div className="fa-error" role="alert" style={{ color: "var(--warn)" }}>
                  {problems.join(", ")} isn&apos;t something FinalPing can fill in. The standard message would be sent instead.
                </div>
              )}

              <div className="fa-label" style={{ marginTop: 16 }}>Preview</div>
              <div className="fa-preview-msg">
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <strong style={{ fontSize: 12.5 }}>FinalPing</strong><span className="fa-note" style={{ fontSize: 11.5 }}>now</span>
                </div>
                <div style={{ whiteSpace: "pre-wrap", fontSize: 13.5, lineHeight: 1.5 }}><Rich text={fill(problems.length ? defaultTemplate(editType) : text, sample)} /></div>
              </div>

              {msgNote && <div className={msgNote.ok ? "fa-ok" : "fa-error"} role="status">{msgNote.text}</div>}
              <div className="fa-modal-actions" style={{ marginTop: 14 }}>
                <Btn disabled={busy || (savedTemplate ?? defaultTemplate(editType)) === defaultTemplate(editType) && !textDirty}
                  onClick={() => saveMessage(defaultTemplate(editType))}>Reset to standard</Btn>
                <Btn variant="primary" disabled={busy || !textDirty || problems.length > 0 || text.length > 500} onClick={() => saveMessage(text.trimEnd())}>Save message</Btn>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

/** A 24-hour bar with the quiet stretch filled in. */
function QuietBar({ on, start, end }: { on: boolean; start: string; end: string }) {
  const frac = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return ((h || 0) * 60 + (m || 0)) / 1440;
  };
  const s = frac(start);
  const e = frac(end);
  const spans = s <= e ? [[s, e]] : [[0, e], [s, 1]];
  return (
    <div style={{ marginTop: 18 }} aria-hidden="true">
      <div style={{ position: "relative", height: 8, borderRadius: 4, background: "var(--panel-3)", overflow: "hidden" }}>
        {on && spans.map(([a, b], i) => (
          <span key={i} style={{ position: "absolute", top: 0, bottom: 0, left: `${a * 100}%`, width: `${(b - a) * 100}%`, background: "var(--text)" }} />
        ))}
      </div>
      <div className="mono" style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 10.5, color: "var(--faint)" }}>
        <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
      </div>
    </div>
  );
}
