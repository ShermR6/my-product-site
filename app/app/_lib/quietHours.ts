// Quiet hours in the viewer's own time: pure helpers for the Alerts page.
//
// The tracker keeps a start and an end as wall-clock times in one time zone,
// the one they were typed in. Everybody sees that same stretch in the time of
// the device they are holding, and new times are saved in its zone.

import type { AirportConfig } from "./types";

export type QuietView = {
  on: boolean;
  start: string;
  end: string;
  /** The zone start and end are shown in. Null when the tracker doesn't say: then they are the airport's. */
  zone: string | null;
  /** When it was worked out (ms). Zones are compared as they stand at this moment. */
  at: number;
};

/** The zone, if this browser knows it. */
export function knownZone(tz: string | null | undefined): string | null {
  if (!tz) return null;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return tz; }
  catch { return null; }
}

/** The time zone of the device, like "America/Los_Angeles". */
export function deviceZone(): string | null {
  return knownZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
}

/** Minutes ahead of UTC at that moment: 330 in India, -300 in Chicago in summer. */
export function offsetMinutes(tz: string, at: number): number {
  const p: Record<string, number> = {};
  for (const x of new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(new Date(at))) p[x.type] = Number(x.value);
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - at) / 60_000);
}

/** "23:00" in one zone as the clock reads in another, with today's difference between them. */
export function convertTime(hhmm: string, from: string, to: string, at: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = (h || 0) * 60 + (m || 0) + offsetMinutes(to, at) - offsetMinutes(from, at);
  const day = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(day / 60)).padStart(2, "0")}:${String(day % 60).padStart(2, "0")}`;
}

/** Whether clocks in both zones read the same now and in winter and summer. */
export function sameClock(a: string, b: string, at: number): boolean {
  if (a === b) return true;
  const year = new Date(at).getUTCFullYear();
  return [at, Date.UTC(year, 0, 15), Date.UTC(year, 6, 15)].every((t) => offsetMinutes(a, t) === offsetMinutes(b, t));
}

/** "Pacific", "Mountain Standard", "UTC". */
export function zoneLabel(tz: string, at: number): string {
  if (/^(Etc\/)?(UTC|GMT|UCT|Zulu)$/i.test(tz)) return "UTC";
  const city = tz.split("/").pop()!.replace(/_/g, " ");
  try {
    const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longGeneric" })
      .formatToParts(new Date(at)).find((p) => p.type === "timeZoneName")?.value;
    return name?.replace(/ Time$/, "") || city;
  } catch { return city; }
}

/** The saved quiet hours as this viewer should see them. */
export function quietView(a: AirportConfig, device: string | null, at: number): QuietView {
  const view = { on: !!a.quiet_hours_enabled, start: a.quiet_hours_start || "23:00", end: a.quiet_hours_end || "06:00", at };
  const saved = a.quiet_hours_timezone || null;
  const from = knownZone(saved);
  if (!from || !device) return { ...view, zone: saved };
  return { ...view, start: convertTime(view.start, from, device, at), end: convertTime(view.end, from, device, at), zone: device };
}

/** What to save. The times go only when they were changed: a switch on or off leaves them as they were written. */
export function quietChange(q: QuietView, timesChanged: boolean): Record<string, unknown> {
  return {
    quiet_hours_enabled: q.on,
    ...(timesChanged ? { quiet_hours_start: q.start, quiet_hours_end: q.end, ...(q.zone ? { quiet_hours_timezone: q.zone } : {}) } : {}),
  };
}

/** Whose time it is, for the corner of the card. */
export function quietWhose(q: QuietView, device: string | null): string {
  if (!q.zone) return "In the airport's local time";
  return q.zone === device ? "In your local time" : `In ${zoneLabel(q.zone, q.at)} time`;
}

/** The same stretch at the airport, and where it was set, when clocks there differ from the viewer's. Otherwise "". */
export function quietNote(q: QuietView, a: AirportConfig, timesChanged: boolean): string {
  const here = knownZone(q.zone);
  if (!here) return "";
  const there = knownZone(a.airport_timezone);
  const saved = knownZone(a.quiet_hours_timezone);
  const parts: string[] = [];
  if (there && !sameClock(here, there, q.at)) {
    parts.push(`At ${a.airport_code || "the airport"}: ${convertTime(q.start, here, there, q.at)} to ${convertTime(q.end, here, there, q.at)}.`);
  }
  if (saved && !timesChanged && !sameClock(here, saved, q.at) && !(there && sameClock(there, saved, q.at))) {
    parts.push(`Set in ${zoneLabel(saved, q.at)} time: ${a.quiet_hours_start || "23:00"} to ${a.quiet_hours_end || "06:00"}.`);
  }
  return parts.length ? `Your time (${zoneLabel(here, q.at)}). ${parts.join(" ")}` : "";
}
