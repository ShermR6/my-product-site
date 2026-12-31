"use client";

// A month of flights, in the calendar the staff schedule uses (schedule.css).
// Choosing a date opens that day.

import { dateText, longDate, monthOf, monthText, SUNDAY_FIRST, WEEKDAYS } from "../organization/ScheduleTime";
import { count, STATUS, statusOf, timesText, type Flight, type FlightsData } from "./flights";

/** Flights shown in one square before "2 more". */
const FIT = 3;

export default function MonthView({ data, month, weeks, stale, onDay, onPick }: {
  data: FlightsData; month: string; weeks: string[][]; stale: boolean;
  onDay: (date: string) => void; onPick: (f: Flight) => void;
}) {
  const on = new Map<string, Flight[]>();
  for (const f of [...data.flights].sort((a, b) => a.start.localeCompare(b.start) || a.tail.localeCompare(b.tail))) {
    const day = on.get(f.date);
    if (day) day.push(f); else on.set(f.date, [f]);
  }
  return (
    <table className="fs-cal" aria-busy={stale} data-stale={stale || undefined}>
      <caption className="fs-hidden">Flights, {monthText(month)}</caption>
      <thead>
        <tr>{SUNDAY_FIRST.map((d) => <th key={d} scope="col" aria-label={WEEKDAYS[d]}>{WEEKDAYS[d].slice(0, 3)}</th>)}</tr>
      </thead>
      <tbody>
        {weeks.map((week) => (
          <tr key={week[0]}>
            {week.map((date) => {
              const flights = on.get(date) ?? [];
              const shown = flights.length > FIT ? flights.slice(0, FIT - 1) : flights;
              const today = date === data.today;
              return (
                <td key={date} data-today={today || undefined} data-other={monthOf(date) !== month || undefined}>
                  <button
                    type="button" className="fs-day" aria-current={today ? "date" : undefined}
                    aria-label={`${longDate(date)}, ${flights.length ? count(flights.length, "flight") : "no flights"}`} onClick={() => onDay(date)}
                  >
                    <span className="fs-date">{dateText(date, { day: "numeric" })}</span>
                    {flights.length > 0 && <span className="fs-count" aria-hidden="true">{flights.length}</span>}
                  </button>
                  {shown.length > 0 && (
                    <div className="fs-chips">
                      {shown.map((f) => (
                        <button
                          key={f.id} type="button" className="fs-chip fl-chip" data-status={statusOf(f)} disabled={stale} onClick={() => onPick(f)}
                          title={`${f.tail}, ${f.who || "Booked"}, ${timesText(f)}, ${STATUS[statusOf(f)]}`}
                          aria-label={`${f.tail}, ${f.who || "nobody named"}, ${longDate(date)}, ${f.start} to ${f.end}, ${STATUS[statusOf(f)]}`}
                        >
                          <span className="fs-chip-name mono">{f.tail}</span>
                          <span className="fs-chip-time">{statusOf(f) === "overdue" ? "Overdue" : timesText(f)}</span>
                        </button>
                      ))}
                      {flights.length > shown.length && (
                        <button type="button" className="fs-more" onClick={() => onDay(date)}>{flights.length - shown.length} more</button>
                      )}
                    </div>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
