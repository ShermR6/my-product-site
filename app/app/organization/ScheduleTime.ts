// Dates and shifts for the schedule. A date is "YYYY-MM-DD" and a time is
// "HH:MM", both at the home airport: nothing here uses the browser's own zone.

import type { OrgShift } from "../_lib/types";

/** Monday is 0, as the backend counts. Calendars here start on Sunday. */
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const SUNDAY_FIRST = [6, 0, 1, 2, 3, 4, 5];
/** The backend takes changes from yesterday to a year ahead. */
const DAYS_AHEAD = 366;

const asDate = (date: string) => new Date(`${date}T12:00:00Z`);

export function addDays(date: string, days: number): string {
  const d = asDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 is Monday. */
export const weekdayOf = (date: string) => (asDate(date).getUTCDay() + 6) % 7;

/** The first of the month, `months` away from the one `date` is in. */
export function monthOf(date: string, months = 0): string {
  const d = asDate(`${date.slice(0, 7)}-01`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** Whole weeks, Sunday to Saturday, that hold the month starting on `month`. */
export function weeksOf(month: string): string[][] {
  const end = monthOf(month, 1);
  const weeks: string[][] = [];
  for (let day = addDays(month, -asDate(month).getUTCDay()); day < end; day = addDays(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
  }
  return weeks;
}

export function dateText(date: string, options: Intl.DateTimeFormatOptions): string {
  return asDate(date).toLocaleDateString([], { timeZone: "UTC", ...options });
}

export const longDate = (date: string) => dateText(date, { weekday: "long", month: "long", day: "numeric" });
export const monthText = (month: string) => dateText(month, { month: "long", year: "numeric" });

export const firstToChange = (today: string) => addDays(today, -1);
export const lastToChange = (today: string) => addDays(today, DAYS_AHEAD);
export const canChangeDate = (date: string, today: string) => date >= firstToChange(today) && date <= lastToChange(today);

export const overnight = (s: { start: string; end: string }) => s.end <= s.start;

/** The time at the airport, "HH:MM". */
export function clockAt(timezone: string): string {
  return new Date().toLocaleTimeString("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit" });
}

/** Whether a shift is running, at `clock` on `today`. One that started yesterday may be. */
export function running(s: OrgShift, today: string, clock: string): boolean {
  if (s.date === today) return s.start <= clock && (overnight(s) || clock < s.end);
  return overnight(s) && s.date === addDays(today, -1) && clock < s.end;
}

/** "Every Monday and Friday until Jan 30", or "" for a single date. */
export function repeatText(s: OrgShift): string {
  if (!s.repeat.length) return "";
  const days = SUNDAY_FIRST.filter((d) => s.repeat.includes(d));
  const names = days.map((d) => (days.length > 2 ? WEEKDAYS[d].slice(0, 3) : WEEKDAYS[d]));
  const said = days.length === 7 ? "day" : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return `Every ${said}${s.until ? ` until ${dateText(s.until, { month: "short", day: "numeric" })}` : ""}`;
}
