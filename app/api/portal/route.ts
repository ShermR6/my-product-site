import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Stripe from "stripe";
import { accountBilling } from "@/lib/billing";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2026-01-28.clover",
});

/** Open Stripe's billing page, where a card is changed and a plan cancelled or kept. */
export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  }

  try {
    // The customer who has the running plan: someone who came back after
    // cancelling, or who changed their email, can have more than one.
    const { customerId } = await accountBilling(stripe, session.user.email);
    if (!customerId) {
      return NextResponse.json({ error: "There is no subscription on this account yet." }, { status: 404 });
    }

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${process.env.NEXTAUTH_URL}/dashboard?tab=billing`,
    });
    return NextResponse.json({ url: portalSession.url });
  } catch (err) {
    console.error("Billing portal error:", err);
    return NextResponse.json({ error: "The billing page could not be opened. Please try again, or contact us and we will make the change for you." }, { status: 502 });
  }
}
