// Dates and shifts for the schedule. A date is "YYYY-MM-DD" and a time is
// "HH:MM", both at the home airport: nothing here uses the browser's own zone.

import type { OrgSchedule, Shift } from "../_lib/types";

export type SchedulePerson = OrgSchedule["members"][number];
export type ScheduleDay = SchedulePerson["days"][number];

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const MAX_SHIFTS = 4;
export const NEW_SHIFT: Shift = { start: "08:00", end: "17:00" };
/** The backend takes changes from yesterday to a year ahead. */
const DAYS_AHEAD = 366;

const asDate = (date: string) => new Date(`${date}T12:00:00Z`);

export function addDays(date: string, days: number): string {
  const d = asDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function mondayOf(date: string): string {
  return addDays(date, -((asDate(date).getUTCDay() + 6) % 7));
}

export function dateText(date: string, options: Intl.DateTimeFormatOptions): string {
  return asDate(date).toLocaleDateString([], { timeZone: "UTC", ...options });
}

export const longDate = (date: string) => dateText(date, { weekday: "long", month: "long", day: "numeric" });

export function weekText(start: string): string {
  const day = (d: string) => dateText(d, { month: "short", day: "numeric" });
  return `${day(start)} – ${day(addDays(start, 6))}`;
}

export function canChangeDate(date: string, today: string): boolean {
  return date >= addDays(today, -1) && date <= addDays(today, DAYS_AHEAD);
}

export const overnight = (s: Shift) => s.end <= s.start;
export const shiftText = (s: Shift) => `${s.start}–${s.end}${overnight(s) ? ", next day" : ""}`;
export const shiftsText = (shifts: Shift[]) => shifts.map(shiftText).join(" and ");
export const sortShifts = <T extends Shift>(shifts: T[]) => [...shifts].sort((a, b) => a.start.localeCompare(b.start));

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** What is wrong with one day's hours, as a sentence, or null. */
export function shiftProblem(shifts: Shift[]): string | null {
  if (shifts.some((s) => !/^\d\d:\d\d$/.test(s.start) || !/^\d\d:\d\d$/.test(s.end))) return "Fill in both times.";
  if (shifts.some((s) => s.start === s.end)) return "Start and end can't be the same time.";
  const sorted = sortShifts(shifts);
  for (let i = 1; i < sorted.length; i++) {
    const before = sorted[i - 1];
    const ends = minutes(before.end) + (overnight(before) ? 24 * 60 : 0);
    if (minutes(sorted[i].start) < ends) return "These hours overlap.";
  }
  return null;
}
