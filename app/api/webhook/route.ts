import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { INTERNAL_SECRET } from "@/lib/internalSecret";
import { PLAN, planLabel, usd } from "@/lib/plan";
import { cancelsOn, endDate, hasEnded, licenseForSubscription, longDate } from "@/lib/billing";
import { accountEmail, pushEnd, pushPlan } from "@/lib/planBackend";
import { LICENSE_GRACE_MS } from "@/lib/entitlement";
import { Resend } from "resend";
import crypto from "crypto";
import * as React from "react";

import { OrderConfirmation } from "@/emails/OrderConfirmation";
import { AdminOrderAlert } from "@/emails/AdminOrderAlert";
import { LicenseKey } from "@/emails/LicenseKey";
import { GroundStationEnabled } from "@/emails/GroundStationEnabled";
import { SubscriptionRenewed } from "@/emails/SubscriptionRenewed";
import { SubscriptionCancelled } from "@/emails/SubscriptionCancelled";
import { CancellationScheduled } from "@/emails/CancellationScheduled";
import { TrialEndingSoon } from "@/emails/TrialEndingSoon";
import { PaymentFailed } from "@/emails/PaymentFailed";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: "2026-01-28.clover" });
const resend = new Resend(process.env.RESEND_API_KEY);

const BACKEND_URL = "https://aircraft-tracker-backend-production.up.railway.app";

// Where an invoice keeps its subscription id. Older API versions put it on
// invoice.subscription; from 2025 it moved under invoice.parent. Handle both.
function subscriptionIdFromInvoice(invoice: Stripe.Invoice): string | null {
  const direct = (invoice as any).subscription;
  if (typeof direct === "string") return direct;
  if (direct?.id && typeof direct.id === "string") return direct.id;

  const viaParent = (invoice as any).parent?.subscription_details?.subscription;
  if (typeof viaParent === "string") return viaParent;
  if (viaParent?.id && typeof viaParent.id === "string") return viaParent.id;

  return null;
}

/**
 * Send one email at most once: Resend drops a repeat of the same key for a
 * day, so a redelivered event does not write to the customer again. A failed
 * email never fails the event: what was paid for matters more.
 */
async function mail(key: string, to: string, subject: string, react: React.ReactElement) {
  try {
    const { error } = await resend.emails.send(
      { from: "FinalPing <noreply@finalpingapp.com>", to, subject, react },
      { idempotencyKey: key }
    );
    if (error) console.error(`Email ${key} not sent: ${error.name}`);
  } catch (err) {
    console.error(`Email ${key} not sent: ${(err as Error)?.name}`);
  }
}

/** What the subscription costs per period, as "$49 a month", or null. */
function priceOf(sub: Stripe.Subscription | null): string | null {
  const price = sub?.items?.data?.[0]?.price;
  if (typeof price?.unit_amount !== "number" || !price.recurring) return null;
  return `${usd(price.unit_amount / 100)} a ${price.recurring.interval}`;
}

/** The end of the last period an invoice pays for. */
function paidThrough(invoice: Stripe.Invoice): Date | null {
  const ends = (invoice.lines?.data ?? []).map((l) => l.period?.end).filter((n): n is number => typeof n === "number");
  return ends.length ? new Date(Math.max(...ends) * 1000) : null;
}

/** An event for a licence that is over must not touch it. */
const isOver = (license: { status: string }) => license.status === "expired" || license.status === "revoked";

const HARDWARE_TIERS = new Set([
  "ground-station-kit", "ground-station-kit-built",
  "ground-station-kit-stubby", "ground-station-kit-stubby-built",
  "pro-stick-plus", "stand-antenna", "stubby-antenna-solo",
]);

/**
 * One key per checkout, worked out from it: when Stripe delivers the same
 * purchase twice at the same moment, the second finds the key taken.
 */
