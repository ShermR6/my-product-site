"use client";

// Flights: who has which aircraft and when it is due back. A day at a time, or
// a month. The end of a flight is what the overdue alert goes by (flights.py in
// the tracker backend). Who works when is the Schedule on the Organization page.

import "../organization/schedule.css";
import "./flights.css";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useTracker } from "../_lib/store";
import { api, ApiError, errorText } from "../_lib/tracker";
import { Btn, Card, Empty, PageHead } from "../_components/kit";
import { addDays, canChangeDate, clockAt, longDate, monthOf, monthText, weeksOf } from "../organization/ScheduleTime";
import { Calendars, OverdueSetting } from "./Calendars";
import DayView, { type NewFlight } from "./DayView";
import { FlightDetails, FlightEditor } from "./FlightEditor";
import MonthView from "./MonthView";
import { OverdueBanner, useOverdue } from "./Overdue";
import type { Flight, FlightsData } from "./flights";

const REFRESH_MS = 60_000;

type Open = { what: "add"; slot?: NewFlight } | { what: "flight"; flight: Flight };

export default function FlightsPage() {
  const t = useTracker();
  const overdue = useOverdue();
  /** null: today at the airport, whatever day that becomes while the page is open. */
  const [day, setDay] = useState<string | null>(null);
  const [view, setView] = useState<"day" | "month">("day");
  const [got, setGot] = useState<{ range: string; data: FlightsData } | null>(null);
  const [failed, setFailed] = useState<{ missing: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  // Only the newest request may answer: a slow one for a day since left is dropped.
  const newest = useRef(0);

  // Until the airport's own date is known, the viewer's: at most a day off, which the days around it cover.
  const near = day ?? got?.data.today ?? new Date().toLocaleDateString("en-CA");
  const month = monthOf(near);
  const weeks = useMemo(() => weeksOf(month), [month]);
  const range = view === "month"
    ? `start=${weeks[0][0]}&end=${weeks[weeks.length - 1][6]}`
    : `start=${addDays(near, -2)}&end=${addDays(near, 1)}`;

  const load = useCallback(() => {
    const mine = ++newest.current;
    return api<FlightsData>(`org/flights?${range}`)
      .then((data) => { if (mine === newest.current) { setGot({ range, data }); setFailed(null); } })
      .catch((e) => { if (mine === newest.current) setFailed({ missing: e instanceof ApiError && e.status === 404, text: errorText(e) }); })
      .finally(() => { if (mine === newest.current) setSaving(false); });
  }, [range]);

  useEffect(() => {
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [load]);

  const close = useCallback(() => setOpen(null), []);
  const reload = () => { load(); overdue.reload(); };
  const saved = () => { setOpen(null); setSaving(true); reload(); };
  const pick = (flight: Flight) => setOpen({ what: "flight", flight });

  const place = t.airport?.airport_code || t.airport?.airport_name || "your airport";
  const data = got?.data;

  if (!data || t.hasAirport === false) {
    return (
      <div className="fa-page">
        <PageHead title="Flights" sub="Who has which aircraft, and when it is due back." />
        <Card>
          {t.hasAirport === false ? (
            <Empty title="Pick your airport first">
              Flights are in your airport&apos;s local time, and landing there is what counts as back.
              <div style={{ marginTop: 16 }}><Link className="fa-btn primary" href="/app/airport">Set up airport</Link></div>
            </Empty>
          ) : failed?.missing ? (
            <Empty title="Flights is not ready yet">
              It is on its way to your account. Look again in a few minutes. Your alerts are not affected.
              <div style={{ marginTop: 16 }} data-view-only><Btn onClick={load}>Look again</Btn></div>
            </Empty>
          ) : failed ? (
            <Empty title="Can't load the flights">
              {failed.text}
              <div style={{ marginTop: 16 }} data-view-only><Btn onClick={load}>Try again</Btn></div>
            </Empty>
          ) : <Empty title="Loading…" />}
        </Card>
      </div>
    );
  }

  const shown = day ?? data.today;
  const isToday = shown === data.today;
  const stale = saving || got.range !== range;
  const canAdd = data.aircraft.length > 0 && canChangeDate(shown, data.today);
  const zone = data.timezone.replace(/_/g, " ");
  const step = (by: number) => setDay(view === "month" ? monthOf(shown, by) : addDays(shown, by));
  const unit = view === "month" ? "month" : "day";
  const atToday = view === "month" ? month === monthOf(data.today) : isToday;

  return (
    <div className="fa-page">
      <PageHead title="Flights" sub={`Who has which aircraft, and when it is due back. All times are local time at ${place} (${zone}).`}>
        <Btn variant="primary" disabled={!data.aircraft.length} onClick={() => setOpen({ what: "add" })}><Plus size={15} aria-hidden="true" />Add flight</Btn>
      </PageHead>

      <OverdueBanner overdue={overdue} onPick={pick} />

      <Card>
        {/* Looking around is open to everyone, so none of this asks for a plan. */}
        <div className="fl-bar" data-view-only>
          <h2 className="fl-date" aria-live="polite">{view === "month" ? monthText(month) : longDate(shown)}</h2>
          <div className="fs-nav">
            <button type="button" className="fa-icon-btn" aria-label={`Previous ${unit}`} onClick={() => step(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
            <Btn small disabled={atToday} onClick={() => setDay(view === "month" ? data.today : null)}>Today</Btn>
            <button type="button" className="fa-icon-btn" aria-label={`Next ${unit}`} onClick={() => step(1)}><ChevronRight size={16} aria-hidden="true" /></button>
          </div>
          <input className="fa-input fl-pick" type="date" aria-label="Go to a date" value={shown} onChange={(e) => { if (e.target.value) setDay(e.target.value); }} />
          <div className="fa-seg" role="group" aria-label="Show">
            <button type="button" aria-pressed={view === "day"} onClick={() => setView("day")}>Day</button>
            <button type="button" aria-pressed={view === "month"} onClick={() => { setDay(shown); setView("month"); }}>Month</button>
          </div>
        </div>

        {failed && (
          <div className="fa-banner bad" role="alert" data-view-only style={{ margin: "14px 0 0" }}>
            <span style={{ flex: 1 }}>{failed.text}</span><Btn small onClick={load}>Try again</Btn>
          </div>
        )}

        {!data.aircraft.length && !data.flights.length ? (
          <Empty title="No aircraft yet">
            Add the aircraft you fly, then book them here.
            <div style={{ marginTop: 16 }}><Link className="fa-btn" href="/app/aircraft?add=1">Add aircraft</Link></div>
          </Empty>
        ) : view === "month" ? (
          <MonthView data={data} month={month} weeks={weeks} stale={stale} onPick={pick} onDay={(date) => { setDay(date); setView("day"); }} />
        ) : (
          <DayView
            key={shown} data={data} day={shown} clock={isToday ? clockAt(data.timezone) : null} stale={stale}
            canAdd={canAdd} onPick={pick} onAdd={(slot) => setOpen({ what: "add", slot })}
          />
        )}
        {data.aircraft.length > 0 && (
          <p className="fa-note" style={{ marginTop: 14 }}>
            {view === "month" ? "Choose a date to see that day."
              : <><span className="fa-hide-phone">Click an empty time to add a flight, or a flight to see or change it. </span>{data.can_edit_all ? "Everybody sees this schedule and can add their own flights." : "You can add flights for yourself, and change or delete your own."}</>}
          </p>
        )}
      </Card>

      <div className={`fa-grid ${data.can_edit_all ? "fa-cols-2" : ""}`} style={{ marginTop: 16, alignItems: "start" }}>
        <OverdueSetting data={data} place={place} onSaved={reload} />
        {data.can_edit_all && <Calendars data={data} onChanged={reload} />}
      </div>

      {open?.what === "add" && (
        <FlightEditor data={data} date={canAdd ? shown : data.today} slot={open.slot} onClose={close} onSaved={saved} />
      )}
      {open?.what === "flight" && (open.flight.can_change
        ? <FlightEditor data={data} flight={open.flight} date={open.flight.date} onClose={close} onSaved={saved} />
        : <FlightDetails data={data} flight={open.flight} onClose={close} onSaved={saved} />)}
    </div>
  );
}
