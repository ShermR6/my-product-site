// Client for the tracker backend. Every call goes to this site's own
// /api/tracker proxy, which attaches the user's tracker session on the server.

import { allowedWithoutPlan } from "@/lib/planFree";

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly detail: string) {
    super(detail);
  }
}

/** Fired on the window when someone without a plan tries to change something. */
export const PAYWALL_EVENT = "fp-paywall";
const NO_PLAN_TEXT = "Start your free trial to make changes.";

// Accounts without a plan can look around the app but not change anything,
// except what lib/planFree.ts lists.
let preview = false;
export function setPreview(on: boolean) {
  preview = on;
}

function askToSubscribe(): ApiError {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PAYWALL_EVENT));
  return new ApiError(402, NO_PLAN_TEXT);
}

function detailOf(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "detail" in body) {
    const d = (body as { detail: unknown }).detail;
    if (d === "tracker_unavailable") return fallback;      // for the page's code, not for people
    if (typeof d === "string") return d;
    // FastAPI validation errors: [{loc, msg}, ...]
    if (Array.isArray(d)) {
      return d.map((e) => (e && typeof e === "object" && "msg" in e ? String((e as { msg: unknown }).msg) : "")).filter(Boolean).join(". ") || fallback;
    }
  }
  return fallback;
}

/**
 * Call the tracker. `path` is the backend path without the /api/ prefix,
 * e.g. api<Aircraft[]>("aircraft").
 */
export async function api<T>(path: string, init: { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? "GET";
  if (preview && method !== "GET" && !allowedWithoutPlan(method, path)) throw askToSubscribe();
  let res: Response;
  try {
    res = await fetch(`/api/tracker/${path}`, {
      method,
      headers: {
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(method !== "GET" ? { "x-fp-app": "1" } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "Can't reach FinalPing. Check your connection.");
  }

  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }

  if (!res.ok) {
    // The server refuses changes without a plan too, whatever this page believed.
    if (res.status === 402 && method !== "GET") throw askToSubscribe();
    const fallback =
      res.status === 502 ? "The tracker isn't responding right now." :
      res.status === 401 ? "Your session has ended. Sign in again." :
      "Something went wrong.";
    throw new ApiError(res.status, detailOf(body, fallback));
  }
  return body as T;
}

/** A message fit to show a person, from anything a call might throw. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.detail;
  return "Something went wrong.";
}
