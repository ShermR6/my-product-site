"use client";

// Who works when: a week at a time, everyone in the organization down the
// side. Admins set usual weekly hours and change single dates; members see the
// same week. The tracker backend decides who is working from this (schedule.py).

import "./schedule.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { useTracker } from "../_lib/store";
import { api, errorText } from "../_lib/tracker";
import type { Org, OrgSchedule } from "../_lib/types";
import { Btn, Card, Empty } from "../_components/kit";
import { DayEditor, WeeklyEditor } from "./ScheduleEditors";
import {
  addDays, canChangeDate, dateText, longDate, mondayOf, overnight, shiftsText, sortShifts, weekText, type ScheduleDay, type SchedulePerson,
} from "./ScheduleTime";

type Editing = { person: SchedulePerson; day?: ScheduleDay; weekday?: number };

export default function Schedule({ org, reload }: { org: Org; reload: () => Promise<void> }) {
  const t = useTracker();
  const [data, setData] = useState<OrgSchedule | null>(null);
  /** The Monday asked for. null: the week today is in. */
  const [week, setWeek] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [started, setStarted] = useState(false);
  // Only the newest request may answer: a slow one for a week since left is dropped.
  const newest = useRef(0);
  const scroller = useRef<HTMLDivElement | null>(null);

  const load = useCallback((start: string | null) => {
    const mine = ++newest.current;
    return api<OrgSchedule>(start ? `org/schedule?start=${start}` : "org/schedule")
      .then((s) => { if (mine === newest.current) { setData(s); setErr(""); } })
      .catch((e) => { if (mine === newest.current) setErr(errorText(e)); })
      .finally(() => { if (mine === newest.current) setLoading(false); });
  }, []);

  // Again when people join or leave, so the rows match the list of people.
  const people = org.members.map((m) => m.id).join();
  useEffect(() => { load(week); }, [load, week, people]);

  // On a phone the week is wider than the screen: start at today.
  const shownWeek = data?.week_start;
  useEffect(() => {
    const box = scroller.current;
    const today = box?.querySelector<HTMLElement>("th[aria-current=date]");
    const names = box?.querySelector<HTMLElement>("thead th");
    if (box) box.scrollLeft = today && names ? today.offsetLeft - names.offsetWidth : 0;
  }, [shownWeek]);

  const go = (start: string | null) => { if (start !== week) { setWeek(start); setLoading(true); } };
  const retry = () => { setLoading(true); setErr(""); load(week); };
  const saved = () => { setEditing(null); setLoading(true); load(week); reload(); };

  if (!data) {
    return (
      <Card title="Schedule">
        <Empty title={err ? "Can't load the schedule" : "Loading…"}>
          {err && <><p>{err}</p><div style={{ marginTop: 14 }}><Btn onClick={retry}>Try again</Btn></div></>}
        </Empty>
      </Card>
    );
  }

  const editor = editing && (editing.day && editing.weekday !== undefined
    ? <DayEditor person={editing.person} day={editing.day} weekday={editing.weekday} onClose={() => setEditing(null)} onSaved={saved} />
    : <WeeklyEditor person={editing.person} onClose={() => setEditing(null)} onSaved={saved} />);

  const anything = org.has_schedule || data.members.some((m) => m.weekly.length > 0 || m.days.some((d) => d.own));
  if (!anything && !started) {
    return (
      <Card title="Schedule">
        <Empty title="No working hours yet">
          <p style={{ maxWidth: 460, margin: "0 auto" }}>
            {data.can_edit
              ? "Set the hours each person usually works. FinalPing then puts them on duty and takes them off by itself, and you can change any single date."
              : "When an admin sets working hours, you'll see here who works when."}
          </p>
          {data.can_edit && (
            <div style={{ marginTop: 14 }}>
              <Btn variant="primary" onClick={() => { setStarted(true); if (data.members.length === 1) setEditing({ person: data.members[0] }); }}>
                Set working hours
              </Btn>
            </div>
          )}
        </Empty>
        {editor}
      </Card>
    );
  }

  const thisWeek = mondayOf(data.today);
  const monday = week ?? thisWeek;
  const dates = Array.from({ length: 7 }, (_, i) => addDays(data.week_start, i));
  const working = new Set(org.members.filter((m) => m.working?.on).map((m) => m.id));
  const place = t.airport?.airport_code || t.airport?.airport_name;

  return (
    <Card title="Schedule" note={weekText(monday)}>
      <div className="fs-bar">
        <p className="fa-note">
          {place ? `Times are local at ${place} (${data.timezone.replace(/_/g, " ")}).` : `Times are in ${data.timezone.replace(/_/g, " ")}.`}
          {data.can_edit && " Click a name to set their usual week, or a day to change just that date."}
        </p>
        <div className="fs-nav">
          <button type="button" className="fa-icon-btn" aria-label="Previous week" onClick={() => go(addDays(monday, -7))}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <Btn small disabled={monday === thisWeek} onClick={() => go(null)}>This week</Btn>
          <button type="button" className="fa-icon-btn" aria-label="Next week" onClick={() => go(addDays(monday, 7))}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {err && (
        <div className="fa-banner bad" role="alert" style={{ marginTop: 12 }}>
          <span style={{ flex: 1 }}>{err}</span><Btn small onClick={retry}>Try again</Btn>
        </div>
      )}

      {/* Dimmed and closed to changes while it still shows the week before. */}
      <div ref={scroller} className="fs-scroll" aria-busy={loading} data-stale={loading || !!err || undefined}>
        <table className="fs-week">
          <caption className="fs-hidden">Working hours, {weekText(data.week_start)}</caption>
          <thead>
            <tr>
              <th scope="col"><span className="fs-hidden">Person</span></th>
              {dates.map((d) => (
                <th key={d} scope="col" aria-current={d === data.today ? "date" : undefined}>
                  {dateText(d, { weekday: "short" })} <span>{dateText(d, { day: "numeric" })}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.members.map((m) => {
              const on = working.has(m.id);
              const name = (
                <>
                  <span className={`fa-dot ${on ? "live" : "hollow"}`} aria-hidden="true" />
                  <span className="fs-name">{m.name}{m.you && <span className="fa-note"> (you)</span>}</span>
                  {on && <span className="fs-hidden">, working now</span>}
                </>
              );
              return (
                <tr key={m.id}>
                  <th scope="row">
                    {data.can_edit ? (
                      <button type="button" className="fs-person" disabled={loading || !!err} title={`Set ${m.you ? "your" : `${m.name}'s`} usual week`} onClick={() => setEditing({ person: m })}>
                        {name}<Pencil size={12} aria-hidden="true" /><span className="fs-hidden">, set usual week</span>
                      </button>
                    ) : <span className="fs-person">{name}</span>}
                  </th>
                  {m.days.map((d, i) => {
                    const today = d.date === data.today;
                    const says = d.off ? "Day off" : d.shifts.length ? shiftsText(sortShifts(d.shifts)) : "No hours";
                    const cell = <Hours day={d} />;
                    return (
                      <td key={d.date} data-today={today || undefined} data-working={(today && on && d.shifts.length > 0) || undefined}>
                        {data.can_edit && canChangeDate(d.date, data.today) ? (
                          <button type="button" className="fs-cell" disabled={loading || !!err}
                            aria-label={`${m.name}, ${longDate(d.date)}: ${says}${d.own ? ", this date only" : ""}. Change`}
                            onClick={() => setEditing({ person: m, day: d, weekday: i })}>
                            {cell}{!d.off && !d.shifts.length && <Plus className="fs-add" size={14} aria-hidden="true" />}
                          </button>
                        ) : <div className="fs-cell">{cell}</div>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {data.members.some((m) => m.days.some((d) => d.own)) && (
        <p className="fa-note fs-key"><span className="fs-own" aria-hidden="true" />Different from the usual week</p>
      )}
      {editor}
    </Card>
  );
}

function Hours({ day }: { day: ScheduleDay }) {
  return (
    <>
      {day.off ? <span className="fs-off">Off</span> : sortShifts(day.shifts).map((s) => (
        <span key={s.start} className="fs-hours mono">
          {s.start}–{s.end}{overnight(s) && <small>next day</small>}
        </span>
      ))}
      {day.own && <><span className="fs-own" aria-hidden="true" /><span className="fs-hidden"> (this date only)</span></>}
    </>
  );
}
