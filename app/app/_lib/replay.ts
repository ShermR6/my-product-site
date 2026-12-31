// Replaying a recorded flight: where the aircraft was at any moment, read
// from its points, and the playback clock.

import { useEffect, useRef, useState } from "react";
import type { FlightPoint } from "./types";

export type ReplayFix = {
  lat: number;
  lon: number;
  /** Feet above sea level, when known. On the ground, the field's elevation. */
  alt: number | null;
  /** Over the ground, knots. */
  speed: number | null;
  heading: number | null;
  ground: boolean;
  /** Index of the recorded point at or before this moment. */
  index: number;
  /** Seconds between the recorded points either side: a long one is a gap in coverage. */
  gap: number;
  /** Inside such a gap: every number is worked out from its two ends, not heard. */
  estimated: boolean;
};

/** A stretch this long with no recorded point is shown as a gap in coverage. */
export const REPLAY_GAP_S = 90;
export const REPLAY_SPEEDS = [1, 10, 30, 60] as const;
/** A number missing from a point is taken from the ones around it, this far away at most. */
const HOLD_S = 45;
/** How much of the step between a point in the air and one on the ground is spent on the ground. */
const TOUCH_S = 5;

function bearing(a: FlightPoint, b: FlightPoint): number {
  const la1 = (a[1] * Math.PI) / 180, la2 = (b[1] * Math.PI) / 180;
  const dl = ((b[2] - a[2]) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(la2);
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function metresApart(a: FlightPoint, b: FlightPoint): number {
  const dy = (b[1] - a[1]) * 111_320;
  const dx = (b[2] - a[2]) * 111_320 * Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

/** The altitude (column 3) or speed (4) at `t`, between points `lo` and `hi`.
 *  Where one of them has none, the closest point that does is used, but never
 *  an altitude from the other side of a landing. `from` and `to` are when the
 *  change between the two starts and ends. */
function valueAt(points: FlightPoint[], lo: number, hi: number, col: 3 | 4, t: number, from: number, to: number): number | null {
  const find = (at: number, step: 1 | -1) => {
    for (let i = at; i >= 0 && i < points.length && Math.abs(points[i][0] - points[at][0]) <= HOLD_S; i += step) {
      if (points[i][col] != null) return i;
      if (col === 3 && points[i][6] === 1) return -1;
    }
    return -1;
  };
  const i = find(lo, -1), j = find(hi, 1);
  const a = i < 0 ? null : points[i][col], b = j < 0 ? null : points[j][col];
  if (a == null || b == null) {
    const k = a != null ? i : j;
    return k >= 0 && Math.abs(points[k][0] - t) <= HOLD_S ? points[k][col] : null;
  }
  const t0 = i === lo ? from : points[i][0], t1 = j === hi ? to : points[j][0];
  return a + (b - a) * (t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0);
}

/** From heading `a` to `b` the short way round, across north if need be. */
function turn(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

/** Where the aircraft was at unix second `t`, between the recorded points either side. */
export function fixAt(points: FlightPoint[], t: number): ReplayFix | null {
  if (!points.length) return null;
  let lo = 0, hi = points.length - 1;
  if (t <= points[0][0]) hi = 0;
  else if (t >= points[hi][0]) lo = hi;
  else {
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid][0] <= t) lo = mid; else hi = mid;
    }
  }
  const a = points[lo], b = points[hi];
  const span = b[0] - a[0];
  const f = span > 0 ? Math.min(1, Math.max(0, (t - a[0]) / span)) : 0;
  // Heading: turning evenly from one reported track to the next. Without them,
  // or when they do not match the way it went, the way it went.
  let heading = a[5] ?? b[5];
  if (lo !== hi && metresApart(a, b) > 15) {
    const went = bearing(a, b);
    const half = a[5] != null && b[5] != null && span < REPLAY_GAP_S ? turn(a[5], b[5]) : null;
    heading = half != null && Math.abs(turn((a[5] as number) + half / 2, went)) < 60
      ? ((a[5] as number) + half * f + 360) % 360
      : went;
  }
  // Landing or taking off between the two: it is on the ground for the few
  // seconds next to the ground point, and gets its height in the rest.
  const touch = Math.min(span / 4, TOUCH_S);
  const from = a[6] === 1 && b[6] !== 1 ? a[0] + touch : a[0];
  const to = b[6] === 1 && a[6] !== 1 ? b[0] - touch : b[0];
  const ground = a[6] === 1 ? b[6] === 1 || t <= from : b[6] === 1 && t >= to;
  return {
    lat: a[1] + (b[1] - a[1]) * f,
    lon: a[2] + (b[2] - a[2]) * f,
    alt: valueAt(points, lo, hi, 3, t, from, to),
    speed: valueAt(points, lo, hi, 4, t, a[0], b[0]),
    heading,
    ground,
    index: lo,
    gap: span,
    estimated: span >= REPLAY_GAP_S && f > 0 && f < 1,
  };
}

/** Whether the altitude at `t` is only what the transponder sent. An older
 *  backend does not say, and never corrects it. */
export function altitudeAsSent(uncorrected: [number, number][] | undefined, t: number): boolean {
  return !uncorrected || uncorrected.some(([from, to]) => t >= from && t <= to);
}

/** Stretches of the flight with no recorded point for REPLAY_GAP_S or more: [from, to] unix seconds. */
export function gapsOf(points: FlightPoint[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i < points.length; i++) {
    if (points[i][0] - points[i - 1][0] >= REPLAY_GAP_S) out.push([points[i - 1][0], points[i][0]]);
  }
  return out;
}

/** The playback clock: `at` runs from `start` to `end` at `speed` times real
 *  time while playing, and stops at the end. Updates about 20 times a second.
 *  A new flight (another start or end) starts over at its start, playing. */
export function useReplayClock(start: number, end: number) {
  const [s, setS] = useState({ start, end, at: start, playing: end > start });
  const [speed, setSpeed] = useState<number>(10);
  // A different flight: start over. Adjusting state while rendering, as React
  // recommends for state that follows a prop, instead of in an effect.
  const same = s.start === start && s.end === end;
  if (!same) setS({ start, end, at: start, playing: end > start });
  const at = same ? s.at : start;
  const playing = same ? s.playing : end > start;

  // Where the playhead really is, for the flight it belongs to: the loop moves
  // it every frame, the page hears about it 20 times a second.
  const cur = useRef({ start, t: at });
  const here = () => (cur.current.start === start ? cur.current.t : start);
  useEffect(() => { if (!playing) cur.current = { start, t: at }; }, [at, playing, start]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let shown = last;
    const step = (now: number) => {
      const t = Math.min(end, here() + ((now - last) / 1000) * speed);
      cur.current = { start, t };
      last = now;
      const done = t >= end;
      if (now - shown >= 50 || done) {
        shown = now;
        setS((p) => (p.start === start ? { ...p, at: t, playing: !done } : p));
      }
      if (!done) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed, start, end]);

  const seek = (t: number) => {
    const to = Math.min(end, Math.max(start, t));
    cur.current = { start, t: to };
    setS((p) => ({ ...p, at: to }));
  };
  const toggle = () => {
    let from = here();
    if (!playing && from >= end) from = start;            // play again from the top
    cur.current = { start, t: from };
    setS((p) => ({ ...p, at: from, playing: !playing }));
  };
  return { at, playing, speed, setSpeed, seek, toggle };
}
