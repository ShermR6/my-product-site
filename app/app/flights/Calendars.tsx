"use client";

// Below the schedule: when the overdue alert goes out and what it means, and
// for admins the calendars of other scheduling apps that flights come from.

import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { api, ApiError, errorText } from "../_lib/tracker";
import { Btn, Card, Field, Modal } from "../_components/kit";
import { useSave } from "../organization/ScheduleEditors";
import { AFTER_CHOICES, afterText, count, momentThere, type CalendarFound, type FlightsData, type LinkedCalendar } from "./flights";

const CALENDARS_MAX = 5;

export function OverdueSetting({ data, place, onSaved }: { data: FlightsData; place: string; onSaved: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const after = picked ?? data.overdue_after ?? 0;
  const pick = async (minutes: number) => {
    if (minutes === after) return;
    setPicked(minutes); setBusy(true); setErr("");
    try { await api("org/flights-settings", { method: "PUT", body: { overdue_after: minutes } }); onSaved(); }
    catch (e) { setPicked(picked); setErr(errorText(e)); }
    finally { setBusy(false); }
  };
  return (
    <Card title="Overdue alert">
      {data.can_edit_all ? (
        <Field group label="When it goes out">
          <div className="fa-seg fl-seg">
            {AFTER_CHOICES.map((m) => (
              <button key={m} type="button" aria-pressed={after === m} disabled={busy} onClick={() => pick(m)}>{m ? `${m} min after` : "At the end time"}</button>
            ))}
          </div>
        </Field>
      ) : <p style={{ marginBottom: 12 }}>It goes out {afterText(after)}. An admin can change this.</p>}
      {err && <p className="fa-error" role="alert" style={{ marginBottom: 12 }}>{err}</p>}
      <div className="fl-text">
        <p>An aircraft is overdue when FinalPing saw it leave and has not seen it land back at {place} by the end of its flight. One alert goes out, to your channels and to people&apos;s own alerts, in quiet hours too.</p>
        <p>If FinalPing never saw it leave, the flight shows as Not seen and no alert goes out.</p>
        <p><strong>FinalPing is not a safety service.</strong> It can miss a takeoff or a landing where reception is poor. It does not replace a flight plan or your own procedures.</p>
      </div>
    </Card>
  );
}

export function Calendars({ data, onChanged }: { data: FlightsData; onChanged: () => void }) {
  const [list, setList] = useState<LinkedCalendar[] | null>(null);
  const [err, setErr] = useState("");
  const [missing, setMissing] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => api<{ calendars: LinkedCalendar[] }>("org/calendars")
    .then((r) => { setList(r.calendars ?? []); setErr(""); })
    .catch((e) => { if (e instanceof ApiError && e.status === 404) setMissing(true); else setErr(errorText(e)); }), []);
  useEffect(() => { load(); }, [load]);
  const changed = () => { load(); onChanged(); };
  const close = useCallback(() => setAdding(false), []);

  if (missing) return null;
  const full = !!list && list.length >= CALENDARS_MAX;
  return (
    <Card title="Calendars" note={list?.length ? `${list.length} of ${CALENDARS_MAX}` : undefined}>
      <p className="fa-note">Already book aircraft in another app? Link its calendar and its flights show up here by themselves. FinalPing only reads it, and looks again about every 15 minutes.</p>
      {err && (
        <div className="fa-banner bad" role="alert" style={{ margin: "12px 0 0" }}>
          <span style={{ flex: 1 }}>{err}</span><Btn small onClick={load}>Try again</Btn>
        </div>
      )}
      {!list && !err && <p className="fa-note" style={{ marginTop: 12 }}>Loading…</p>}
      {list && list.length > 0 && (
        <ul className="fs-list">
          {list.map((c) => <CalendarRow key={c.id} calendar={c} data={data} onChanged={changed} />)}
        </ul>
      )}
      {list && (
        <div style={{ marginTop: 14 }}>
          <Btn disabled={full} onClick={() => setAdding(true)}><Plus size={14} aria-hidden="true" />Link a calendar</Btn>
          {full && <p className="fa-note" style={{ marginTop: 8 }}>You can link {CALENDARS_MAX}. Remove one to link another.</p>}
        </div>
      )}
      {adding && <LinkCalendar data={data} onClose={close} onLinked={changed} />}
    </Card>
  );
}

