// Server only: what an account is paying for at Stripe.
//
// Checkout used to make a new Stripe customer for every purchase, and people
// can change their email here, so "the customer with this email" is neither one
// customer nor always the right one. Everything that asks about someone's
// billing goes through accountBilling(), which also follows their licences.

import type Stripe from "stripe";
import type { License } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { INTERNAL_SECRET } from "@/lib/internalSecret";
import { TRACKER_URL } from "@/lib/trackerSession";

/** Over for good. Every other status can still take money, now or later. */
const ENDED = new Set<Stripe.Subscription.Status>(["canceled", "incomplete_expired"]);

export function hasEnded(sub: Stripe.Subscription): boolean {
  return ENDED.has(sub.status);
}

/** When the period being paid for ends. Older API versions keep it on the subscription itself. */
export function periodEnd(sub: Stripe.Subscription): Date | null {
  const ends = [
    (sub as unknown as { current_period_end?: number }).current_period_end,
    ...(sub.items?.data ?? []).map((i) => i.current_period_end),
  ].filter((n): n is number => typeof n === "number");
  return ends.length ? new Date(Math.max(...ends) * 1000) : null;
}

/** When it stops because someone cancelled it, or null while it renews. */
export function cancelsOn(sub: Stripe.Subscription): Date | null {
  if (hasEnded(sub)) return null;
  if (sub.cancel_at) return new Date(sub.cancel_at * 1000);
  return sub.cancel_at_period_end ? periodEnd(sub) : null;
}

/** The date a cancelled plan runs to: never past what has been paid for, even if Stripe is told to stop later. */
export function endDate(sub: Stripe.Subscription): Date | null {
  const stops = cancelsOn(sub);
  const paid = periodEnd(sub);
  return stops && paid && paid < stops ? paid : stops;
}

export function longDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

const idOf = (ref: string | { id: string } | null | undefined): string | null =>
  (typeof ref === "string" ? ref : ref?.id) ?? null;

/** A call for something Stripe may no longer have: null then, and still an error for anything else. */
async function orMissing<T>(call: Promise<T>): Promise<T | null> {
  try {
    return await call;
  } catch (err) {
    if ((err as { code?: string })?.code === "resource_missing") return null;
    throw err;
  }
}

/** Licences that belong to this account, whichever email it had when it bought them. */
export function ownLicenses(email: string, userId: string | null) {
  return { OR: [...(userId ? [{ userId }] : []), { purchaseEmail: email, userId: null }] };
}

export type AccountBilling = {
  /** Every subscription, ended ones too, newest first. */
  subscriptions: Stripe.Subscription[];
  /** The one that is running, if any. */
  live: Stripe.Subscription | null;
  /** Whether a free trial was ever started with this address, by whoever had it then. */
  addressHadTrial: boolean;
  /** Whose billing page to open. */
  customerId: string | null;
  /** This account's own customer with its current email, to buy with again. */
  sameEmailCustomerId: string | null;
};

