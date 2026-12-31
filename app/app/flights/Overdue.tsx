"use client";

// Aircraft that should be back and are not: a banner for the Flights page and
// the Dashboard, and a line for the Live Map. Nothing shows while none is.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTracker } from "../_lib/store";
import { api, ApiError } from "../_lib/tracker";
import { addDays } from "../organization/ScheduleTime";
import { count, dueText, statusOf, type Flight, type FlightsData } from "./flights";

const CHECK_MS = 60_000;

export type Overdue = { list: Flight[]; today: string; reload: () => void };

export function useOverdue(): Overdue {
  const t = useTracker();
  const preview = t.me?.license_tier === "free";
  const [found, setFound] = useState<{ list: Flight[]; today: string }>({ list: [], today: "" });
  // A backend without flights (404) is asked once, not every minute.
  const missing = useRef(false);

  const reload = useCallback(() => {
    if (preview || missing.current) return;
    // Wide enough to hold the airport's today, wherever the viewer is, and flights from the days before.
    const day = new Date().toISOString().slice(0, 10);
    api<FlightsData>(`org/flights?start=${addDays(day, -3)}&end=${addDays(day, 1)}`)
      .then((d) => setFound({ list: (d.flights ?? []).filter((f) => statusOf(f) === "overdue"), today: d.today }))
      .catch((e) => { if (e instanceof ApiError && e.status === 404) missing.current = true; });
  }, [preview]);

  useEffect(() => {
    reload();
    const id = window.setInterval(() => { if (!document.hidden) reload(); }, CHECK_MS);
    return () => window.clearInterval(id);
  }, [reload]);

  return { ...found, reload };
}

const because = (f: Flight, today: string) => `${dueText(f, today)}${f.who ? ` (${f.who})` : ""}`;

/** `onPick`: the Flights page opens the flight itself. Elsewhere there is a link to that page. */
export function OverdueBanner({ overdue, onPick }: { overdue: Overdue; onPick?: (f: Flight) => void }) {
  const { list, today } = overdue;
  if (!list.length) return null;
  return (
    <section className="fa-banner warn" aria-label={`${count(list.length, "aircraft", "aircraft")} overdue`} style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
      {list.map((f) => (
        <div key={f.id} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "6px 16px" }}>
          <span role="status" style={{ flex: "1 1 240px", minWidth: 0 }}>
            <strong><span className="mono">{f.tail}</span> is overdue:</strong> {because(f, today)}
          </span>
          <Link className="fa-link" href={`/app/map?tail=${encodeURIComponent(f.tail)}`}>Show on map</Link>
          {onPick
            ? <button type="button" className="fa-link" onClick={() => onPick(f)}>{f.can_change ? "Change end time" : "Details"}</button>
            : <Link className="fa-link" href="/app/flights">Open Flights</Link>}
        </div>
      ))}
    </section>
  );
}

/** The Dashboard's. */
export function DashboardOverdue() {
  return <OverdueBanner overdue={useOverdue()} />;
}

/** One aircraft's line on the Live Map. `short` is the badge in the list of aircraft. */
export function OverdueLine({ overdue, tail, short }: { overdue: Overdue; tail: string; short?: boolean }) {
  const f = overdue.list.find((x) => x.tail === tail);
  if (!f) return null;
  if (short) return <span style={{ color: "var(--warn)", fontSize: 11.5, fontWeight: 600 }}>Overdue</span>;
  return <div style={{ marginTop: 10, fontSize: 13.5, fontWeight: 600, color: "var(--warn)" }} role="status">Overdue: {because(f, overdue.today)}</div>;
}
