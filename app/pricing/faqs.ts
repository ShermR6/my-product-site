// app/pricing/faqs.ts
// Shared between the pricing UI (PricingTabs) and the FAQPage JSON-LD in page.tsx.

import { PLAN, usd } from "@/lib/plan";

export const faqs = [
  {
    q: "How does the free trial work?",
    a: "You get 7 days of the full plan. Starting the trial needs a card, but nothing is charged until the trial ends, and you can cancel before then from your dashboard and pay nothing. Each account gets one trial.",
  },
  {
    q: "What is the difference between monthly and yearly?",
    a: `Only the price. Monthly is ${usd(PLAN.monthly)} a month. Yearly is ${usd(PLAN.yearly)} charged once a year, which is two months free. Both include everything.`,
  },
  {
    q: "How many people can use it?",
    a: "Everyone in your organization, at no extra charge. You invite people by email. Admins can change aircraft, the airport, alerts and channels; members can see all of it and choose which alerts reach their own phone and email. Billing stays with the person who started the plan.",
  },
  {
    q: "I already have the Personal plan. What changes?",
    a: "Nothing you have to act on. Your subscription keeps its price, its 15 aircraft and its 100 texts a month, and you can now invite two more people. For more people or more texts, contact us and we will move you to the Organization plan.",
  },
  {
    q: "Are there other plans or paid add-ons?",
    a: "No. There is one plan and it includes every feature: up to 15 aircraft, every notification channel and Ground Station support. The only thing sold separately is receiver hardware, if you want your own Ground Station.",
  },
  {
    q: "Can I get FinalPing for free?",
    a: "Yes, with limits, by running a receiver that feeds adsb.lol, the open flight-data network FinalPing draws on. Set up a Ground Station on a Raspberry Pi with the one-command installer and it feeds adsb.lol by itself. While it has fed for at least 18 hours a day on 5 of the last 7 days, you get the feeder plan free, with no card needed: up to 5 aircraft, with alerts to Discord, email and Slack. Texts, the other channels and up to 15 aircraft need the paid plan. A new receiver gets the plan from its first report, and each receiver earns it for one account. If it stops feeding, the plan ends a few days later and your aircraft and settings are kept.",
  },
  {
    q: "Is there a limit on text message alerts?",
    a: "Yes, 500 text messages a month for the whole organization, because each one has a carrier cost. An alert texted to three people is three texts. Every other channel, including Discord, email, Slack, Microsoft Teams, Google Chat, Telegram and webhooks, has no monthly limit.",
  },
  {
    q: "What if I need more than 15 aircraft?",
    a: "Contact us with how many you have and the airport they fly from, and we will set you up.",
  },
  {
    q: `How does the ${PLAN.refundDays}-day refund work?`,
    a: `If you're not satisfied for any reason, contact us within ${PLAN.refundDays} days of your first payment and we'll refund it in full, no questions asked. Renewals aren't refundable, but you can cancel anytime and keep access until the end of the period you've paid for.`,
  },
  {
    q: "Do I need to install anything?",
    a: "No. FinalPing runs in your browser at finalpingapp.com/app. Sign in on any computer and your aircraft, airport and alerts are there.",
  },
  {
    q: "What happens when my subscription renews?",
    a: "It renews automatically each month or year depending on your billing period. You'll receive an email receipt from Stripe, and tracking continues uninterrupted.",
  },
  {
    q: "Can I cancel anytime?",
    a: "Yes. Cancel from your dashboard or by contacting support. You keep access until the end of the period you have paid for. After that, tracking and alerts stop, and your aircraft and settings are kept in case you come back.",
  },
];