export async function accountBilling(stripe: Stripe, emailIn: string): Promise<AccountBilling> {
  const email = emailIn.toLowerCase().trim();
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const found = new Map<string, Stripe.Subscription>();

  // An address can be given up and taken by somebody else, and nobody has to
  // prove one to sign up with it. So a subscription found by its address is
  // left out when it is another account's, and with it everything else that
  // customer has: one billing page shows all of it. A customer is only used
  // again when a licence of this account says it is theirs.
  const mine = new Set<string>();
  const foreign = new Set<string>();
  let addressHadTrial = false;
  const customers = await stripe.customers.list({ email, limit: 100 });
  for (const customer of customers.data) {
    const subs = await stripe.subscriptions.list({ customer: customer.id, status: "all", limit: 100 });
    addressHadTrial ||= subs.data.some((s) => s.trial_start && s.status !== "incomplete_expired");
    const owners = await Promise.all(subs.data.map(async (sub) => ({
      license: await licenseForSubscription(stripe, sub.id), buyer: sub.metadata?.userId || null,
    })));
    if (owners.some(({ license, buyer }) => [license?.userId, buyer].some((id) => id && id !== user?.id))) {
      foreign.add(customer.id);
      continue;
    }
    if (owners.some(({ license }) => license)) mine.add(customer.id);
    for (const sub of subs.data) found.set(sub.id, sub);
  }

  const licenses = await prisma.license.findMany({ where: ownLicenses(email, user?.id ?? null) });
  for (const license of licenses) {
    let id = license.stripeSubscriptionId;
    if (!id && license.stripeSessionId) {
      id = idOf((await orMissing(stripe.checkout.sessions.retrieve(license.stripeSessionId)))?.subscription);
    }
    if (!id || found.has(id)) continue;
    const sub = await orMissing(stripe.subscriptions.retrieve(id));
    if (!sub) continue;
    found.set(sub.id, sub);
    const owner = idOf(sub.customer);
    if (owner && !foreign.has(owner)) mine.add(owner);
  }

  const subscriptions = [...found.values()].sort((a, b) => b.created - a.created);
  // "incomplete" never got its first payment. Teams was a separate product, since shut down.
  const live = subscriptions.find(
    (s) => !hasEnded(s) && s.status !== "incomplete" && !s.metadata?.tier?.startsWith("team-")
  ) ?? null;
  return {
    subscriptions,
    live,
    addressHadTrial,
    // A running one with no licence yet was paid for moments ago.
    customerId: [live, ...subscriptions].map((s) => idOf(s?.customer))
      .find((c, i) => c && !foreign.has(c) && (mine.has(c) || (i === 0 && live))) ?? null,
    sameEmailCustomerId: customers.data.find((c) => mine.has(c.id))?.id ?? null,
  };
}

/** Why this account should not be sold a plan right now, as a sentence, or null. */
export async function whyNotSell(email: string, billing: AccountBilling): Promise<string | null> {
  const live = billing.live;
  if (live) {
    const ends = cancelsOn(live);
    if (ends) return `Your plan is cancelled but runs until ${longDate(ends)}. To keep it, open Billing on your dashboard and choose Manage subscription.`;
    if (live.status === "past_due" || live.status === "unpaid") {
      return "You already have a plan, but the last payment failed. Update your card under Billing on your dashboard.";
    }
    return "You already have a plan, so there is nothing to buy. Manage it under Billing on your dashboard.";
  }
  const organization = await memberOf(email);
  if (organization) {
    return `You are in ${organization}, and its owner pays for the plan. To start a plan of your own, first leave it on the Organization page.`;
  }
  return null;
}

/** The organization this person works in when it is someone else's. Null when the tracker can't say: that never stops a sale. */
async function memberOf(email: string): Promise<string | null> {
  try {
    const res = await fetch(`${TRACKER_URL}/api/internal/membership`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": INTERNAL_SECRET },
      body: JSON.stringify({ email: email.toLowerCase().trim() }),
      signal: AbortSignal.timeout(4000),
    });
    return res.ok ? ((await res.json())?.member_of ?? null) : null;
  } catch {
    return null;
  }
}

/** Stop every subscription of an account that is being deleted: trials and failed payments too, which would charge later. */
export async function cancelAllBilling(stripe: Stripe, email: string): Promise<void> {
  const { subscriptions } = await accountBilling(stripe, email);
  for (const sub of subscriptions) {
    if (!hasEnded(sub)) await orMissing(stripe.subscriptions.cancel(sub.id));
  }
}

/**
 * The licence a Stripe subscription belongs to, matched on the subscription
 * and nothing else: an email can have several licences, and guessing between
 * them once expired the wrong one.
 *
 * Licences sold between May and December 2026 were saved without their
 * subscription id. For those Stripe is asked which checkout started the
 * subscription, which the licence does have, and the id is filled in.
 */
export async function licenseForSubscription(stripe: Stripe, subscriptionId: string | null): Promise<License | null> {
  if (!subscriptionId) return null;
  const known = await prisma.license.findFirst({ where: { stripeSubscriptionId: subscriptionId } });
  if (known) return known;
  const sessions = await stripe.checkout.sessions.list({ subscription: subscriptionId, limit: 1 });
  const sessionId = sessions.data[0]?.id;
  if (!sessionId) return null;
  const license = await prisma.license.findFirst({ where: { stripeSessionId: sessionId, stripeSubscriptionId: null } });
  if (!license) return null;
  return prisma.license.update({ where: { id: license.id }, data: { stripeSubscriptionId: subscriptionId } });
}
