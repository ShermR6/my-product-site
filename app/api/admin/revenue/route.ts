import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: "2026-01-28.clover" });

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email || session.user.email !== process.env.ADMIN_EMAIL) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfMonthTs = Math.floor(startOfMonth.getTime() / 1000);

  let activeSubscribers = 0;
  let newThisMonth = 0;
  for await (const sub of stripe.subscriptions.list({ status: "active", limit: 100 })) {
    activeSubscribers++;
    if (sub.created >= startOfMonthTs) newThisMonth++;
  }

  // Subscriptions that ended this month, whenever they were started.
  let churnThisMonth = 0;
  for await (const sub of stripe.subscriptions.list({ status: "canceled", limit: 100 })) {
    if (sub.ended_at && sub.ended_at >= startOfMonthTs) churnThisMonth++;
  }

  // Revenue of the last 12 months, less what was refunded.
  const twelveMonthsAgo = Math.floor(new Date(now.getFullYear() - 1, now.getMonth(), 1).getTime() / 1000);
  let totalRevenue = 0;
  let hardwareRevenue = 0;
  let revenueThisMonth = 0;

  // What was paid through an invoice is a subscription; the rest is hardware.
  // Charges no longer name their invoice (Stripe API 2025-03-31 and later).
  const invoiced = new Set<string>();
  for await (const p of stripe.invoicePayments.list({ status: "paid", created: { gte: twelveMonthsAgo }, limit: 100 })) {
    for (const ref of [p.payment.payment_intent, p.payment.charge]) {
      if (ref) invoiced.add(typeof ref === "string" ? ref : ref.id);
    }
  }

  for await (const charge of stripe.charges.list({ created: { gte: twelveMonthsAgo }, limit: 100 })) {
    if (charge.status !== "succeeded") continue;
    const amount = (charge.amount - (charge.amount_refunded ?? 0)) / 100;
    totalRevenue += amount;
    if (charge.created >= startOfMonthTs) revenueThisMonth += amount;
    const intent = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
    if (!invoiced.has(charge.id) && !(intent && invoiced.has(intent))) hardwareRevenue += amount;
  }

  return NextResponse.json({
    activeSubscribers,
    newThisMonth,
    churnThisMonth,
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    hardwareRevenue: Math.round(hardwareRevenue * 100) / 100,
    revenueThisMonth: Math.round(revenueThisMonth * 100) / 100,
  });
}
