"use client";

// Who works when: a month at a time. Pick a person to see only their shifts,
// or everyone. Admins add, change and delete shifts; members see the same
// calendar. The tracker backend decides who is working from this (schedule.py).

import "./schedule.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useTracker } from "../_lib/store";
import { api, errorText } from "../_lib/tracker";
import type { Org, OrgSchedule, OrgShift } from "../_lib/types";
import { Btn, Card, Empty } from "../_components/kit";
import { ClearSchedule, DayShifts, ShiftEditor } from "./ScheduleEditors";
import {
  canChangeDate, clockAt, dateText, longDate, monthOf, monthText, overnight, running, SUNDAY_FIRST, WEEKDAYS, weeksOf,
} from "./ScheduleTime";

/** Shifts shown in one square before "2 more". */
const FIT = 3;

type Open =
  | { what: "add"; date: string }
  | { what: "change"; shift: OrgShift }
  | { what: "day"; date: string }
  | { what: "clear" };

export default function Schedule({ org, reload }: { org: Org; reload: () => Promise<void> }) {
  const t = useTracker();
  const [data, setData] = useState<OrgSchedule | null>(null);
  /** The first of the month on screen. Starts at the viewer's own; the airport's may differ for a few hours. */
  const [month, setMonth] = useState(() => monthOf(new Date().toLocaleDateString("en-CA")));
  const [who, setWho] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<Open | null>(null);
  // Only the newest request may answer: a slow one for a month since left is dropped.
  const newest = useRef(0);

  const weeks = useMemo(() => weeksOf(month), [month]);
  const load = useCallback(() => {
    const mine = ++newest.current;
    return api<OrgSchedule>(`org/shifts?start=${weeks[0][0]}&end=${weeks[weeks.length - 1][6]}`)
      .then((s) => { if (mine === newest.current) { setData(s); setErr(""); } })
      .catch((e) => { if (mine === newest.current) setErr(errorText(e)); })
      .finally(() => { if (mine === newest.current) setLoading(false); });
  }, [weeks]);

  // Again when people join or leave, so the list matches the people below.
  const people = org.members.map((m) => m.id).join();
  useEffect(() => { load(); }, [load, people]);

  const go = (to: string) => { if (to !== month) { setMonth(to); setLoading(true); } };
  const retry = () => { setLoading(true); setErr(""); load(); };
  const close = useCallback(() => setOpen(null), []);
  const saved = () => { setOpen(null); setLoading(true); load(); reload(); };

  if (!data) {
    return (
      <Card title="Schedule">
        <Empty title={err ? "Can't load the schedule" : "Loading…"}>
          {err && <><p>{err}</p><div style={{ marginTop: 14 }}><Btn onClick={retry}>Try again</Btn></div></>}
        </Empty>
      </Card>
    );
  }

  const person = data.members.find((m) => m.id === who) ?? null;
  const working = new Set(org.members.filter((m) => m.working?.on).map((m) => m.id));
  const nameOf = new Map(data.members.map((m) => [m.id, m.name]));
  // The squares are narrow: first names, unless two people share one.
  const firsts = data.members.map((m) => m.name.split(" ")[0]);
  const shortName = new Map(data.members.map((m, i) => [m.id, firsts.filter((f) => f === firsts[i]).length > 1 ? m.name : firsts[i]]));
  const on = new Map<string, OrgShift[]>();
  for (const s of data.shifts) {
    if (person && s.member_id !== person.id) continue;
    const day = on.get(s.date);
    if (day) day.push(s); else on.set(s.date, [s]);
  }
  const clock = clockAt(data.timezone);
  const stale = loading || !!err;
  const place = t.airport?.airport_code || t.airport?.airport_name;
  const zone = data.timezone.replace(/_/g, " ");
  const canChange = (date: string) => data.can_edit && canChangeDate(date, data.today);
  const pick = (s: OrgShift) => setOpen(canChange(s.date) ? { what: "change", shift: s } : { what: "day", date: s.date });

  return (
    <Card title="Schedule" note={place ? `Local time at ${place} (${zone})` : `Times are in ${zone}`}>
      <div className="fs-layout">
        <div className="fs-people" role="group" aria-label="Whose shifts to show">
          <button type="button" className="fs-person" aria-pressed={!person} onClick={() => setWho(null)}>Everyone</button>
          {data.members.map((m) => (
            <button key={m.id} type="button" className="fs-person" aria-pressed={person?.id === m.id} onClick={() => setWho(m.id)}>
              <span className={`fa-dot ${working.has(m.id) ? "live" : "hollow"}`} aria-hidden="true" />
              <span className="fs-name">{m.name}{m.you && " (you)"}</span>
              {working.has(m.id) && <span className="fs-hidden">, working now</span>}
            </button>
          ))}
        </div>

        <div className="fs-main">
          <div className="fs-bar">
            <h3 className="fs-month" aria-live="polite">{monthText(month)}</h3>
            <div className="fs-nav">
              <button type="button" className="fa-icon-btn" aria-label="Previous month" onClick={() => go(monthOf(month, -1))}>
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <Btn small disabled={month === monthOf(data.today)} onClick={() => go(monthOf(data.today))}>Today</Btn>
              <button type="button" className="fa-icon-btn" aria-label="Next month" onClick={() => go(monthOf(month, 1))}>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
            {data.can_edit && (
              <div className="fs-do">
                {person && <Btn small disabled={stale} onClick={() => setOpen({ what: "clear" })}>Delete schedule</Btn>}
                <Btn small variant="primary" disabled={stale} onClick={() => setOpen({ what: "add", date: data.today })}>
                  <Plus size={14} aria-hidden="true" />Add shift
                </Btn>
              </div>
            )}
          </div>

          {err && (
            <div className="fa-banner bad" role="alert" style={{ marginTop: 12 }}>
              <span style={{ flex: 1 }}>{err}</span><Btn small onClick={retry}>Try again</Btn>
            </div>
          )}

          {/* Dimmed and closed to changes while it still shows what was there before. */}
          <table className="fs-cal" aria-busy={loading} data-stale={stale || undefined}>
            <caption className="fs-hidden">{person ? `${person.name}'s shifts` : "Everyone's shifts"}, {monthText(month)}</caption>
            <thead>
              <tr>{SUNDAY_FIRST.map((d) => <th key={d} scope="col" aria-label={WEEKDAYS[d]}>{WEEKDAYS[d].slice(0, 3)}</th>)}</tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr key={week[0]}>
                  {week.map((date) => {
                    const shifts = on.get(date) ?? [];
                    const shown = shifts.length > FIT ? shifts.slice(0, FIT - 1) : shifts;
                    const today = date === data.today;
                    const count = shifts.length === 1 ? "1 shift" : shifts.length ? `${shifts.length} shifts` : "no shifts";
                    return (
                      <td key={date} data-today={today || undefined} data-other={monthOf(date) !== month || undefined}>
                        {/* The whole square: adds a shift, or lists the day when there is something to see. */}
                        <button
                          type="button" className="fs-day" disabled={stale || (!shifts.length && !canChange(date))}
                          aria-current={today ? "date" : undefined}
                          aria-label={`${longDate(date)}, ${count}${shifts.length ? "" : ". Add a shift"}`}
                          onClick={() => setOpen(shifts.length ? { what: "day", date } : { what: "add", date })}
                        >
                          <span className="fs-date">{dateText(date, { day: "numeric" })}</span>
                          {canChange(date) && !shifts.length && <Plus className="fs-add" size={14} aria-hidden="true" />}
                          {shifts.length > 0 && <span className="fs-count" aria-hidden="true">{shifts.length}</span>}
                        </button>
                        {shown.length > 0 && (
                          <div className="fs-chips">
                            {shown.map((s) => (
                              <button
                                key={s.id} type="button" className="fs-chip" disabled={stale} onClick={() => pick(s)}
                                data-live={(working.has(s.member_id) && running(s, data.today, clock)) || undefined}
                                aria-label={`${nameOf.get(s.member_id)}, ${longDate(date)}, ${s.start} to ${s.end}${overnight(s) ? " the next day" : ""}`}
                              >
                                {!person && <span className="fs-chip-name">{shortName.get(s.member_id)}</span>}
                                <span className="fs-chip-time">{s.start}–{s.end}</span>
                              </button>
                            ))}
                            {shifts.length > shown.length && (
                              <button type="button" className="fs-more" disabled={stale} onClick={() => setOpen({ what: "day", date })}>
                                {shifts.length - shown.length} more
                              </button>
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

          <p className="fa-note fs-hint">
            {data.can_edit
              ? "Choose a date to add a shift, or a shift to change or delete it. Shifts put people on duty and take them off by themselves."
              : org.has_schedule === false ? "No shifts yet. When an admin adds them, you'll see here who works when." : "Choose a date to see who works that day."}
          </p>
        </div>
      </div>

      {open?.what === "add" && (
        <ShiftEditor data={data} date={open.date} who={person?.id ?? (data.members.length === 1 ? data.members[0].id : null)} onClose={close} onSaved={saved} />
      )}
      {open?.what === "change" && <ShiftEditor data={data} shift={open.shift} date={open.shift.date} who={open.shift.member_id} onClose={close} onSaved={saved} />}
      {open?.what === "day" && (
        <DayShifts
          date={open.date} shifts={on.get(open.date) ?? []} nameOf={nameOf} canChange={canChange(open.date)} onClose={close}
          onAdd={() => setOpen({ what: "add", date: open.date })} onPick={(shift) => setOpen({ what: "change", shift })}
        />
      )}
      {open?.what === "clear" && person && <ClearSchedule person={person} onClose={close} onSaved={saved} />}
    </Card>
  );
}
