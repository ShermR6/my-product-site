"use client";

// One day. On a wide screen: a row per aircraft with the hours across. On a
// phone: the same flights as a list by start time.

import { useState } from "react";
import { Plus } from "lucide-react";
import { Empty, Tail } from "../_components/kit";
import { longDate } from "../organization/ScheduleTime";
import {
  byStart, count, endFor, freeFrom, hoursFor, linesOf, minutesOf, nextDay, percentAt, rowsOf, slotAt, spanOn,
  STATUS, statusOf, timeOf, timesText, type Flight, type FlightsData, type Span,
} from "./flights";

export type NewFlight = { aircraft_id: string; start: string; end: string };

const LINE_PX = 58;

const spoken = (f: Flight) => `${f.tail}, ${f.who || "nobody named"}, ${f.start} to ${f.end}${nextDay(f)}, ${STATUS[statusOf(f)]}`;

export default function DayView({ data, day, clock, stale, canAdd, onAdd, onPick }: {
  data: FlightsData; day: string;
  /** The time at the airport, "HH:MM", when `day` is today. */
  clock: string | null;
  stale: boolean; canAdd: boolean;
  onAdd: (f: NewFlight) => void; onPick: (f: Flight) => void;
}) {
  /** The empty half hour under the pointer. */
  const [over, setOver] = useState<{ row: string; at: number } | null>(null);

  const shown = data.flights.flatMap((f) => { const span = spanOn(f, day); return span ? [{ f, span }] : []; });
  const spans = new Map(shown.map(({ f, span }) => [f.id, span]));
  const flights = shown.map(({ f }) => f);
  const now = clock ? minutesOf(clock) : null;
  const hours = hoursFor(shown.map((s) => s.span), now);
  const ticks = Array.from({ length: hours.to - hours.from }, (_, i) => hours.from + i);
  // The time now sits among the hours: the ones it would cover are left out.
  const labels = ticks.filter((h) => now === null || h * 60 <= now - 80 || h * 60 >= now + 25);
  const nowAt = now === null ? null : percentAt(now, hours);
  const open = canAdd && !stale;

  const add = (row: string, start: number, busy: Span[]) => onAdd({ aircraft_id: row, start: timeOf(start), end: timeOf(endFor(start, busy)) });
  const pointAt = (e: React.MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return slotAt((e.clientX - box.left) / box.width, hours);
  };

  return (
    <>
      <div className="fl-grid" data-stale={stale || undefined} aria-busy={stale} style={{ "--hours": ticks.length } as React.CSSProperties}>
        <div className="fl-hours" aria-hidden="true">
          <span />
          <div>
            {labels.map((h) => <span key={h} style={{ left: `${percentAt(h * 60, hours)}%` }}>{String(h).padStart(2, "0")}:00</span>)}
            {nowAt !== null && <span className="fl-now-time" style={{ left: `${nowAt}%` }}>{clock}</span>}
          </div>
        </div>
        {rowsOf(data, flights).map((row) => {
          const busy = row.flights.map((f) => spans.get(f.id)!);
          const { line, count: lines } = linesOf(busy);
          return (
            <div key={row.id} className="fl-row" role="group" aria-label={row.tail}>
              <div className="fl-tail">
                <Tail>{row.tail}</Tail>
                <span className="fa-note">{row.flights.length ? count(row.flights.length, "flight") : "Free"}</span>
              </div>
              <div className="fl-track" style={{ height: lines * LINE_PX + 10 }}>
                {/* The whole row is one button, so the keyboard has one stop per aircraft and not one per hour. */}
                {open && (
                  <button
                    type="button" className="fl-slot" aria-label={`Add a flight with ${row.tail}`}
                    onMouseMove={(e) => { const at = pointAt(e); if (over?.row !== row.id || over.at !== at) setOver({ row: row.id, at }); }}
                    onMouseLeave={() => setOver(null)}
                    // detail 0: pressed with the keyboard, so there is no place to read a time from.
                    onClick={(e) => add(row.id, e.detail === 0 ? freeFrom(now ?? 9 * 60, busy) : pointAt(e), busy)}
                  >
                    {over?.row === row.id && (
                      <span className="fl-ghost" style={{ left: `${percentAt(over.at, hours)}%` }}><Plus size={12} aria-hidden="true" />{timeOf(over.at)}</span>
                    )}
                  </button>
                )}
                {nowAt !== null && <span className="fl-now" style={{ left: `${nowAt}%` }} aria-hidden="true" />}
                {row.flights.map((f, i) => {
                  const left = percentAt(busy[i].from, hours);
                  return (
                    <button
                      key={f.id} type="button" className="fl-block" data-status={statusOf(f)} disabled={stale}
                      title={`${f.who ? `${f.who}, ` : ""}${timesText(f)}${nextDay(f)}, ${STATUS[statusOf(f)]}${f.note ? `\n${f.note}` : ""}`}
                      aria-label={spoken(f)} onClick={() => onPick(f)}
                      style={{ left: `${left}%`, width: `calc(${percentAt(busy[i].to, hours) - left}% - 2px)`, top: 5 + line[i] * LINE_PX, height: LINE_PX - 4 }}
                    >
                      <span className="fl-who">{f.who || "Booked"}</span>
                      <span className="fl-status">{STATUS[statusOf(f)]}</span>
                      <span className="fl-times">{timesText(f)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="fl-agenda" data-stale={stale || undefined} aria-busy={stale}>
        {!flights.length && <Empty title="No flights">Nothing is booked on {longDate(day)}.</Empty>}
        {byStart(flights, day).map((g) => (
          <section key={g.key} className="fl-group">
            <h3 className={g.key === "before" ? undefined : "mono"}>{g.label}</h3>
            {g.flights.map((f) => (
              <button key={f.id} type="button" className="fl-item" data-status={statusOf(f)} disabled={stale} aria-label={spoken(f)} onClick={() => onPick(f)}>
                <span className="fl-item-text">
                  <span><Tail>{f.tail}</Tail> <span className="fl-who">{f.who || "Booked"}</span></span>
                  <span className="fa-note">{timesText(f)}{nextDay(f)}{f.note ? ` · ${f.note}` : ""}</span>
                </span>
                <span className="fl-status">{STATUS[statusOf(f)]}</span>
              </button>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
