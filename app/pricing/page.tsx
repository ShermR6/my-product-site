// app/pricing/page.tsx
import type { Metadata } from "next";
import PricingTabs from "./PricingTabs";
import { faqs } from "./faqs";
import { PLAN, usd } from "@/lib/plan";

export const metadata: Metadata = {
  title: "Pricing",
  description: `FinalPing is one plan for your whole organization: ${usd(PLAN.monthly)} a month or ${usd(PLAN.yearly)} a year for up to ${PLAN.aircraft} aircraft and as many people as you have. Every alert channel and Ground Station support included. ${PLAN.trialDays}-day free trial.`,
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

export default function PricingPage() {
  return (
    <main className="page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <div className="container">
        <div style={{ paddingTop: "48px" }}></div>
        <PricingTabs />
      </div>
    </main>
  );
}
