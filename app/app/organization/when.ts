// Who is working, and how to say when: pure helpers for the Organization page.

import { clock, parseUtc } from "../_lib/format";
import type { OrgMember, Working } from "../_lib/types";

/** Working or not. Falls back to the old on-duty time if the tracker does not say. */
export function workingOf(m: OrgMember): Working {
  return m.working ?? { on: !!m.on_duty_until, why: m.on_duty_until ? "manual" : null, until: m.on_duty_until, next: null };
}

/** A time zone the browser knows, or undefined for the viewer's own. */
function zone(tz: string | undefined): string | undefined {
  if (!tz) return undefined;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return tz; }
  catch { return undefined; }
}

function dateIn(d: Date, tz: string | undefined): string {
  return d.toLocaleDateString("en-CA", { timeZone: zone(tz) });
}

function clockIn(d: Date, tz: string | undefined): string {
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: zone(tz) });
}

/** "17:00". A shift ends at the airport's time, like the schedule; switched on by hand, at the viewer's. */
export function untilText(w: Working, tz: string | undefined): string {
  const d = parseUtc(w.until);
  if (!d) return "";
  return w.why === "shift" ? clockIn(d, tz) : clock(d);
}

/** When a shift starts, at the airport: "today 13:00", "tomorrow 08:00", "Mon 08:00". */
export function nextText(iso: string | null, tz: string | undefined, now: number): string {
  const d = parseUtc(iso);
  if (!d) return "";
  const at = clockIn(d, tz);
  const day = dateIn(d, tz);
  if (day === dateIn(new Date(now), tz)) return `today ${at}`;
  if (day === dateIn(new Date(now + 86_400_000), tz)) return `tomorrow ${at}`;
  const far = d.getTime() - now > 6 * 86_400_000;
  return `${d.toLocaleDateString([], { weekday: "short", ...(far ? { month: "short", day: "numeric" } : {}), timeZone: zone(tz) })} ${at}`;
}

/** "Dec 16", with the year when it is not this one. */
export function dateText(iso: string | null): string {
  const d = parseUtc(iso);
  if (!d) return "";
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString([], { month: "short", day: "numeric", ...(thisYear ? {} : { year: "numeric" }) });
}

/** Scroll to a part of the page, and put the cursor in its first field if asked. */
export function goTo(id: string, focus = false) {
  const el = document.getElementById(id);
  if (!el) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  if (focus) el.querySelector<HTMLElement>("input, select, button")?.focus({ preventScroll: true });
}
