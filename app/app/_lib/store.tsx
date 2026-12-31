"use client";

// One shared copy of the data every screen needs, kept fresh by polling.
// Screens read it with useTracker() and call reload() after they change
// something.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, setPreview } from "./tracker";
import { recordFixes } from "./trails";
import { syncAccountPaints } from "./paint";
import { parseUtc } from "./format";
import type { Aircraft, AirportConfig, GroundStatus, Integration, LiveAircraft, Me, NotificationLog, OrgClaim, Routing } from "./types";

const LIVE_MS = 10_000;   // positions and ground station status
// While the account's own receiver is hearing one of its aircraft (it sends a
// position a second), positions are fetched this often so the map can follow
// a landing roll and a taxi. Ground station status stays at LIVE_MS.
const RECEIVER_LIVE_MS = 2_000;
const RECEIVER_RECENT_MS = 60_000;

/** Whether any tracked aircraft's position came from the receiver in the last minute. */
function receiverHearing(live: LiveAircraft[]) {
  const cutoff = Date.now() - RECEIVER_RECENT_MS;
  return live.some((a) => a.source === "ground_station" && (parseUtc(a.last_seen)?.getTime() ?? 0) > cutoff);
}
const SLOW_MS = 60_000;   // everything else

type TrackerState = {
  me: Me | null;
  aircraft: Aircraft[];
  live: LiveAircraft[];
  /** null while loading; the object once loaded. `hasAirport` false means none is set up yet. */
  airport: AirportConfig | null;
  hasAirport: boolean | null;
  ground: GroundStatus | null;
  /** false when the account doesn't have the Ground Station add-on. */
  groundEnabled: boolean | null;
  integrations: Integration[];
  /** Which alerts are switched off in which channels. null until it is loaded. */
  routing: Routing | null;
  /** The latest 200 notifications, newest first. */
  recent: NotificationLog[];
  /** Open claims on the aircraft, and how many people share the account (claiming needs two). */
  claims: OrgClaim[];
  people: number;
  loaded: boolean;
  /** Set when the last refresh could not reach the tracker. Old data stays on screen. */
  offline: boolean;
  /** "expired" = the plan has lapsed; "signedout" = the website session ended. */
  blocked: null | "expired" | "signedout";
  updatedAt: Date | null;
  /** Clock reading (ms) at the last refresh. Use this instead of Date.now() while rendering. */
  now: number;
  reload: () => Promise<void>;
  /** Fetch the claims again now, after claiming or releasing one. */
  reloadClaims: () => Promise<void>;
};

const Ctx = createContext<TrackerState | null>(null);

export function useTracker(): TrackerState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTracker must be used inside <TrackerProvider>");
  return v;
}

type Loaded<T> = { ok: true; value: T } | { ok: false; status: number };

async function get<T>(path: string): Promise<Loaded<T>> {
  try {
    return { ok: true, value: await api<T>(path) };
  } catch (e) {
    return { ok: false, status: e instanceof ApiError ? e.status : 0 };
  }
}

