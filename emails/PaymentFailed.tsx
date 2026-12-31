import { Text, Hr } from "@react-email/components";
import * as React from "react";
import { EmailLayout, styles } from "./layout";

export function PaymentFailed({
  tierLabel = "Organization",
  attemptCount = 1,
  stopsFormatted,
  stopped = false,
}: {
  tierLabel?: string;
  attemptCount?: number;
  /** The day alerts pause if nothing is paid by then. */
  stopsFormatted?: string;
  /** That day has passed. */
  stopped?: boolean;
}) {
  return (
    <EmailLayout preview={`Action required: your FinalPing payment failed.`}>

      <Text style={styles.h1}>Payment failed ⚠️</Text>
      <Text style={styles.p}>
        We weren&apos;t able to charge your card for your{" "}
        <strong style={{ color: "#fafafa" }}>{tierLabel}</strong> subscription
        {attemptCount > 1 ? ` (attempt ${attemptCount})` : ""}.
        {stopped
          ? "Tracking and alerts are paused until a payment goes through."
          : `Tracking and alerts keep running${stopsFormatted ? ` until ${stopsFormatted}` : ""}. Please update your card before then.`}
      </Text>

      <div style={{ ...styles.card, borderColor: "rgba(239,68,68,0.3)", background: "rgba(239,68,68,0.05)" }}>
        <span style={{ ...styles.label, color: "#f87171" }}>What happens next</span>
        <Text style={{ fontSize: 13, color: "#d1d5db", lineHeight: 1.7, margin: "8px 0 0" }}>
          We try the card again over the next several days. As soon as a payment goes through, everything runs as before.
          If none does, the subscription ends. Your aircraft and settings are kept either way.
        </Text>
      </div>

      <a href="https://finalpingapp.com/dashboard?tab=billing" style={{ ...styles.btn, display: "inline-block", background: "#ef4444" }}>
        Update Payment Method →
      </a>

      <Hr style={styles.divider} />
      <Text style={styles.muted}>
        Questions? Reply to this email or visit{" "}
        <a href="https://finalpingapp.com/contact" style={{ color: "#71717a" }}>finalpingapp.com/contact</a>.
      </Text>

    </EmailLayout>
  );
}

export default PaymentFailed;
