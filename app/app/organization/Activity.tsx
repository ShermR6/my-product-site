"use client";

// What people in the organization have done, newest first. `rev` goes up
// whenever the page reloads its organization (every minute, and after a
// change), and the list is read again then.

import { useEffect, useState } from "react";
import { api, ApiError, errorText } from "../_lib/tracker";
import { clock, dayLabel, eventLabel, parseUtc } from "../_lib/format";
import type { OrgActivity } from "../_lib/types";
import { Btn, Card } from "../_components/kit";

type Page = { items: OrgActivity[]; more: boolean };
const PAGE = 15;

/** One line for what happened, or null for a kind this page does not know. */
export function sentence(a: OrgActivity): string | null {
  const who = a.you ? "You" : a.who ?? (a.kind === "acked" ? "The shared phone" : "Someone");
  const own = !!a.about && a.about === a.who;
  switch (a.kind) {
    case "claimed": return `${who} claimed ${a.tail ?? "an aircraft"}`;
    case "released": return `${who} released ${a.about && !own ? `${a.about}'s claim on ` : ""}${a.tail ?? "an aircraft"}`;
    case "acked": return `${who} answered the ${a.tail ? `${a.tail} ` : ""}alert${a.about ? ` (${eventLabel(a.about).toLowerCase()})` : ""}`;
    case "duty_on": return `${who} went on duty`;
    case "duty_off": return `${who} went off duty`;
    case "joined": return `${who} joined`;
    case "left": return `${who} left`;
    case "removed": return `${who} removed ${a.about ?? "someone"}`;
    case "invited": return `${who} invited ${a.about ?? "someone"}`;
    case "role_changed": {
      const at = a.about?.lastIndexOf(": ") ?? -1;
      if (!a.about || at < 0) return `${who} changed what someone can do`;
      const role = a.about.slice(at + 2);
      return `${who} made ${a.about.slice(0, at)} ${role === "admin" ? "an admin" : `a ${role}`}`;
    }
    case "schedule_changed":
      if (own) return `${who} changed ${a.you ? "your" : "their"} own working hours`;
      return `${who} changed ${a.about ? `${a.about}'s ` : ""}working hours`;
    case "flight_added": return `${who} added a flight${a.tail ? ` with ${a.tail}` : ""}${a.about && !own ? ` for ${a.about}` : ""}`;
    case "flight_changed": return `${who} changed ${a.about && !own ? `${a.about}'s` : "a"} flight${a.tail ? ` with ${a.tail}` : ""}`;
    case "flight_cancelled": return `${who} deleted ${a.about && !own ? `${a.about}'s` : "a"} flight${a.tail ? ` with ${a.tail}` : ""}`;
    case "flight_back": return `${who} marked ${a.tail ?? "a flight"} as back`;
    case "calendar_added": return `${who} linked the calendar ${a.about ?? ""}`;
    case "calendar_removed": return `${who} removed the calendar ${a.about ?? ""}`;
    case "renamed": return a.about ? `${who} named the organization ${a.about}` : `${who} removed the organization's name`;
    default: return null;
  }
}

export default function Activity({ rev }: { rev: number }) {
  const [list, setList] = useState<Page | null>(null);
  // The tracker may not have this yet, for a few minutes after an update.
  const [missing, setMissing] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api<Page>(`org/activity?limit=${PAGE}`).then((p) => {
      if (!live) return;
      setMissing(false); setErr("");
      // New ones go on top of the older pages already opened.
      setList((had) => {
        const fresh = new Set(p.items.map((i) => i.id));
        if (!had || !had.items.some((i) => fresh.has(i.id))) return p;
        const older = had.items.filter((i) => !fresh.has(i.id));
        return older.length ? { items: [...p.items, ...older], more: had.more } : p;
      });
    }).catch((e) => {
      if (!live) return;
      if (e instanceof ApiError && e.status === 404) setMissing(true);
      else setErr(errorText(e));
    });
    return () => { live = false; };
  }, [rev]);

  async function older() {
    const last = list?.items[list.items.length - 1];
    if (!last) return;
    setBusy(true); setErr("");
    try {
      const p = await api<Page>(`org/activity?limit=${PAGE}&before=${encodeURIComponent(last.at)}`);
      setList((had) => {
        const known = new Set(had?.items.map((i) => i.id));
        return { items: [...(had?.items ?? []), ...p.items.filter((i) => !known.has(i.id))], more: p.more };
      });
    } catch (e) { setErr(errorText(e)); }
    finally { setBusy(false); }
  }

  if (missing) return null;

  const days: { day: string; rows: { a: OrgActivity; at: Date | null; text: string }[] }[] = [];
  for (const a of list?.items ?? []) {
    const text = sentence(a);
    if (!text) continue;
    const at = parseUtc(a.at);
    const day = dayLabel(at);
    if (days[days.length - 1]?.day !== day) days.push({ day, rows: [] });
    days[days.length - 1].rows.push({ a, at, text });
  }

  return (
    <Card title="Activity">
      {!list && !err && <p className="fa-note">Loading…</p>}
      {list && days.length === 0 && <p className="fa-note">Nothing yet. Claims, answered alerts and changes to the team show up here.</p>}
      {days.map((d) => (
        <section key={d.day} className="org-day" aria-label={d.day}>
          <h3 className="org-day-name">{d.day}</h3>
          {d.rows.map(({ a, at, text }) => (
            <div key={a.id} className="org-act">
              <span className="mono org-act-time">{clock(at)}</span>
              <span className="org-act-text">{text}</span>
            </div>
          ))}
        </section>
      ))}
      {err && !list && <p className="fa-error" role="alert">{err}</p>}
      {list?.more && <div className="org-foot"><Btn small disabled={busy} onClick={older}>{busy ? "Loading…" : "Show more"}</Btn></div>}
      {err && list && busy === false && <p className="fa-note" role="status" style={{ marginTop: 10 }}>{err}</p>}
    </Card>
  );
}
