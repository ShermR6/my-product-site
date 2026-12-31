// Which alerts are on, for one aircraft or the whole account. Everything in the
// app that shows or offers alerts asks here, so a change on the Alerts page, an
// aircraft's own rings or a paused channel shows the same everywhere.

import { airportRings, channelLabel, clock, etaMinutes, planOf, recentAlertsFor, ringKey, ringsFor, takeoffFor } from "./format";
import { deviceZone, quietView } from "./quietHours";
import type { Aircraft, AirportConfig, Integration, LiveAircraft, NotificationLog, Routing } from "./types";

/** The settings the answers depend on. The tracker store has them all. */
export type AlertSetup = {
  aircraft: Aircraft[];
  airport: AirportConfig | null;
  integrations: Integration[];
  /** null until it is loaded: nothing counts as switched off. */
  routing: Routing | null;
  me?: { license_tier: string } | null;
};

/** The rings an airport starts with. The backend starts with the same. */
export const DEFAULT_RINGS = [10, 5, 2];

/** Alerts that are not a step of a flight. One added here is offered in My alerts
 *  and the Logs filter, and never shows as a step. */
const OTHER_ALERTS = ["emergency", "overdue"];

/** The channels alerts really go to: switched on, and in the plan. */
function channelsOn(s: AlertSetup): Integration[] {
  const inPlan = planOf(s.me?.license_tier).channels;
  return (s.integrations ?? []).filter((c) => c.enabled && inPlan.includes(c.type));
}

function offIn(channelId: string, type: string, routing: Routing | null | undefined): boolean {
  const off = routing?.[type];
  return Array.isArray(off) && off.includes(channelId);
}

/**
 * Whether this alert is off: switched off in every channel there is. Then nobody
 * gets it, on their own phone either. With no channel at all nothing has been
 * switched off. The backend has the same rule: alert_rules.switched_off.
 */
export function alertOff(type: string, s: AlertSetup): boolean {
  const channels = channelsOn(s);
  return channels.length > 0 && channels.every((c) => offIn(c.id, type, s.routing));
}

/** The rings an aircraft alerts at now, widest first: its own if it has any, else
 *  the airport's. With no tail, the airport's. */
export function ringsOn(tail: string | null, s: AlertSetup): number[] {
  const rings = tail ? ringsFor(tail, s.aircraft ?? [], s.airport) : airportRings(s.airport);
  return [...new Set(rings)].filter((r) => !alertOff(ringKey(r), s));
}

/** The alerts of one flight that are on, in order: took off, the rings from the
 *  widest in, landed. Alerts that are not a step of a flight are not in it. */
export function stepTypes(tail: string | null, s: AlertSetup): string[] {
  return [
    ...(alertOff("takeoff", s) ? [] : ["takeoff"]),
    ...ringsOn(tail, s).map(ringKey),
    ...(alertOff("landing", s) ? [] : ["landing"]),
  ];
}

/** Rings that only some aircraft have, not the airport, with whose they are. */
export function ownOnlyRings(airport: number[], fleet: Aircraft[]): { ring: number; tails: string[] }[] {
  const out = new Map<number, string[]>();
  for (const a of fleet) {
    for (const r of new Set((a.alert_distances ?? []).map(Number))) {
      if (isFinite(r) && r > 0 && !airport.includes(r)) out.set(r, [...(out.get(r) ?? []), a.tail_number]);
    }
  }
  return [...out].map(([ring, tails]) => ({ ring, tails })).sort((x, y) => y.ring - x.ring);
}

/** Every alert the account has set up, on or off, any aircraft's own rings
 *  included. In the order of a flight. */
export function accountAlerts(s: AlertSetup): string[] {
  const rings = airportRings(s.airport);
  const all = new Set([...rings, ...ownOnlyRings(rings, s.aircraft ?? []).map((o) => o.ring)]);
  return ["takeoff", ...[...all].sort((a, b) => b - a).map(ringKey), "landing", ...OTHER_ALERTS];
}