function CalendarRow({ calendar: c, data, onChanged }: { calendar: LinkedCalendar; data: FlightsData; onChanged: () => void }) {
  const [sure, setSure] = useState(false);
  const [doing, setDoing] = useState<"refresh" | "remove" | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (what: "refresh" | "remove", call: () => Promise<unknown>) => {
    setDoing(what); setNote(null);
    try {
      await call();
      if (what === "refresh") setNote({ ok: true, text: "Up to date." });
      onChanged();
    } catch (e) {
      setNote({ ok: false, text: errorText(e) });
      // The calendar keeps what went wrong: the row shows it too.
      if (what === "refresh") onChanged();
    } finally { setDoing(null); }
  };
  const tail = c.aircraft_id ? data.aircraft.find((a) => a.id === c.aircraft_id)?.tail_number ?? "One aircraft" : null;
  const seen = momentThere(c.last_ok_at, data.timezone, data.today);
  return (
    <li className="fl-cal">
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <div className="fs-name" style={{ fontWeight: 600 }}>{c.name}</div>
        <div className="fa-note">{[c.host, tail ? `All flights of ${tail}` : "Matched by tail number"].filter(Boolean).join(" · ")}</div>
        <div className="fa-note">{count(c.matched ?? 0, "flight")} found, {count(c.skipped ?? 0, "event")} skipped · {seen ? `Updated ${seen}` : "Not read yet"}</div>
        {c.last_error && <div style={{ marginTop: 4, fontSize: 12.5, color: "var(--warn)" }}>{c.last_error}</div>}
        {note && note.text !== c.last_error && <div className={note.ok ? "fa-ok" : "fa-error"} role={note.ok ? "status" : "alert"} style={{ marginTop: 4 }}>{note.text}</div>}
        {sure && <div className="fa-note" style={{ marginTop: 4 }}>Its upcoming flights will be taken off the schedule.</div>}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {sure
          ? <Btn small disabled={doing !== null} onClick={() => setSure(false)}>Keep</Btn>
          : <Btn small disabled={doing !== null} onClick={() => run("refresh", () => api(`org/calendars/${c.id}/refresh`, { method: "POST" }))}><RefreshCw size={13} aria-hidden="true" />{doing === "refresh" ? "Reading…" : "Refresh"}</Btn>}
        <Btn small variant="danger" disabled={doing !== null} aria-label={`${sure ? "Yes, remove" : "Remove"} ${c.name}`}
          onClick={() => (sure ? run("remove", () => api(`org/calendars/${c.id}`, { method: "DELETE" })) : setSure(true))}>
          {doing === "remove" ? "Removing…" : sure ? "Yes, remove" : "Remove"}
        </Btn>
      </div>
    </li>
  );
}

function LinkCalendar({ data, onClose, onLinked }: { data: FlightsData; onClose: () => void; onLinked: () => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [aircraft, setAircraft] = useState("");
  const [found, setFound] = useState<CalendarFound | null>(null);
  const { busy, err, run } = useSave(onLinked);
  const link = url.trim();
  const problem = link && !/^(https|webcal):\/\//i.test(link) ? "The link has to start with https:// or webcal://." : "";
  const tail = data.aircraft.find((a) => a.id === aircraft)?.tail_number;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !link || problem) return;
    run(async () => {
      const r = await api<CalendarFound | null>("org/calendars", { method: "POST", body: { name: name.trim(), url: link, aircraft_id: aircraft || null } });
      setFound(r ?? {});
    });
  };

  if (found) {
    const { matched = 0, skipped = 0, examples = [] } = found;
    return (
      <Modal title="Calendar linked" onClose={onClose}>
        <p role="status">{matched ? `${count(matched, "flight")} added to the schedule.` : "No flights found in it yet."}{skipped ? ` ${count(skipped, "event")} skipped.` : ""}</p>
        {examples.length > 0 && (
          <>
            <p className="fa-note" style={{ marginTop: 14 }}>{tail ? "Skipped, for example all-day events:" : "Skipped, for example because no tail number of yours is in them:"}</p>
            <ul className="fl-examples">{examples.map((x, i) => <li key={i}>{x || "(no title)"}</li>)}</ul>
          </>
        )}
        {!matched && !tail && <p className="fa-note" style={{ marginTop: 14 }}>An event counts as a flight when one of your tail numbers is in its title, location or description. If this calendar is for one aircraft, remove it and link it again with that aircraft chosen.</p>}
        <div className="fa-modal-actions"><Btn variant="primary" onClick={onClose}>Done</Btn></div>
      </Modal>
    );
  }
  return (
    <Modal title="Link a calendar" onClose={onClose}>
      <form onSubmit={save} style={{ marginTop: 14 }}>
        <Field label="Name"><input className="fa-input" type="text" required maxLength={80} value={name} placeholder="Club bookings" onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Calendar link (iCal)" hint="The link is private. FinalPing keeps it and does not show it again.">
          <input className="fa-input" type="url" required autoComplete="off" spellCheck={false} value={url} placeholder="https://…" onChange={(e) => setUrl(e.target.value)} />
        </Field>
        <Field label="Which aircraft" hint={tail ? `Every event with a time counts as a flight of ${tail}.` : "An event counts as a flight when one of your tail numbers is in its title, location or description. Everything else is skipped."}>
          <select className="fa-input" value={aircraft} onChange={(e) => setAircraft(e.target.value)}>
            <option value="">Found by tail number</option>
            {data.aircraft.map((a) => <option key={a.id} value={a.id}>{a.tail_number}</option>)}
          </select>
        </Field>
        <div className="fa-label">Where to find the link</div>
        <ul className="fl-help">
          <li><strong>Google Calendar:</strong> on a computer, open the calendar&apos;s settings and copy &ldquo;Secret address in iCal format&rdquo;.</li>
          <li><strong>Outlook:</strong> on the web, go to Settings, Calendar, Shared calendars, publish the calendar with all details and copy the ICS link.</li>
          <li><strong>Scheduling apps:</strong> Flight Circle has its own calendar (ICS) link. Flight Schedule Pro can sync into a Google Calendar, which you then link. In another app, look for a calendar, iCal or ICS link.</li>
        </ul>
        {problem && <p className="fa-error" role="alert">{problem}</p>}
        {err && <p className="fa-error" role="alert">{err}</p>}
        <div className="fa-modal-actions">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="primary" disabled={busy || !name.trim() || !link || !!problem}>{busy ? "Reading the calendar…" : "Link"}</Btn>
        </div>
      </form>
    </Modal>
  );
}
