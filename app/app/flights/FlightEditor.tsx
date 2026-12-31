"use client";

// The windows of the Flights page: add or change a flight, and look at one
// that is somebody else's or came from a calendar.

import { useState } from "react";
import { api } from "../_lib/tracker";
import { Btn, Field, Modal } from "../_components/kit";
import { useSave } from "../organization/ScheduleEditors";
import { canChangeDate, firstToChange, lastToChange, longDate, overnight, SUNDAY_FIRST, WEEKDAYS, weekdayOf } from "../organization/ScheduleTime";
import { nextDay, statusLine, STATUS, statusOf, timesText, type Flight, type FlightsData } from "./flights";
import type { NewFlight } from "./DayView";

const NOTE_MAX = 200;

export function FlightEditor({ data, flight, date: startDate, slot, onClose, onSaved }: {
  data: FlightsData;
  /** The flight being changed. Left out: a new one. */
  flight?: Flight;
  date: string;
  /** Where the schedule was clicked. */
  slot?: NewFlight;
  onClose: () => void; onSaved: () => void;
}) {
  const me = data.members.find((m) => m.you)?.id ?? data.you;
  const [aircraft, setAircraft] = useState(flight?.aircraft_id ?? slot?.aircraft_id ?? (data.aircraft.length === 1 ? data.aircraft[0].id : ""));
  const [person, setPerson] = useState<string | null>(flight ? flight.member_id : me);
  const [date, setDate] = useState(startDate);
  const [start, setStart] = useState(flight?.start ?? slot?.start ?? "09:00");
  const [end, setEnd] = useState(flight?.end ?? slot?.end ?? "11:00");
  const [note, setNote] = useState(flight?.note ?? "");
  const [weekly, setWeekly] = useState(false);
  const [days, setDays] = useState<number[]>([weekdayOf(startDate)]);
  const [until, setUntil] = useState("");
  const [sure, setSure] = useState(false);
  const { busy, err, run } = useSave(onSaved);

  const repeats = !flight && weekly;
  // Until then nothing is wrong, only not filled in yet: said by the disabled button, not in red.
  const chosen = !!aircraft && (!!person || !!flight);
  const problem = !aircraft ? "Choose an aircraft."
    : !person && !flight ? "Choose who is flying."
    : !date || !start || !end ? "Fill in the date and both times."
    : !flight && !canChangeDate(date, data.today) ? "Choose a date from yesterday to a year ahead."
    : start === end ? "Start and end can't be the same time."
    : repeats && !days.length ? "Choose at least one day of the week."
    : repeats && until && until < date ? "The last date is before the first flight." : "";

  const changeDate = (to: string) => {
    // A weekly flight follows the date until other days are chosen.
    if (to && date && days.length === 1 && days[0] === weekdayOf(date)) setDays([weekdayOf(to)]);
    setDate(to);
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (problem) return;
    const body = { aircraft_id: aircraft, member_id: person, date, start, end, note: note.trim() || null };
    run(() => (flight
      ? api(`org/flights/${flight.id}`, { method: "PUT", body })
      : api("org/flights", { method: "POST", body: { ...body, repeat: repeats ? days : [], until: repeats && until ? until : null } })));
  };
  const remove = () => {
    if (!sure) { setSure(true); return; }
    run(() => api(`org/flights/${flight!.id}`, { method: "DELETE" }));
  };
  const status = flight && statusOf(flight);

  return (
    <Modal
      title={flight ? "Change flight" : "Add flight"}
      sub={flight && status !== "scheduled" ? `${STATUS[status!]}. ${statusLine(flight, data.timezone)}` : undefined} onClose={onClose}
    >
      <form onSubmit={save} style={{ marginTop: flight && status !== "scheduled" ? 0 : 14 }}>
        <Field group label="Aircraft">
          <div className="fs-picks">
            {data.aircraft.map((a) => (
              <button key={a.id} type="button" className="fs-pick mono" aria-pressed={aircraft === a.id} onClick={() => setAircraft(a.id)}>{a.tail_number}</button>
            ))}
          </div>
        </Field>
        {data.can_edit_all ? (
          <Field group label="Who" hint={flight && !person && flight.who ? `Booked for ${flight.who}, who is not in the organization.` : undefined}>
            <div className="fs-picks">
              {data.members.map((m) => (
                <button key={m.id} type="button" className="fs-pick" aria-pressed={person === m.id} onClick={() => setPerson(m.id)}>{m.name}{m.you && " (you)"}</button>
              ))}
            </div>
          </Field>
        ) : (
          <Field group label="Who"><span>{data.members.find((m) => m.id === person)?.name ?? flight?.who ?? "You"} (you)</span></Field>
        )}
        <Field label={repeats ? "Starting" : "Date"}>
          <input className="fa-input" type="date" required value={date} min={flight ? undefined : firstToChange(data.today)} max={lastToChange(data.today)} onChange={(e) => changeDate(e.target.value)} />
        </Field>
        <div className="fs-two">
          <Field label="From"><input className="fa-input" type="time" required value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label={start && end && start !== end && overnight({ start, end }) ? "Due back (next day)" : "Due back"}>
            <input className="fa-input" type="time" required value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        {status === "overdue" && <p className="fa-note" style={{ margin: "-4px 0 14px" }}>Coming back later than planned? Set a later time and FinalPing waits until then. </p>}
        {flight?.can_mark_back && <MarkBack flight={flight} busy={busy} run={run} />}
        <Field label="Note (optional)">
          <input className="fa-input" type="text" maxLength={NOTE_MAX} value={note} placeholder="Lesson, cross-country, checkride" onChange={(e) => setNote(e.target.value)} />
        </Field>
        {!flight && (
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
            <Field label="Last date (optional)" hint="Without one, 60 flights or a year of them are added, whichever is less. Each can be changed or deleted by itself.">
              <input className="fa-input" type="date" value={until} min={date || undefined} max={lastToChange(data.today)} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          </>
        )}
        {problem && chosen && <p className="fa-error" role="alert">{problem}</p>}
        {err && <p className="fa-error" role="alert">{err}</p>}
        <div className="fa-modal-actions">
          {flight && (
            <Btn variant="danger" disabled={busy} style={{ marginRight: "auto" }} onClick={remove}>{sure ? "Yes, delete flight" : "Delete"}</Btn>
          )}
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="primary" disabled={busy || !!problem}>{busy ? "Saving…" : flight ? "Save" : "Add"}</Btn>
        </div>
      </form>
    </Modal>
  );
}

