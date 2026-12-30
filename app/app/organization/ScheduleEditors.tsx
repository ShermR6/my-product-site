"use client";

// The two windows that change the schedule: someone's usual week, and one date.

import { useState } from "react";
import { Copy, Plus, X } from "lucide-react";
import { api, errorText } from "../_lib/tracker";
import type { Shift } from "../_lib/types";
import { Btn, Modal, Toggle } from "../_components/kit";
import {
  longDate, MAX_SHIFTS, NEW_SHIFT, overnight, shiftProblem, shiftsText, sortShifts, WEEKDAYS,
  type ScheduleDay, type SchedulePerson,
} from "./ScheduleTime";

/** Start and end fields for one day's hours. `of` names the day for screen readers. */
function ShiftFields({ of, shifts, onChange }: {
  of: string; shifts: Shift[]; onChange: (next: Shift[]) => void;
}) {
  const problem = shiftProblem(shifts);
  const set = (i: number, change: Partial<Shift>) => onChange(shifts.map((s, j) => (j === i ? { ...s, ...change } : s)));
  const which = (i: number) => (shifts.length > 1 ? `${of}, shift ${i + 1}` : of);
  return (
    <div className="fs-shifts">
      {shifts.map((s, i) => (
        <div key={i} className="fs-shift">
          <input className="fa-input" type="time" aria-label={`${which(i)}, start`} value={s.start} onChange={(e) => set(i, { start: e.target.value })} />
          <span className="fa-note">to</span>
          <input className="fa-input" type="time" aria-label={`${which(i)}, end`} value={s.end} onChange={(e) => set(i, { end: e.target.value })} />
          <span className="fa-note fs-next">{s.start && s.end && s.start !== s.end && overnight(s) ? "next day" : ""}</span>
          {shifts.length > 1 && (
            <button type="button" className="fa-icon-btn" aria-label={`Remove ${which(i)}`} onClick={() => onChange(shifts.filter((_, j) => j !== i))}>
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
      {problem && <p className="fa-error" role="alert">{problem}</p>}
      {shifts.length < MAX_SHIFTS && (
        <button type="button" className="fs-text-btn" aria-label={`Add another shift, ${of}`} onClick={() => onChange([...shifts, nextShift(shifts)])}>
          <Plus size={13} aria-hidden="true" />Add another shift
        </button>
      )}
    </div>
  );
}

/** A shift to start from: after the last one when there is room, blank when there isn't. */
function nextShift(shifts: Shift[]): Shift {
  if (!shifts.length) return NEW_SHIFT;
  const last = sortShifts(shifts)[shifts.length - 1];
  const hour = Number(last.end.slice(0, 2));
  if (!last.end || overnight(last) || hour > 20) return { start: "", end: "" };
  const at = (h: number) => `${String(h).padStart(2, "0")}:00`;
  return { start: at(hour + 1), end: at(Math.min(hour + 5, 23)) };
}

function useSave(save: () => Promise<unknown>, done: () => void) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try { await save(); done(); }
    catch (x) { setErr(errorText(x)); setBusy(false); }
  };
  return { busy, err, run };
}

export function WeeklyEditor({ person, onClose, onSaved }: { person: SchedulePerson; onClose: () => void; onSaved: () => void }) {
  const [week, setWeek] = useState<Shift[][]>(() =>
    WEEKDAYS.map((_, day) => sortShifts(person.weekly.filter((s) => s.day === day)).map(({ start, end }) => ({ start, end }))));
  // Switching a day on starts it with the hours last set on another one.
  const usual = week.find((d) => d.length && !shiftProblem(d)) ?? [NEW_SHIFT];
  const setDay = (day: number, shifts: Shift[]) => setWeek(week.map((d, i) => (i === day ? shifts : d)));
  const { busy, err, run } = useSave(
    () => api(`org/schedule/${person.id}/weekly`, {
      method: "PUT", body: { shifts: week.flatMap((shifts, day) => shifts.map((s) => ({ day, ...s }))) },
    }),
    onSaved,
  );

  return (
    <Modal
      title={person.you ? "Your usual week" : `${person.name}'s usual week`}
      sub="These hours repeat every week. To change one date only, click that day on the schedule."
      onClose={onClose}
    >
      <form onSubmit={run}>
        {WEEKDAYS.map((name, day) => {
          const shifts = week[day];
          const on = shifts.length > 0;
          return (
            <div key={name} className="fa-own" role="group" aria-label={name}>
              <div className="fa-own-head">
                <span style={{ fontSize: 14, fontWeight: 600, color: on ? undefined : "var(--muted)" }}>{name}</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 14 }}>
                  {on && day < 5 && !shiftProblem(shifts) && (
                    <button type="button" className="fs-text-btn" aria-label={`Copy ${name}'s hours to Monday through Friday`}
                      onClick={() => setWeek(week.map((d, i) => (i < 5 ? shifts.map((s) => ({ ...s })) : d)))}>
                      <Copy size={12} aria-hidden="true" />Copy to weekdays
                    </button>
                  )}
                  <Toggle label={`Works on ${name}`} on={on} onChange={(v) => setDay(day, v ? usual.map((s) => ({ ...s })) : [])} />
                </span>
              </div>
              {on && <ShiftFields of={name} shifts={shifts} onChange={(s) => setDay(day, s)} />}
            </div>
          );
        })}
        {err && <p className="fa-error" role="alert">{err}</p>}
        <div className="fa-modal-actions">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="primary" disabled={busy || week.some((d) => shiftProblem(d) !== null)}>{busy ? "Saving…" : "Save"}</Btn>
        </div>
      </form>
    </Modal>
  );
}

type DayChoice = "usual" | "hours" | "off";

export function DayEditor({ person, day, weekday, onClose, onSaved }: {
  person: SchedulePerson; day: ScheduleDay; weekday: number; onClose: () => void; onSaved: () => void;
}) {
  const usual = sortShifts(person.weekly.filter((s) => s.day === weekday)).map(({ start, end }) => ({ start, end }));
  const [choice, setChoice] = useState<DayChoice>(!day.own ? "usual" : day.shifts.length ? "hours" : "off");
  const [shifts, setShifts] = useState<Shift[]>(() => (day.shifts.length ? sortShifts(day.shifts) : usual.length ? usual : [NEW_SHIFT]));
  const path = `org/schedule/${person.id}/days/${day.date}`;
  const { busy, err, run } = useSave(async () => {
    if (choice !== "usual") await api(path, { method: "PUT", body: { shifts: choice === "off" ? [] : shifts } });
    else if (day.own) await api(path, { method: "DELETE" });
  }, onSaved);

  return (
    <Modal title={longDate(day.date)} sub={`${person.you ? "Your" : `${person.name}'s`} hours on this date only.`} onClose={onClose}>
      <form onSubmit={run}>
        <div className="fa-seg" role="group" aria-label="Hours on this date">
          {([["usual", "Usual hours"], ["hours", "Different hours"], ["off", "Day off"]] as const).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={choice === key} onClick={() => setChoice(key)}>{label}</button>
          ))}
        </div>
        <div style={{ marginTop: 16 }}>
          {choice === "usual" && (
            <p className="fa-note">{usual.length ? `Same as every ${WEEKDAYS[weekday]}: ${shiftsText(usual)}.` : `No hours on a usual ${WEEKDAYS[weekday]}.`}</p>
          )}
          {choice === "off" && <p className="fa-note">Not working on this date.</p>}
          {choice === "hours" && <ShiftFields of={longDate(day.date)} shifts={shifts} onChange={setShifts} />}
        </div>
        {err && <p className="fa-error" role="alert">{err}</p>}
        <div className="fa-modal-actions">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="primary" disabled={busy || (choice === "hours" && shiftProblem(shifts) !== null)}>{busy ? "Saving…" : "Save"}</Btn>
        </div>
      </form>
    </Modal>
  );
}
