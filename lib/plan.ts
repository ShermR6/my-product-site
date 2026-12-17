// The one paid plan, in one place. Safe to import from pages.
//
// Since 16 December 2026 the plan is for an organization: one account shared by
// as many people as it has (tier "org"). "starter", "premium" and "pro" are the
// single-person plan sold before that, under three names; those subscriptions
// keep their price and limits. The backend enforces the limits (TIER_LIMITS and
// plans.py in aircraft-tracker-backend): these numbers are for display.

export const PLAN = {
  /** Tier written on new licences. */
  tier: "org",
  name: "Organization",
  /** Since 16 December 2026. Change the price here: checkout follows it (lib/planCheckout.ts). */
  monthly: 49,
  /** Charged once a year: ten monthly payments instead of twelve. */
  yearly: 490,
  yearlyPerMonth: 40.83,
  yearlySaving: 17,
  trialDays: 7,
  /** Money-back window on the first payment. Renewals are not refundable. */
  refundDays: 14,
  aircraft: 15,
  /** Shared by everyone in the organization. */
  smsPerMonth: 500,
} as const;

export type Billing = "monthly" | "yearly";

/** The plan sold until 16 December 2026, under every name it had. */
const OLD_PLAN_TIERS = new Set(["starter", "premium", "pro"]);
const OLD_PLAN_NAME = "Personal";

/** An amount as it is written: $49, or $40.83. */
export function usd(n: number): string {
  return `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
}

/** Whether checkout should sell the plan for this name. The old names buy today's plan. */
export function isPlanTier(tier: unknown): boolean {
  return typeof tier === "string" && (baseTier(tier) === PLAN.tier || OLD_PLAN_TIERS.has(baseTier(tier)));
}

/** "premium-yearly" -> "premium". Billing period is not part of a tier. */
export function baseTier(tier: string): string {
  return tier.replace(/-yearly$/, "");
}

/** How a tier is named to customers. */
export function planLabel(tier: string | null | undefined): string {
  if (!tier) return PLAN.name;
  if (tier === "owner") return "Owner";
  if (OLD_PLAN_TIERS.has(baseTier(tier))) return OLD_PLAN_NAME;
  if (tier.startsWith("team-")) return `Team ${baseTier(tier).slice(5).replace(/^./, (c) => c.toUpperCase())}`;
  return PLAN.name;
}
