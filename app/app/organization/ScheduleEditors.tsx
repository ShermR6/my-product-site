"use client";

// The windows of the schedule: add or change a shift, everything on one date,
// and deleting someone's whole schedule.

import { useState } from "react";
import { Pencil, Plus, Repeat } from "lucide-react";
import { api, errorText } from "../_lib/tracker";
import type { OrgSchedule, OrgShift } from "../_lib/types";
import { Btn, Empty, Field, Modal } from "../_components/kit";
import {
  firstToChange, lastToChange, longDate, overnight, repeatText, SUNDAY_FIRST, WEEKDAYS, weekdayOf,
} from "./ScheduleTime";

export function useSave(done: () => void) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async (save: () => Promise<unknown>) => {
    setBusy(true); setErr("");
    try { await save(); done(); }
    catch (x) { setErr(errorText(x)); setBusy(false); }
  };
  return { busy, err, run };
}

export function ShiftEditor({ data, shift, date: startDate, who, onClose, onSaved }: {
  data: OrgSchedule;
  /** The shift being changed. Left out: a new one. */
  shift?: OrgShift;
  date: string; who: string | null; onClose: () => void; onSaved: () => void;
}) {
  const repeating = !!shift?.repeat.length;
  const [people, setPeople] = useState<string[]>(who ? [who] : []);
  const [date, setDate] = useState(startDate);
  const [start, setStart] = useState(shift?.start ?? "08:00");
  const [end, setEnd] = useState(shift?.end ?? "17:00");
  const [weekly, setWeekly] = useState(repeating);
  const [days, setDays] = useState<number[]>(repeating ? shift!.repeat : [weekdayOf(startDate)]);
  const [until, setUntil] = useState(shift?.until ?? "");
  const [scope, setScope] = useState<"one" | "later">("one");
  const [sure, setSure] = useState(false);
  const { busy, err, run } = useSave(onSaved);

  // One date of a repeating shift has nothing to repeat.
  const canRepeat = !repeating || scope === "later";
  const repeats = canRepeat && weekly;
  const problem = !people.length ? "Choose who works this shift."
    : !date || !start || !end ? "Fill in the date and both times."
    : start === end ? "Start and end can't be the same time."
    : repeats && !days.length ? "Choose at least one day of the week."
    : repeats && until && until < date ? "The last date is before the shift starts." : "";

  const changeDate = (to: string) => {
    // A new weekly shift follows the date until other days are chosen.
    if (to && date && days.length === 1 && days[0] === weekdayOf(date)) setDays([weekdayOf(to)]);
    setDate(to);
  };
  const choose = (id: string) =>
    setPeople((now) => (shift ? [id] : now.includes(id) ? now.filter((p) => p !== id) : [...now, id]));

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (problem) return;
    const body = { date, start, end, repeat: repeats ? days : [], until: repeats && until ? until : null };
    run(() => (shift
      ? api(`org/shifts/${shift.id}`, { method: "PUT", body: { ...body, member_id: people[0], on: shift.date, scope } })
      : api("org/shifts", { method: "POST", body: { ...body, member_ids: people } })));
  };
  const remove = () => {
    if (!sure) { setSure(true); return; }
    run(() => api(`org/shifts/${shift!.id}?on=${shift!.date}&scope=${scope}`, { method: "DELETE" }));
  };

  return (
    <Modal
      title={shift ? "Change shift" : "Add shift"}
      sub={shift ? `${longDate(shift.date)}${repeating ? `. ${repeatText(shift)}.` : ""}` : undefined}
      onClose={onClose}
    >
      <form onSubmit={save} style={{ marginTop: shift ? 0 : 14 }}>
        {repeating && (
          <Field group label="What to change">
            <div className="fa-seg">
              {([["one", "Only this date"], ["later", "This and later"]] as const).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={scope === key} onClick={() => { setScope(key); setSure(false); }}>{label}</button>
              ))}
            </div>
          </Field>
        )}
        <Field group label={shift || data.members.length === 1 ? "Who" : "Who (one or more)"}>
          <div className="fs-picks">
            {data.members.map((m) => (
              <button key={m.id} type="button" className="fs-pick" aria-pressed={people.includes(m.id)} onClick={() => choose(m.id)}>
                {m.name}{m.you && " (you)"}
              </button>
            ))}
          </div>
        </Field>
        <Field label={repeats ? "Starting" : "Date"}>
          <input className="fa-input" type="date" required value={date} min={firstToChange(data.today)} max={lastToChange(data.today)} onChange={(e) => changeDate(e.target.value)} />
        </Field>
        <div className="fs-two">
          <Field label="From"><input className="fa-input" type="time" required value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label={start && end && start !== end && overnight({ start, end }) ? "To (next day)" : "To"}>
            <input className="fa-input" type="time" required value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        {canRepeat && (
          <Field group label="Repeat">
            <div className="fa-seg">
              <button type="button" aria-pressed={!weekly} onClick={() => setWeekly(false)}>Doesn&apos;t repeat</button>
              <button type="button" aria-pressed={weekly} onClick={() => setWeekly(true)}>Every week</button>
            </div>
          </Field>
        )}
        {repeats && (
          <>
            <Field group label="On">
              <div className="fs-week">
                {SUNDAY_FIRST.map((d) => (
                  <button key={d} type="button" className="fs-pick" aria-label={WEEKDAYS[d]} aria-pressed={days.includes(d)}
                    onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>
                    {WEEKDAYS[d].slice(0, 2)}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Last date (optional)" hint="Leave it empty to keep going.">
              <input className="fa-input" type="date" value={until} min={date || undefined} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          </>
        )}
        {problem && people.length > 0 && <p className="fa-error" role="alert">{problem}</p>}
        {err && <p className="fa-error" role="alert">{err}</p>}
        <div className="fa-modal-actions">
          {shift && (
            <Btn variant="danger" disabled={busy} style={{ marginRight: "auto" }} onClick={remove}>
              {!sure ? "Delete" : !repeating ? "Yes, delete" : scope === "one" ? "Yes, delete this date" : "Yes, delete this and later"}
            </Btn>
          )}
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="primary" disabled={busy || !!problem}>{busy ? "Saving…" : shift ? "Save" : "Add"}</Btn>
        </div>
      </form>
    </Modal>
  );
}

/** Everything on one date. On a phone this is where shifts are read and changed. */
export function DayShifts({ date, shifts, nameOf, canChange, onAdd, onPick, onClose }: {
  date: string; shifts: OrgShift[]; nameOf: Map<string, string>; canChange: boolean;
  onAdd: () => void; onPick: (s: OrgShift) => void; onClose: () => void;
}) {
  return (
    <Modal title={longDate(date)} onClose={onClose}>
      {!shifts.length && <Empty title="No shifts" />}
      <ul className="fs-list">
        {shifts.map((s) => {
          const row = (
            <>
              <span className="fs-row-text">
                <span className="fs-name">{nameOf.get(s.member_id)}</span>
                {s.repeat.length > 0 && <span className="fa-note"><Repeat size={11} aria-hidden="true" /> {repeatText(s)}</span>}
              </span>
              <span className="fs-row-time mono">{s.start}–{s.end}{overnight(s) && <small>next day</small>}</span>
            </>
          );
          return (
            <li key={s.id}>
              {canChange
                ? <button type="button" className="fs-row" onClick={() => onPick(s)}>{row}<Pencil size={13} aria-hidden="true" /><span className="fs-hidden">, change</span></button>
                : <div className="fs-row">{row}</div>}
            </li>
          );
        })}
      </ul>
      <div className="fa-modal-actions">
        <Btn onClick={onClose}>Close</Btn>
        {canChange && <Btn variant="primary" onClick={onAdd}><Plus size={14} aria-hidden="true" />Add shift</Btn>}
      </div>
    </Modal>
  );
}

export function ClearSchedule({ person, onClose, onSaved }: {
  person: OrgSchedule["members"][number]; onClose: () => void; onSaved: () => void;
}) {
  const { busy, err, run } = useSave(onSaved);
  return (
    <Modal
      title={person.you ? "Delete your schedule?" : `Delete ${person.name}'s schedule?`}
      sub={`Every shift goes, past and upcoming. ${person.you ? "You" : "They"} stay in the organization.`} onClose={onClose}
    >
      {err && <p className="fa-error" role="alert">{err}</p>}
      <div className="fa-modal-actions">
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn variant="danger" disabled={busy} onClick={() => run(() => api(`org/members/${person.id}/shifts`, { method: "DELETE" }))}>
          {busy ? "Deleting…" : "Delete schedule"}
        </Btn>
      </div>
    </Modal>
  );
}
