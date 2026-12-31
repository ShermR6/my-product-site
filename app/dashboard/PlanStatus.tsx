"use client";

// Two lines about the plan on the dashboard: what the subscription is doing
// (Billing tab), and what is happening right after paying (Licenses tab).

import { useEffect, useState } from "react";
import Link from "next/link";
import { usd } from "@/lib/plan";

type Plan = {
  status: string; amount: number | null; interval: string | null; discounted: boolean;
  cancelled: boolean; endsAt: string | null; renewsAt: string | null;
};

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "";

function sentence(p: Plan): string {
  const price = p.amount !== null && p.interval ? `${usd(p.amount)} a ${p.interval}${p.discounted ? " before your discount" : ""}` : "";
  if (p.status === "past_due" || p.status === "unpaid") {
    return "Your last payment failed. Update your card under Manage subscription to keep your alerts running.";
  }
  if (p.cancelled) {
    return `Cancelled. Your plan runs until ${day(p.endsAt)} and you won't be charged again. To keep it, choose Manage subscription.`;
  }
  if (p.status === "trialing") return `Free trial until ${day(p.renewsAt)}.${price ? ` Then ${price}.` : ""} Cancel before that date and you pay nothing.`;
  return `Renews on ${day(p.renewsAt)}${price ? `, ${price}` : ""}. If you cancel, it runs until that date.`;
}

/** Undefined while loading or when it can't be read: the page says nothing then, rather than something wrong. */
export function PlanStatus() {
  const [plan, setPlan] = useState<Plan | null | undefined>(undefined);
  useEffect(() => {
    let gone = false;
    fetch("/api/billing").then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => { if (!gone) setPlan(d.plan ?? null); }).catch(() => {});
    return () => { gone = true; };
  }, []);

  if (plan === undefined) return null;
  return (
    <p role="status" style={{ fontSize: 14, lineHeight: 1.6, color: "var(--text)", margin: "0 0 16px" }}>
      {plan ? sentence(plan) : "You have no running subscription."}
    </p>
  );
}

const EVERY_MS = 3000;
const TRIES = 30;

/** Back from paying. Stripe tells us a few seconds later, so ask for the plan again until it is there. */
export function PlanStarting({ ready, onRefresh }: { ready: boolean; onRefresh: () => void }) {
  const [tries, setTries] = useState(0);
  const waiting = !ready && tries < TRIES;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => { onRefresh(); setTries((n) => n + 1); }, EVERY_MS);
    return () => clearTimeout(timer);
  }, [waiting, tries, onRefresh]);

  return (
    <div role="status" style={{ marginBottom: 16, padding: "14px 18px", borderRadius: 10, fontSize: 14, lineHeight: 1.6,
      background: "rgba(255,255,255,0.05)", color: "var(--text)", border: "1px solid rgba(255,255,255,0.18)" }}>
      {ready ? (
        <>Your plan is active. <Link href="/app" style={{ color: "var(--text)", fontWeight: 600, textDecoration: "underline" }}>Open FinalPing</Link></>
      ) : waiting ? (
        "Thank you. Your plan is being set up, which takes a few seconds."
      ) : (
        <>This is taking longer than usual. A bank payment can take a few days to clear. We will email you when your plan is active. Nothing to do, and no need to pay again. Questions? <Link href="/contact" style={{ color: "var(--text)", textDecoration: "underline" }}>Contact us</Link></>
      )}
    </div>
  );
}
