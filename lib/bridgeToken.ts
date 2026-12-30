// The short-lived token this site hands the tracker backend to vouch for a
// signed-in account; the backend passes it back to
// /api/auth/google/desktop-verify to check. It is signed rather than stored:
// the app's first page load asks for several things at once, each of which may
// need one, and a single stored token meant each new one cancelled the last.
// It only ever travels between the two servers.

import crypto from "crypto";
import { INTERNAL_SECRET } from "./internalSecret";

const LIFE_SECONDS = 60;
const SHAPE = /^b1\.(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/;

function sign(email: string, expires: string, nonce: string): string {
  return crypto.createHmac("sha256", INTERNAL_SECRET)
    .update(JSON.stringify(["tracker-bridge", email.toLowerCase().trim(), expires, nonce])).digest("hex");
}

export function makeBridgeToken(email: string, now = Date.now()): string {
  if (!INTERNAL_SECRET) throw new Error("No internal secret");
  const expires = String(Math.floor(now / 1000) + LIFE_SECONDS);
  const nonce = crypto.randomBytes(16).toString("hex");
  return `b1.${expires}.${nonce}.${sign(email, expires, nonce)}`;
}

export function validBridgeToken(token: unknown, email: string, now = Date.now()): boolean {
  const m = typeof token === "string" && INTERNAL_SECRET ? SHAPE.exec(token) : null;
  if (!m || Number(m[1]) * 1000 < now) return false;
  return crypto.timingSafeEqual(Buffer.from(m[3], "hex"), Buffer.from(sign(email, m[1], m[2]), "hex"));
}