/** For a landing nobody heard. */
function MarkBack({ flight, busy, run }: { flight: Flight; busy: boolean; run: (save: () => Promise<unknown>) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "0 0 14px" }}>
      <span className="fa-note" style={{ flex: 1 }}>Already back? FinalPing can miss a landing.</span>
      <Btn small disabled={busy} onClick={() => run(() => api(`org/flights/${flight.id}/back`, { method: "POST" }))}>Mark as back</Btn>
    </div>
  );
}

/** A flight this person can't change here, and why. */
export function FlightDetails({ data, flight, onClose, onSaved }: { data: FlightsData; flight: Flight; onClose: () => void; onSaved: () => void }) {
  const { busy, err, run } = useSave(onSaved);
  const said = statusLine(flight, data.timezone);
  return (
    <Modal title={`${flight.tail}${flight.who ? `, ${flight.who}` : ""}`} sub={longDate(flight.date)} onClose={onClose}>
      <div className="fa-kv"><span>Time</span><span className="mono">{timesText(flight)}{nextDay(flight)}</span></div>
      <div className="fa-kv"><span>Status</span><span style={{ textAlign: "right", color: statusOf(flight) === "overdue" ? "var(--warn)" : undefined }}>{STATUS[statusOf(flight)]}{said && <span className="fa-note" style={{ display: "block" }}>{said}</span>}</span></div>
      {flight.note && <div className="fa-kv"><span>Note</span><span style={{ textAlign: "right", overflowWrap: "anywhere", minWidth: 0 }}>{flight.note}</span></div>}
      <p className="fa-note" style={{ marginTop: 14 }}>
        {flight.source === "calendar"
          ? `This flight comes from ${flight.calendar ? `the calendar “${flight.calendar}”` : "a linked calendar"}. Change it there, and it changes here within about 15 minutes.`
          : data.can_edit_all || flight.member_id === data.you ? "This flight is over, so it can't be changed any more."
          : `Only ${flight.who || "the person flying"} or an admin can change this flight.`}
      </p>
      {flight.can_mark_back && <div style={{ marginTop: 14 }}><MarkBack flight={flight} busy={busy} run={run} /></div>}
      {err && <p className="fa-error" role="alert">{err}</p>}
      <div className="fa-modal-actions"><Btn onClick={onClose}>Close</Btn></div>
    </Modal>
  );
}
