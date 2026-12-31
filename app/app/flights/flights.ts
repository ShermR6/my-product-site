// Dates, times and positions for the Flights page. A date is "YYYY-MM-DD" and
// a time is "HH:MM", both at the home airport: nothing here uses the browser's
// own zone. Pure, apart from clockAt in ScheduleTime.

import { parseUtc } from "../_lib/format";
import { addDays, dateText } from "../organization/ScheduleTime";

export type FlightStatus = "scheduled" | "out" | "back" | "overdue" | "not_seen";

export type Flight = {
  id: string;
  aircraft_id: string;
  tail: string;
  member_id: string | null;
  /** The person flying, or the event's title when a calendar names nobody we know. */
  who: string | null;
  date: string;
  start: string;
  end: string;
  ends_next_day: boolean;
  note: string | null;
  source: "app" | "calendar";
  /** The linked calendar it came from. */
  calendar: string | null;
  status: FlightStatus | string;
  can_change: boolean;
  /** Overdue, and this person may say that it is back. */
  can_mark_back?: boolean;
  /** UTC. */
  due_at: string | null;
  departed_at: string | null;
  returned_at: string | null;
};

export type FlightsData = {
  timezone: string;
  today: string;
  can_edit_all: boolean;
  you: string | null;
  /** Minutes after the end time the overdue alert goes out. */
  overdue_after: number;
  members: { id: string; name: string; you: boolean }[];
  aircraft: { id: string; tail_number: string }[];
  flights: Flight[];
};

export type LinkedCalendar = {
  id: string;
  name: string;
  /** Only the site it is on: the link itself is private and never comes back. */
  host: string;
  /** Every event is a flight of this aircraft. null or missing: matched by tail number. */
  aircraft_id?: string | null;
  last_ok_at: string | null;
  last_error: string | null;
  matched: number;
  skipped: number;
};

/** What a calendar was found to hold. */
export type CalendarFound = { matched?: number; skipped?: number; examples?: string[] };

export const DAY = 24 * 60;

