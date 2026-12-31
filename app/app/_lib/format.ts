// Small pure helpers shared by the web app's screens.

import type { Aircraft, AirportConfig, LiveAircraft, NotificationLog } from "./types";

/** The backend sends UTC times without a zone suffix. */
export function parseUtc(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const hasZone = /[zZ]$|[+-]\d\d:?\d\d$/.test(iso);
  const d = new Date(hasZone ? iso : iso + "Z");
  return isNaN(d.getTime()) ? null : d;
}

export function clock(d: Date | null): string {
  if (!d) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function clockSeconds(d: Date | null): string {
  if (!d) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

export function dayLabel(d: Date | null): string {
  if (!d) return "—";
  const today = new Date();
  const yest = new Date(today.getTime() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yest.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function ago(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return "—";
  if (seconds < 60) return `${Math.floor(seconds)} s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86400)} d ago`;
}

export function duration(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return "—";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

export function nm(distance: number | null | undefined): string {
  if (distance == null || !isFinite(distance)) return "—";
  return `${distance.toFixed(1)} nm`;
}

export function whole(n: number | null | undefined, unit: string): string {
  if (n == null || !isFinite(n)) return "—";
  return `${Math.round(n).toLocaleString()} ${unit}`;
}

export function etaMinutes(distanceNm: number, kts: number | null): number | null {
  if (!kts || kts < 30 || !distanceNm) return null;
  return Math.max(1, Math.round((distanceNm / kts) * 60));
}

export function etaText(distanceNm: number, kts: number | null): string {
  const m = etaMinutes(distanceNm, kts);
  if (m == null) return "—";
  return m < 60 ? `${m} min` : `${(m / 60).toFixed(1)} h`;
}

/** The backend's key for a ring: 10 -> "10nm", 2.5 -> "2.5nm". */
export function ringKey(d: number): string {
  return `${Number.isInteger(d) ? d : d}nm`;
}

export function eventLabel(alertType: string, message = ""): string {
  if (alertType === "landing") return "Landed";
  if (alertType === "takeoff") return "Took off";
  if (alertType === "emergency") return "Emergency squawk";
  // The same type says that it came back.
  if (alertType === "overdue") return / is back /.test(message) ? "Back after being overdue" : "Overdue";
  const m = /^(\d+(?:\.\d+)?)nm$/.exec(alertType);
  return m ? `Crossed ${m[1]} nm` : alertType;
}

/** What the emergency codes mean, as the alert says it. Keep in step with squawk.CODES. */
const EMERGENCY: Record<string, string> = { "7500": "unlawful interference", "7600": "radio failure", "7700": "general emergency" };

/** "Squawking 7700: general emergency" while the aircraft does, else null. */
export function emergencyText(a: LiveAircraft | null | undefined): string | null {
  const means = a?.emergency ? EMERGENCY[a.emergency] : undefined;
  return means ? `Squawking ${a!.emergency}: ${means}` : null;
}

/** Rings for one aircraft, widest first: its own if set, else the airport's. */
export function ringsFor(tail: string, fleet: Aircraft[], airport: AirportConfig | null): number[] {
  const own = fleet.find((a) => a.tail_number === tail)?.alert_distances;
  const src = own?.length ? own : airport?.alert_distances_nm ?? [];
  return src.map(Number).filter((n) => isFinite(n) && n > 0).sort((a, b) => b - a);
}

export function airportRings(airport: AirportConfig | null): number[] {
  return (airport?.alert_distances_nm ?? []).map(Number).filter((n) => isFinite(n) && n > 0).sort((a, b) => b - a);
}

/** What an aircraft is doing. While it flies this is the backend's own call, the one its ring alerts go by. */
export type Stage = "ground" | "departing" | "away" | "arriving" | "lost";

/** How long an airborne aircraft can go unheard before its position stops being treated as current. */
export const LOST_AFTER_MS = 3 * 60 * 1000;

/** Airborne, but not heard from for a few minutes: the position shown is where it was, not where it is. */
export function isLost(a: LiveAircraft, now = Date.now()): boolean {
  if (a.on_ground) return false;
  const seen = parseUtc(a.last_seen)?.getTime();
  return seen != null && now - seen > LOST_AFTER_MS;
}

export function stageOf(a: LiveAircraft): Stage {
  if (a.on_ground) return "ground";
  if (isLost(a)) return "lost";
  if (a.is_approaching) return "arriving";
  return a.flight_status === "departing" ? "departing" : "away";
}

export const STAGE_LABEL: Record<Stage, string> = {
  ground: "On the ground",
  departing: "Departing",
  away: "Away",
  arriving: "Arriving",
  lost: "Signal lost",
};

/** Tracked aircraft on their way in, nearest first. */
export function arrivingOf(live: LiveAircraft[]): LiveAircraft[] {
  return live.filter((a) => stageOf(a) === "arriving").sort((a, b) => a.distance_nm - b.distance_nm);
}

/** Alerts sent for this aircraft in the last two hours, newest per alert type. */
/** How long after a landing an aircraft seen in the air again is on a new flight, not still rolling out. */
const AIRBORNE_AFTER_LANDING_MS = 5 * 60 * 1000;

/**
 * The alerts sent for this aircraft's current approach, newest of each kind.
 * The approach starts at its last takeoff: alerts from before that belong to
 * the arrival before. With `a`, an aircraft back in the air a while after its
 * last landing is on a new flight too, even if its takeoff went unreported.
 */
export function recentAlertsFor(tail: string, recent: NotificationLog[], a?: LiveAircraft | null): Map<string, Date> {
  const now = Date.now();
  const mine: { type: string; at: Date }[] = [];
  for (const n of recent) {
    if (n.aircraft_tail !== tail) continue;
    const t = parseUtc(n.sent_at);
    if (!t || t.getTime() < now - 2 * 3600 * 1000) continue;
    mine.push({ type: n.alert_type, at: t });
  }
  const latest = (type: string) => mine.reduce<Date | null>((m, x) => (x.type === type && (!m || x.at > m) ? x.at : m), null);
  let from = latest("takeoff");
  const landed = latest("landing");
  if (a && !a.on_ground && landed && (!from || landed > from) && now - landed.getTime() > AIRBORNE_AFTER_LANDING_MS) from = landed;
  // An approach only moves inward and takes minutes, not hours. Walking back
  // from the newest alert, an older ring alert for a ring no bigger than a
  // newer one, or a long silence, means the rest belong to an earlier flight.
  // This holds even when the takeoff in between was never reported (seen
  // 2026-11-20: a 2 nm alert from an earlier lap counted with a new 10 nm one).
  const after = mine.filter((x) => !from || x.at > from).sort((p, q) => q.at.getTime() - p.at.getTime());
  const out = new Map<string, Date>();
  let newerRing: number | null = null;
  let newerAt: Date | null = null;
  for (const x of after) {
    if (newerAt && newerAt.getTime() - x.at.getTime() > APPROACH_SILENCE_MS) break;
    const ring = ringOfAlert(x.type);
    if (ring !== null) {
      if (newerRing !== null && ring <= newerRing) break;
      newerRing = ring;
    }
    newerAt = x.at;
    if (!out.has(x.type)) out.set(x.type, x.at);
  }
  return out;
}

/** A takeoff alert older than this is not shown as the current flight's. */
const TAKEOFF_SHOWN_MS = 12 * 3600 * 1000;

/**
 * When the takeoff alert for this aircraft's flight went out, or null. A flight
 * can last hours, so this looks back further than recentAlertsFor. On the
 * ground it is the takeoff of the flight that just ended, for as long as that
 * flight's other alerts are listed too.
 */
export function takeoffFor(recent: NotificationLog[], a: LiveAircraft, now = Date.now()): Date | null {
  let took: Date | null = null;
  let landed: Date | null = null;
  for (const n of recent) {
    if (n.aircraft_tail !== a.tail_number) continue;
    const at = parseUtc(n.sent_at);
    if (!at) continue;
    if (n.alert_type === "takeoff" && (!took || at > took)) took = at;
    if (n.alert_type === "landing" && (!landed || at > landed)) landed = at;
  }
  if (!took || now - took.getTime() > TAKEOFF_SHOWN_MS) return null;
  const ended = landed && landed > took ? landed : null;
  if (a.on_ground) return now - (ended ?? took).getTime() <= 2 * 3600 * 1000 ? took : null;
  // In the air a while after landing: a new flight, whose takeoff went unreported.
  return ended && now - ended.getTime() > AIRBORNE_AFTER_LANDING_MS ? null : took;
}

/** Longest quiet stretch inside one approach: 10 nm to touchdown is about 10 minutes. */
const APPROACH_SILENCE_MS = 30 * 60 * 1000;

/** The ring an alert type is for ("10nm" is 10), or null for landings and the rest. */
function ringOfAlert(type: string): number | null {
  const m = /^(\d+(?:\.\d+)?)\s*nm$/i.exec(type);
  return m ? Number(m[1]) : null;
}

export type AlertEvent = {
  key: string;
  time: Date;
  tail: string;
  alertType: string;
  message: string;
  channels: string[];
  failed: string[];
};

/** Notification rows grouped into one line per alert (one alert fans out to several channels). */
export function groupEvents(logs: NotificationLog[]): AlertEvent[] {
  const map = new Map<string, AlertEvent>();
  for (const n of logs) {
    const t = parseUtc(n.sent_at);
    if (!t) continue;
    const key = `${n.aircraft_tail}|${n.alert_type}|${Math.floor(t.getTime() / 120000)}`;
    let e = map.get(key);
    if (!e) {
      e = { key, time: t, tail: n.aircraft_tail, alertType: n.alert_type, message: n.message ?? "", channels: [], failed: [] };
      map.set(key, e);
    }
    const ok = ["sent", "success", "acked_sms"].includes(String(n.status).toLowerCase());
    const label = channelLabel(n.integration_type);
    if (ok) { if (!e.channels.includes(label)) e.channels.push(label); }
    else if (!e.failed.includes(label)) e.failed.push(label);
  }
  return [...map.values()].sort((a, b) => b.time.getTime() - a.time.getTime());
}

export const CHANNELS: Record<string, { name: string; mark: string }> = {
  discord: { name: "Discord", mark: "DC" },
  email: { name: "Email", mark: "EM" },
  sms: { name: "SMS", mark: "SM" },
  slack: { name: "Slack", mark: "SL" },
  teams: { name: "Microsoft Teams", mark: "MT" },
  google_chat: { name: "Google Chat", mark: "GC" },
  telegram: { name: "Telegram", mark: "TG" },
  webhook: { name: "Webhook", mark: "WH" },
  whatsapp: { name: "WhatsApp", mark: "WA" },
};

export function channelLabel(type: string): string {
  return CHANNELS[type]?.name ?? type;
}

/** What each plan includes. Display only: the backend enforces the real limits. */
export const PLAN: Record<string, { name: string; aircraft: number | null; rings: number | null; integrations: number | null; channels: string[] }> = {
  // The plan sold since 16 December 2026.
  org: { name: "Organization", aircraft: 15, rings: null, integrations: null, channels: ["discord", "email", "slack", "teams", "google_chat", "sms", "telegram", "webhook"] },
  // The plan before it. "premium" and "pro" are names older licences still carry.
  starter: { name: "Personal", aircraft: 15, rings: null, integrations: null, channels: ["discord", "email", "slack", "teams", "google_chat", "sms", "telegram", "webhook"] },
  premium: { name: "Personal", aircraft: 15, rings: null, integrations: null, channels: ["discord", "email", "slack", "teams", "google_chat", "sms", "telegram", "webhook"] },
  pro: { name: "Personal", aircraft: 15, rings: null, integrations: null, channels: ["discord", "email", "slack", "teams", "google_chat", "sms", "telegram", "webhook"] },
  // Free for feeding adsb.lol, capped for hobbyists (backend plans.FEEDER_AIRCRAFT).
  feeder: { name: "Feeder plan", aircraft: 5, rings: null, integrations: null, channels: ["discord", "email", "slack"] },
  // No live plan: a read-only preview that shows what the plan allows.
  free: { name: "Preview", aircraft: 15, rings: null, integrations: null, channels: ["discord", "email", "slack", "teams", "google_chat", "sms", "telegram", "webhook"] },
  owner: { name: "Owner", aircraft: null, rings: null, integrations: null, channels: ["discord", "email", "slack", "teams", "google_chat", "sms", "telegram", "webhook"] },
};

export function planOf(tier: string | undefined | null) {
  return PLAN[tier ?? ""] ?? PLAN.starter;
}

/** Position of a point relative to a center, in nautical miles east (x) and north (y). */
export function offsetNm(lat0: number, lon0: number, lat: number, lon: number): { x: number; y: number } {
  const y = (lat - lat0) * 60;
  const x = (lon - lon0) * 60 * Math.cos((lat0 * Math.PI) / 180);
  return { x, y };
}

/** Heading of a runway end: surveyed if known, else from its number. */
export function endHeading(ident: string | null, surveyed: number | null): number | null {
  if (typeof surveyed === "number") return surveyed % 360;
  const n = parseInt(ident ?? "", 10);
  return n >= 1 && n <= 36 ? (n * 10) % 360 : null;
}

type RunwayLike = {
  leIdent: string | null; leHdg: number | null; heIdent: string | null; heHdg: number | null;
  leLat?: number | null; leLon?: number | null; heLat?: number | null; heLon?: number | null;
};

/** Smallest angle between two headings, in degrees. */
export function headingGap(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/**
 * The runway an aircraft is lined up with, like "18" or "17L", or null when it
 * is not lined up with any (same 35° tolerance the tracker uses). Parallel
 * runways are told apart by which centreline the aircraft is closest to; when
 * that can't be worked out the side letter is left off.
 */
export function runwayFor(
  a: { heading: number | null; latitude: number | null; longitude: number | null },
  runways: RunwayLike[] | null | undefined,
): string | null {
  if (a.heading == null || !runways?.length) return null;
  const ends: { ident: string; hdg: number; lat: number | null; lon: number | null }[] = [];
  for (const r of runways) {
    for (const [ident, hdg, lat, lon] of [[r.leIdent, r.leHdg, r.leLat, r.leLon], [r.heIdent, r.heHdg, r.heLat, r.heLon]] as const) {
      const h = endHeading(ident, hdg);
      if (ident && h != null && headingGap(h, a.heading) <= 35) ends.push({ ident, hdg: h, lat: lat ?? null, lon: lon ?? null });
    }
  }
  if (!ends.length) return null;
  if (ends.length === 1) return ends[0].ident;
  const placed = a.latitude != null && a.longitude != null && ends.every((e) => e.lat != null && e.lon != null);
  if (placed) {
    // Distance off each extended centreline, in nautical miles.
    const off = (e: (typeof ends)[number]) => {
      const p = offsetNm(e.lat as number, e.lon as number, a.latitude as number, a.longitude as number);
      const h = (e.hdg * Math.PI) / 180;
      return Math.abs(p.x * Math.cos(h) - p.y * Math.sin(h));
    };
    return [...ends].sort((x, y) => off(x) - off(y))[0].ident;
  }
  const best = [...ends].sort((x, y) => headingGap(x.hdg, a.heading as number) - headingGap(y.hdg, a.heading as number))[0];
  const twins = ends.filter((e) => parseInt(e.ident, 10) === parseInt(best.ident, 10));
  return twins.length > 1 ? best.ident.replace(/[LRC]$/i, "") : best.ident;
}