export function TrackerProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [aircraft, setAircraft] = useState<Aircraft[]>([]);
  const [live, setLive] = useState<LiveAircraft[]>([]);
  const [airport, setAirport] = useState<AirportConfig | null>(null);
  const [hasAirport, setHasAirport] = useState<boolean | null>(null);
  const [ground, setGround] = useState<GroundStatus | null>(null);
  const [groundEnabled, setGroundEnabled] = useState<boolean | null>(null);
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [routing, setRouting] = useState<Routing | null>(null);
  const [recent, setRecent] = useState<NotificationLog[]>([]);
  const [claims, setClaims] = useState<OrgClaim[]>([]);
  const [people, setPeople] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(false);
  const [blocked, setBlocked] = useState<TrackerState["blocked"]>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(0);
  // The refresh going on now, and whether another was asked for meanwhile.
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  // No plan: the app is a read-only preview. Nothing is being tracked, so
  // there is no live data to poll either.
  const noPlan = useRef(false);
  // A plain member of an organization sees its account but changes nothing in it.
  const readOnly = useRef(false);

  /** Returns true when the call tells us to stop (plan expired or signed out). */
  const gate = useCallback((status: number) => {
    if (status === 402) { setBlocked("expired"); return true; }
    if (status === 401) { setBlocked("signedout"); return true; }
    return false;
  }, []);

  const lastStatusAt = useRef(0);
  const hearing = useRef(false);

  /** Positions, and the ground station's status when it is due (every LIVE_MS). */
  const loadLive = useCallback(async () => {
    if (noPlan.current) return;
    const statusDue = Date.now() - lastStatusAt.current >= LIVE_MS - 500;
    const [lv, gs, cl] = await Promise.all([
      get<LiveAircraft[]>("aircraft/live"),
      statusDue ? get<GroundStatus>("ground/status") : Promise.resolve(null),
      statusDue ? get<{ claims: OrgClaim[]; people: number }>("org/claims") : Promise.resolve(null),
    ]);
    if (cl?.ok) { setClaims(cl.value.claims); setPeople(cl.value.people); }
    setNow(Date.now());
    if (lv.ok) {
      recordFixes(lv.value); setLive(lv.value); setOffline(false); setUpdatedAt(new Date());
      hearing.current = receiverHearing(lv.value);
    }
    else if (!gate(lv.status)) setOffline(lv.status === 0 || lv.status >= 500);
    if (gs) {
      lastStatusAt.current = Date.now();
      if (gs.ok) { setGround(gs.value); setGroundEnabled(true); }
      else if (gs.status === 403) { setGround(null); setGroundEnabled(false); }
    }
  }, [gate]);

  const reloadClaims = useCallback(async () => {
    const cl = await get<{ claims: OrgClaim[]; people: number }>("org/claims");
    if (cl.ok) { setClaims(cl.value.claims); setPeople(cl.value.people); }
  }, []);

  const loadAll = useCallback(async () => {
    const [u, ac, ap, ints, rec, rt] = await Promise.all([
      get<Me>("user/me"),
      get<Aircraft[]>("aircraft"),
      get<AirportConfig>("airport/config"),
      get<Integration[]>("integrations"),
      get<NotificationLog[]>("notifications/recent?limit=200"),
      get<{ routing: Routing | null }>("settings/routing"),
    ]);
    if (!u.ok && gate(u.status)) return;
    if (u.ok) {
      const free = u.value.license_tier === "free";
      setMe(u.value);
      noPlan.current = free;
      readOnly.current = u.value.org_role === "member";
      setPreview(free);
      if (free) { setLive([]); setGround(null); setGroundEnabled(false); }
    }
    if (ac.ok) { setAircraft(ac.value); syncAccountPaints(ac.value, !noPlan.current && !readOnly.current); }
    if (ap.ok) { setAirport(ap.value); setHasAirport(true); }
    else if (ap.status === 404) { setAirport(null); setHasAirport(false); }
    if (ints.ok) setIntegrations(ints.value);
    if (rec.ok) setRecent(rec.value);
    if (rt.ok) setRouting(rt.value.routing ?? {});
    await loadLive();
    if (u.ok) setLoaded(true);
    else setOffline(true);
  }, [gate, loadLive]);

  /** Read everything again. Asked for during a refresh (somebody just saved), it
   *  runs once more after it: that one may have read the settings before the save. */
  const reload = useCallback(() => {
    if (running.current) { again.current = true; return running.current; }
    running.current = (async () => {
      try {
        do { again.current = false; await loadAll(); } while (again.current);
      } finally {
        running.current = null;
      }
    })();
    return running.current;
  }, [loadAll]);

  useEffect(() => {
    reload();
    // Positions: every 2 s while the receiver is hearing one of the aircraft,
    // every 10 s otherwise.
    let fast: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = async () => {
      if (!document.hidden) await loadLive();
      if (!stopped) fast = setTimeout(tick, hearing.current ? RECEIVER_LIVE_MS : LIVE_MS);
    };
    fast = setTimeout(tick, LIVE_MS);
    const slow = setInterval(() => { if (!document.hidden && !running.current) reload(); }, SLOW_MS);
    const onShow = () => { if (!document.hidden && !running.current) reload(); };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      stopped = true;
      clearTimeout(fast);
      clearInterval(slow);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [reload, loadLive]);

  const value = useMemo<TrackerState>(
    () => ({ me, aircraft, live, airport, hasAirport, ground, groundEnabled, integrations, routing, recent, claims, people, loaded, offline, blocked, updatedAt, now, reload, reloadClaims }),
    [me, aircraft, live, airport, hasAirport, ground, groundEnabled, integrations, routing, recent, claims, people, loaded, offline, blocked, updatedAt, now, reload, reloadClaims]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