/** The names of the channels that get at least one of this aircraft's alerts. */
export function sendsTo(tail: string | null, s: AlertSetup): string[] {
  const types = [...stepTypes(tail, s), ...OTHER_ALERTS];
  const got = channelsOn(s).filter((c) => types.some((x) => !offIn(c.id, x, s.routing)));
  return [...new Set(got.map((c) => channelLabel(c.type)))];
}

/** Whether a channel that is on has every alert switched off, so nothing goes to it. */
export function channelSilent(c: Integration, s: AlertSetup): boolean {
  return c.enabled && accountAlerts(s).every((x) => offIn(c.id, x, s.routing));
}

/** "No alerts until 06:00" while quiet hours hold them back, in the viewer's own time, else "". */
export function quietNow(airport: AirportConfig | null): string {
  if (!airport?.quiet_now) return "";
  return airport.quiet_hours_end ? `Quiet hours: no alerts until ${quietView(airport, deviceZone(), Date.now()).end}.` : "Quiet hours: no alerts right now.";
}

// ── one flight ───────────────────────────────────────────────────────────────

export type LadderStep = {
  key: string;
  label: string;
  /** "none": no alert went out, and none is coming. */
  state: "done" | "next" | "waiting" | "none";
  note: string;
};

/** The steps of this aircraft's flight, for the alerts that are on. With no
 *  aircraft, the airport's, all waiting. */
export function flightSteps(a: LiveAircraft | null, recent: NotificationLog[], s: AlertSetup): LadderStep[] {
  const sent = a ? recentAlertsFor(a.tail_number, recent, a) : new Map<string, Date>();
  const closing = !!a && !a.on_ground && a.is_approaching;
  const steps: LadderStep[] = [];
  let nextTaken = false;

  for (const key of stepTypes(a?.tail_number ?? null, s)) {
    if (key === "takeoff") {
      steps.push(takeoffStep(a ? takeoffFor(recent, a) : null, a));
      continue;
    }
    const at = sent.get(key);
    if (key === "landing") {
      // Next once no ring is left to cross.
      if (at) steps.push({ key, label: "Landed", state: "done", note: `Sent ${clock(at)}` });
      else if (closing && !nextTaken) steps.push({ key, label: "Landed", state: "next", note: "Next" });
      else steps.push({ key, label: "Landed", state: "waiting", note: "Waiting" });
      continue;
    }
    const r = parseFloat(key);
    const label = `${r} nm`;
    if (at) {
      steps.push({ key, label, state: "done", note: `Sent ${clock(at)}` });
    } else if (closing && a!.distance_nm < r) {
      // Already inside it, like a lap of the pattern: it was never crossed on the way in.
      steps.push({ key, label, state: "none", note: "—" });
    } else if (closing && !nextTaken) {
      nextTaken = true;
      const m = etaMinutes(a!.distance_nm - r, a!.velocity_kts);
      steps.push({ key, label, state: "next", note: m ? `Next · about ${m} min` : "Next" });
    } else {
      steps.push({ key, label, state: "waiting", note: "Waiting" });
    }
  }
  return steps;
}

/** The step a flight starts with. In the air with no takeoff alert on record (it
 *  left another airport, say) there is nothing left to wait for. */
function takeoffStep(sent: Date | null, a: LiveAircraft | null): LadderStep {
  const step = { key: "takeoff", label: "Took off" };
  if (sent) return { ...step, state: "done", note: `Sent ${clock(sent)}` };
  return !a || a.on_ground ? { ...step, state: "waiting", note: "Waiting" } : { ...step, state: "none", note: "—" };
}

/** Ring alerts sent and still to come. Took off and Landed are not rings. */
export function ringCount(steps: LadderStep[]): { done: number; left: number } {
  const rings = steps.filter((x) => x.key.endsWith("nm"));
  return {
    done: rings.filter((x) => x.state === "done").length,
    left: rings.filter((x) => x.state === "next" || x.state === "waiting").length,
  };
}
