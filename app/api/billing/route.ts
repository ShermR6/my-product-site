import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Stripe from "stripe";
import { accountBilling, cancelsOn, endDate, periodEnd } from "@/lib/billing";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2026-01-28.clover",
});

/** The signed-in account's subscription as Stripe has it now, for the Billing page. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  }

  try {
    const { live } = await accountBilling(stripe, session.user.email);
    if (!live) return NextResponse.json({ plan: null });
    const price = live.items.data[0]?.price;
    return NextResponse.json({
      plan: {
        status: live.status,
        amount: typeof price?.unit_amount === "number" ? price.unit_amount / 100 : null,
        interval: price?.recurring?.interval ?? null,
        discounted: (live.discounts?.length ?? 0) > 0,
        cancelled: cancelsOn(live) !== null,
        endsAt: endDate(live)?.toISOString() ?? null,
        renewsAt: periodEnd(live)?.toISOString() ?? null,
      },
    });
  } catch (err) {
    console.error("Billing status error:", err);
    return NextResponse.json({ error: "Billing status is not available" }, { status: 502 });
  }
}