export function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** 810 is "13:30". Past midnight it starts again: 1500 is "01:00". */
export function timeOf(minutes: number): string {
  const m = ((Math.round(minutes) % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Whole days from one date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export const endDateOf = (f: Pick<Flight, "date" | "ends_next_day">) => (f.ends_next_day ? addDays(f.date, 1) : f.date);

/** Minutes from the midnight that starts a day. */
export type Span = { from: number; to: number };

/** The part of a flight that falls on `day`, or null when none does. */
export function spanOn(f: Pick<Flight, "date" | "start" | "end" | "ends_next_day">, day: string): Span | null {
  const from = daysBetween(day, f.date) * DAY + minutesOf(f.start);
  const to = daysBetween(day, endDateOf(f)) * DAY + minutesOf(f.end);
  if (to <= 0 || from >= DAY || to <= from) return null;
  return { from: Math.max(0, from), to: Math.min(DAY, to) };
}

/** The hours across the top: 7 to 20, and more when a flight or the time now needs it. */
export function hoursFor(spans: Span[], now: number | null): { from: number; to: number } {
  let from = 7, to = 20;
  for (const s of spans) {
    from = Math.min(from, Math.floor(s.from / 60));
    to = Math.max(to, Math.ceil(s.to / 60));
  }
  if (now !== null) {
    from = Math.min(from, Math.floor(now / 60));
    to = Math.max(to, Math.min(24, Math.floor(now / 60) + 1));
  }
  return { from, to };
}

/** Where a minute falls between the first and last hour, 0 to 100. */
export function percentAt(minute: number, hours: { from: number; to: number }): number {
  const p = ((minute - hours.from * 60) / ((hours.to - hours.from) * 60)) * 100;
  return Math.min(100, Math.max(0, p));
}

/**
 * Bookings that overlap go under each other. Gives each span its line, in the
 * order they came in, and how many lines there are.
 */
export function linesOf(spans: Span[]): { line: number[]; count: number } {
  const ends: number[] = [];
  const line = new Array<number>(spans.length).fill(0);
  const order = spans.map((_, i) => i).sort((a, b) => spans[a].from - spans[b].from || spans[a].to - spans[b].to);
  for (const i of order) {
    let at = ends.findIndex((end) => end <= spans[i].from);
    if (at < 0) at = ends.length;
    ends[at] = spans[i].to;
    line[i] = at;
  }
  return { line, count: Math.max(1, ends.length) };
}

const STEP = 30;
const USUAL_LENGTH = 120;

/** The half hour under a point `fraction` (0 to 1) of the way across. */
export function slotAt(fraction: number, hours: { from: number; to: number }): number {
  const first = hours.from * 60, last = hours.to * 60 - STEP;
  const at = first + Math.min(1, Math.max(0, fraction)) * (hours.to - hours.from) * 60;
  return Math.min(last, Math.max(first, Math.floor(at / STEP) * STEP));
}

/** Two hours from `start`, or until the aircraft's next booking if that is sooner. */
export function endFor(start: number, busy: Span[]): number {
  const next = busy.filter((s) => s.from > start).reduce((min, s) => Math.min(min, s.from), Infinity);
  return Math.min(start + USUAL_LENGTH, next);
}

/** The first free half hour from `after` on, for a flight added without pointing at a time. */
export function freeFrom(after: number, busy: Span[]): number {
  let at = Math.ceil(after / STEP) * STEP;
  for (const s of [...busy].sort((a, b) => a.from - b.from)) {
    if (s.from < at + STEP && s.to > at) at = Math.ceil(s.to / STEP) * STEP;
  }
  return Math.min(at, DAY - STEP);
}

/** A row for each aircraft, and for any aircraft only a flight knows about. */
export function rowsOf(data: Pick<FlightsData, "aircraft">, flights: Flight[]): { id: string; tail: string; flights: Flight[] }[] {
  const rows = data.aircraft.map((a) => ({ id: a.id, tail: a.tail_number, flights: [] as Flight[] }));
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const f of flights) {
    let row = byId.get(f.aircraft_id);
    if (!row) { row = { id: f.aircraft_id, tail: f.tail, flights: [] }; byId.set(row.id, row); rows.push(row); }
    row.flights.push(f);
  }
  return rows;
}

/** One day's flights by when they start. Those still going from the day before come first. */
export function byStart(flights: Flight[], day: string): { key: string; label: string; flights: Flight[] }[] {
  const groups = new Map<string, Flight[]>();
  const sorted = [...flights].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.tail.localeCompare(b.tail));
  for (const f of sorted) {
    const key = f.date < day ? "before" : f.start;
    const g = groups.get(key);
    if (g) g.push(f); else groups.set(key, [f]);
  }
  return [...groups].map(([key, list]) => ({ key, label: key === "before" ? "From the day before" : key, flights: list }));
}

export const STATUS: Record<FlightStatus, string> = {
  scheduled: "Scheduled",
  out: "Out",
  back: "Back",
  overdue: "Overdue",
  not_seen: "Not seen",
};

/** A status this page does not know yet reads as Scheduled. */
export const statusOf = (f: Pick<Flight, "status">): FlightStatus => (f.status in STATUS ? (f.status as FlightStatus) : "scheduled");

/** A moment as the airport's clock shows it, "16:04", or "" when there is none. */
export function clockThere(iso: string | null | undefined, timezone: string): string {
  const d = parseUtc(iso);
  return d ? d.toLocaleTimeString("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }) : "";
}

/** The same with the day in front when it is not today: "Dec 30, 16:04". */
export function momentThere(iso: string | null | undefined, timezone: string, today: string): string {
  const d = parseUtc(iso);
  if (!d) return "";
  const date = d.toLocaleDateString("en-CA", { timeZone: timezone });
  const time = clockThere(iso, timezone);
  return date === today ? time : `${dateText(date, { month: "short", day: "numeric" })}, ${time}`;
}

/** What has been seen of a flight, in a sentence. */
export function statusLine(f: Flight, timezone: string): string {
  const left = clockThere(f.departed_at, timezone);
  const back = clockThere(f.returned_at, timezone);
  switch (statusOf(f)) {
    case "out": return left ? `Out since ${left}.` : "Out now.";
    case "back": return left && back ? `Left ${left}, back ${back}.` : back ? `Back ${back}.` : "Back.";
    case "overdue": return `${left ? `Out since ${left}. ` : ""}Not seen landing back yet.`;
    case "not_seen": return "FinalPing did not see this aircraft leave.";
    default: return "";
  }
}

/** "due back 16:00", with the day when that was not today. */
export function dueText(f: Flight, today: string): string {
  const date = endDateOf(f);
  if (date === today) return `due back ${f.end}`;
  if (date === addDays(today, -1)) return `due back ${f.end} yesterday`;
  return `due back ${f.end} on ${dateText(date, { month: "short", day: "numeric" })}`;
}

export const timesText = (f: Flight) => `${f.start}–${f.end}`;
export const nextDay = (f: Flight) => (f.ends_next_day ? " the next day" : "");

export const AFTER_CHOICES = [0, 15, 30, 60];
export const afterText = (minutes: number) => (minutes ? `${minutes} minutes after the end time` : "at the end time");

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
