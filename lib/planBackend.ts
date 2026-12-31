// Server only: telling the tracker backend that a plan started, was paid for or
// ended. Each call throws when the backend did not take it, so the Stripe
// webhook can answer with an error and be sent the event again. All of them can
// be repeated (billing.py in aircraft-tracker-backend).

import type { License } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { INTERNAL_SECRET } from "@/lib/internalSecret";
import { getEntitlement } from "@/lib/entitlement";

const BACKEND_URL = "https://aircraft-tracker-backend-production.up.railway.app";

async function send(path: string, body: unknown, okToo: number[] = []): Promise<void> {
  const res = await fetch(`${BACKEND_URL}/api/licenses/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Webhook-Secret": INTERNAL_SECRET, "x-internal-secret": INTERNAL_SECRET },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok && !okToo.includes(res.status)) throw new Error(`Backend answered ${res.status} to ${path.split("/").pop()}`);
}

/** The address the account signs in with now, which may not be the one it bought with. */
export async function accountEmail(license: License): Promise<string> {
  const user = license.userId ? await prisma.user.findUnique({ where: { id: license.userId }, select: { email: true } }) : null;
  return (user?.email ?? license.purchaseEmail).toLowerCase().trim();
}

/** Teams licences were for a service that is shut down: there is nobody to tell. */
const isTeams = (license: License) => license.tier.startsWith("team-");

/** The plan runs, until its date if it has one. */
export async function pushPlan(license: License): Promise<void> {
  if (isTeams(license)) return;
  await send("provision", {
    license_key: license.licenseKey, tier: license.tier, email: await accountEmail(license),
    stripe_subscription_id: license.stripeSubscriptionId,
  });
  if (license.expiresAt) await send("renew", { license_key: license.licenseKey, expires_at: license.expiresAt.toISOString() });
}

/** The plan is over. If the account has another one, that takes its place. */
export async function pushEnd(license: License): Promise<void> {
  if (isTeams(license)) return;
  await send(`${license.licenseKey}/expire`, {}, [404]);      // 404: it was never there
  const email = await accountEmail(license);
  const other = await getEntitlement(email, license.userId);
  if (other.tier !== "free" && other.license_key) {
    await send("provision", { license_key: other.license_key, tier: other.tier, email });
  }
}