function licenseKeyFor(sessionId: string, tier: string): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const bytes = crypto.createHmac("sha256", process.env.STRIPE_WEBHOOK_SECRET!).update(`license:${sessionId}`).digest();
  const segments = Array.from({ length: 4 }, (_, s) =>
    Array.from({ length: 4 }, (_, i) => chars[bytes[s * 4 + i] % chars.length]).join("")
  );
  return `${tier.startsWith("team-") ? "FPT" : "FP"}-${segments.join("-")}`;
}

export async function POST(req: NextRequest) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature")!;

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (err) {
    console.error("Webhook signature failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // Anything that could not be finished is answered with an error, and Stripe
  // sends the event again (for three days, less and less often). So everything
  // below has to be safe to run twice.
  try {
    return await fulfil(event);
  } catch (err) {
    console.error(`Webhook ${event.type} ${event.id} not finished, Stripe will retry:`, err);
    return NextResponse.json({ error: "Not finished" }, { status: 500 });
  }
}

async function fulfil(event: Stripe.Event): Promise<NextResponse> {
  // ── checkout.session.completed ─────────────────────────────────────────────
  // A delayed payment method (a bank debit, for one) finishes the checkout
  // before the money arrives: payment_status is "unpaid", and Stripe sends
  // async_payment_succeeded once it clears. Nothing is handed over until then.
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (event.type === "checkout.session.completed" && session.payment_status === "unpaid") {
      return NextResponse.json({ received: true, awaiting: "payment" });
    }

    // ── Plan upgrade (one-time difference charge) ───────────────────────────
    // Must run before the license branch below, otherwise the paid upgrade
    // falls through and mints a bogus empty-tier "Starter" license.
    if (session.metadata?.type === "upgrade") {
      const { licenseKey, newTier, subscriptionId, newPriceId } =
        (session.metadata ?? {}) as Record<string, string>;
      try {
        if (subscriptionId && newPriceId) {
          const sub = await stripe.subscriptions.retrieve(subscriptionId);
          await stripe.subscriptions.update(subscriptionId, {
            items: [{ id: sub.items.data[0].id, price: newPriceId }],
            proration_behavior: "none",
          });
        }
        if (licenseKey && newTier) {
          await prisma.license.updateMany({ where: { licenseKey }, data: { tier: newTier } });
          await fetch(`${BACKEND_URL}/api/licenses/${licenseKey}/tier`, {
            method: "PUT",
            headers: { "Content-Type": "application/json", "x-internal-secret": INTERNAL_SECRET },
            body: JSON.stringify({ tier: newTier }),
          });
        }
        console.log(`Plan upgraded to ${newTier} for license ${licenseKey}`);
      } catch (err) {
        console.error("Upgrade fulfillment failed:", err);
      }
      return NextResponse.json({ received: true });
    }

    const tier = session.metadata?.tier ?? "";
    const customerEmail = session.customer_details?.email ?? session.metadata?.email;

    if (!customerEmail) {
      console.error("No customer email in session");
      return NextResponse.json({ error: "No email" }, { status: 400 });
    }

    const email = customerEmail.toLowerCase().trim();

    // ── Ground Station software purchase ────────────────────────────────────
    if (tier === "ground-station") {
      await prisma.user.updateMany({
        where: { email },
        data: { groundStationEnabled: true },
      });

      try {
        await fetch(`${BACKEND_URL}/api/admin/grant-ground-station`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-internal-secret": INTERNAL_SECRET },
          body: JSON.stringify({ email, enabled: true }),
        });
      } catch (err) {
        console.error("Failed to enable ground station on Railway:", err);
      }

      await resend.emails.send({
        from: "FinalPing <noreply@finalpingapp.com>",
        to: email,
        subject: "FinalPing Ground Station: You're all set!",
        react: React.createElement(GroundStationEnabled),
      });

      console.log(`Ground station enabled for ${email}`);
      return NextResponse.json({ received: true });
    }

    // ── Physical hardware order ──────────────────────────────────────────────
    const isCartOrder = session.metadata?.cart === "true";

    if (isCartOrder || HARDWARE_TIERS.has(tier)) {
      const fullSession = await stripe.checkout.sessions.retrieve(session.id, {
        expand: ["line_items"],
      });

      let shippingName = fullSession.customer_details?.name ?? email;
      let addressLine = "No address captured";

      const rawAddr = session.metadata?.shippingAddress;
      if (rawAddr) {
        try {
          const addr = JSON.parse(rawAddr);
          shippingName = addr.name || shippingName;
          const parts = [addr.line1];
          if (addr.line2) parts.push(addr.line2);
          parts.push(`${addr.city}, ${addr.state} ${addr.zip}`);
          addressLine = parts.join(", ");
        } catch {}
      } else {
        const sd = (fullSession as any).shipping_details ?? (fullSession as any).shipping;
        const sa = sd?.address ?? fullSession.customer_details?.address;
        if (sd?.name) shippingName = sd.name;
        if (sa) addressLine = `${sa.line1}${sa.line2 ? ", " + sa.line2 : ""}, ${sa.city}, ${sa.state} ${sa.postal_code}`;
      }

      const lineItems = fullSession.line_items?.data ?? [];
      const amountTotal = fullSession.amount_total ?? 0;
      const firstName = shippingName.split(" ")[0];

      const items = lineItems.map(item => ({
        description: item.description ?? "Item",
        amount: item.amount_total != null ? `$${(item.amount_total / 100).toFixed(2)}` : "",
        quantity: item.quantity ?? 1,
      }));

      const totalFormatted = `$${(amountTotal / 100).toFixed(2)}`;

      // The order first: if it can't be saved, Stripe has to send this again.
      await prisma.order.upsert({
        where: { stripeSessionId: session.id },
        create: {
          stripeSessionId: session.id,
          customerEmail: email,
          customerName: shippingName,
          shippingAddress: addressLine,
          items,
          totalFormatted,
          status: "pending",
        },
        update: {},
      });
      await Promise.all([
        mail(`order/${session.id}`, email, "Your FinalPing order is confirmed",
          React.createElement(OrderConfirmation, { firstName, shippingName, shippingAddress: addressLine, items, totalFormatted })),
        mail(`order-admin/${session.id}`, process.env.ADMIN_NOTIFY_EMAIL || process.env.ADMIN_EMAIL!,
          `New order: ${shippingName} — ${totalFormatted}`,
          React.createElement(AdminOrderAlert, {
            customerName: shippingName, customerEmail: email, shippingAddress: addressLine, items, totalFormatted, stripeSession: session.id,
          })),
      ]);

      console.log(`Hardware order received from ${email}`);
      return NextResponse.json({ received: true });
    }

    // ── The plan ─────────────────────────────────────────────────────────────
    // Who is buying was written on the session by our own checkout. The
    // subscription is read fresh: this event can arrive late, after a
    // cancellation, and must not hand out a plan that is already over.
    const buyer = (session.metadata?.email ?? email).toLowerCase().trim();
    const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? null;
    const sub = subscriptionId ? await stripe.subscriptions.retrieve(subscriptionId) : null;
    const isTrial = session.metadata?.is_trial === "true";

    let license = await prisma.license.findFirst({ where: { stripeSessionId: session.id } });
    if (!license) {
      const buyerId = session.metadata?.userId;
      const user = (buyerId ? await prisma.user.findUnique({ where: { id: buyerId } }) : null)
        ?? await prisma.user.findUnique({ where: { email: buyer } });
      const licenseKey = licenseKeyFor(session.id, tier);
      const over = !!sub && hasEnded(sub);
      try {
        license = await prisma.license.create({
          data: {
            purchaseEmail: buyer,
            userId: user?.id ?? undefined,
            licenseKey,
            tier,
            status: over ? "expired" : "active",
            activatedAt: new Date(),
            // No date until Stripe gives one: a renewal, a cancellation or a failed payment.
            expiresAt: over ? new Date() : sub ? endDate(sub) : null,
            stripeSessionId: session.id,
            stripeSubscriptionId: subscriptionId,
            // Mark the trial as used so it can't be started again (M4).
            hadTrial: isTrial,
          },
        });
      } catch (err) {
        // The same purchase, delivered twice at once: the other one made it.
        license = await prisma.license.findUnique({ where: { licenseKey } });
        if (!license) throw err;
      }
    } else if (!license.stripeSubscriptionId && subscriptionId) {
      license = await prisma.license.update({ where: { id: license.id }, data: { stripeSubscriptionId: subscriptionId } });
    }
    if (isOver(license)) return NextResponse.json({ received: true });

    await pushPlan(license);

    const tierLabel = planLabel(tier);
    const trialEnd = isTrial && sub?.trial_end ? longDate(new Date(sub.trial_end * 1000)) : undefined;
    await mail(`license/${session.id}`, buyer,
      trialEnd ? "Your FinalPing trial has started" : `Your FinalPing ${tierLabel} plan is active`,
      React.createElement(LicenseKey, { email: buyer, licenseKey: license.licenseKey, tierLabel, trialEnd, price: priceOf(sub) ?? undefined }));

    console.log(`License provisioned: ${license.licenseKey}`);
  }

  // ── A payment went through ────────────────────────────────────────────────
  // subscription_cycle is a renewal, or the first payment after a trial;
  // subscription_update is a switch between monthly and yearly. The very first
  // payment is subscription_create, which checkout.session.completed handles.
  if (event.type === "invoice.payment_succeeded" || event.type === "invoice.paid") {
    const invoice = event.data.object as Stripe.Invoice;
    const renewal = invoice.billing_reason === "subscription_cycle";

    if (renewal || invoice.billing_reason === "subscription_update") {
      const subscriptionId = subscriptionIdFromInvoice(invoice);
      let license = await licenseForSubscription(stripe, subscriptionId);
      if (!license) {
        console.error(`No licence matches the paid subscription ${subscriptionId}`);
        return NextResponse.json({ received: true });
      }
      if (isOver(license)) return NextResponse.json({ received: true });

      // Paid through the end of the period this invoice covers: a month or a
      // year. The date only ever moves forward, so a repeat changes nothing.
      const until = paidThrough(invoice);
      if (!until) throw new Error(`Invoice ${invoice.id} has no period`);
      if (!license.expiresAt || until > license.expiresAt) {
        license = await prisma.license.update({ where: { id: license.id }, data: { expiresAt: until } });
      }
      await pushPlan(license);

      if (renewal && until.getTime() > Date.now()) {
        const tierLabel = planLabel(license.tier);
        await mail(`renewed/${invoice.id}`, await accountEmail(license), `FinalPing ${tierLabel}: Subscription Renewed`,
          React.createElement(SubscriptionRenewed, { tierLabel, expiryFormatted: longDate(until) }));
      }
      console.log(`License ${license.licenseKey} paid until ${until.toISOString()}`);
    }
  }

  // ── The subscription changed: cancelled for later, or kept after all ──────
  // Cancelling in the billing portal leaves the subscription running until the
  // period ends, and customer.subscription.deleted follows then. The date is
  // written down now as well, so the plan ends on it even if that event is lost.
  if (event.type === "customer.subscription.updated") {
    const seen = event.data.object as Stripe.Subscription;
    let license = await licenseForSubscription(stripe, seen.id);
    if (!license || isOver(license)) return NextResponse.json({ received: true });

    // What Stripe says now, not what it said when this event was written.
    const sub = await stripe.subscriptions.retrieve(seen.id);
    const ends = endDate(sub);
    if (ends && (sub.status === "active" || sub.status === "trialing")) {
      if (!license.expiresAt || ends > license.expiresAt) {
        license = await prisma.license.update({ where: { id: license.id }, data: { expiresAt: ends } });
      }
      await pushPlan(license);

      const before = event.data.previous_attributes as Partial<Stripe.Subscription> | undefined;
      const justCancelled = !!cancelsOn(seen) && !!before && ("cancel_at" in before || "cancel_at_period_end" in before);
      if (justCancelled) {
        await mail(`cancelled/${event.id}`, await accountEmail(license), "Your FinalPing plan is cancelled",
          React.createElement(CancellationScheduled, { endsFormatted: longDate(ends), isTrial: sub.status === "trialing" }));
      }
    }
  }

  // ── The subscription is over ──────────────────────────────────────────────
  if (event.type === "customer.subscription.deleted") {
    const subscription = event.data.object as Stripe.Subscription;
    let license = await licenseForSubscription(stripe, subscription.id);
    if (!license) {
      console.error(`No licence matches the ended subscription ${subscription.id}`);
      return NextResponse.json({ received: true });
    }
    if (license.status === "revoked") return NextResponse.json({ received: true });

    const endedAt = subscription.ended_at ? new Date(subscription.ended_at * 1000) : new Date();
    if (license.status !== "expired") {
      license = await prisma.license.update({ where: { id: license.id }, data: { status: "expired", expiresAt: endedAt } });
    }
    await pushEnd(license);

    await mail(`ended/${subscription.id}`, await accountEmail(license), "Your FinalPing subscription has ended",
      React.createElement(SubscriptionCancelled, { tierLabel: planLabel(license.tier), expiredFormatted: longDate(endedAt) }));
    console.log(`License ended: ${license.licenseKey}`);
  }

  // ── The trial ends in three days ──────────────────────────────────────────
  if (event.type === "customer.subscription.trial_will_end") {
    const subscription = event.data.object as Stripe.Subscription;
    const license = await licenseForSubscription(stripe, subscription.id);
    const sub = license ? await stripe.subscriptions.retrieve(subscription.id) : null;
    // Someone who has already cancelled is not about to be charged.
    if (license && sub?.status === "trialing" && sub.trial_end && !cancelsOn(sub)) {
      const trialEndFormatted = longDate(new Date(sub.trial_end * 1000));
      await mail(`trial-ending/${sub.id}`, await accountEmail(license), `Your FinalPing trial ends on ${trialEndFormatted}`,
        React.createElement(TrialEndingSoon, { trialEndFormatted, price: priceOf(sub) ?? `${usd(PLAN.monthly)} a month` }));
    }
  }

  // ── A payment failed ──────────────────────────────────────────────────────
  // Stripe tries the card again over the following days. A card refused while
  // buying (subscription_create) is shown by Checkout itself.
  if (event.type === "invoice.payment_failed") {
    const invoice = event.data.object as Stripe.Invoice;
    if (invoice.billing_reason === "subscription_create") return NextResponse.json({ received: true });

    const subscriptionId = subscriptionIdFromInvoice(invoice);
    let license = await licenseForSubscription(stripe, subscriptionId);
    if (!license || isOver(license)) return NextResponse.json({ received: true });

    // This event can arrive after the retry that worked.
    const sub = await stripe.subscriptions.retrieve(subscriptionId!);
    if (sub.status !== "past_due" && sub.status !== "unpaid") return NextResponse.json({ received: true });

    // A plan that has never been renewed has no date yet. What was paid for
    // ends where the unpaid period starts.
    if (!license.expiresAt && invoice.billing_reason === "subscription_cycle") {
      const starts = sub.items.data.map((i) => i.current_period_start).filter((n) => typeof n === "number");
      if (starts.length) {
        license = await prisma.license.update({ where: { id: license.id }, data: { expiresAt: new Date(Math.min(...starts) * 1000) } });
      }
    }
    await pushPlan(license);

    const stops = license.expiresAt ? new Date(license.expiresAt.getTime() + LICENSE_GRACE_MS) : null;
    await mail(`payment-failed/${invoice.id}/${invoice.attempt_count ?? 1}`, await accountEmail(license),
      "Action required: your FinalPing payment failed",
      React.createElement(PaymentFailed, {
        tierLabel: planLabel(license.tier),
        attemptCount: invoice.attempt_count ?? 1,
        stopsFormatted: stops ? longDate(stops) : undefined,
        stopped: !!stops && stops.getTime() < Date.now(),
      }));
  }

  return NextResponse.json({ received: true });
}
