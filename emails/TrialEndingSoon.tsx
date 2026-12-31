import { Text, Hr } from "@react-email/components";
import * as React from "react";
import { EmailLayout, styles } from "./layout";

export function TrialEndingSoon({
  trialEndFormatted = "",
  price = "",
}: {
  trialEndFormatted?: string;
  price?: string;
}) {
  return (
    <EmailLayout preview={`Your FinalPing trial ends on ${trialEndFormatted}. Your plan then continues.`}>

      <Text style={styles.h1}>Your trial ends soon</Text>
      <Text style={styles.p}>
        Your free trial ends on <strong style={{ color: "#fafafa" }}>{trialEndFormatted}</strong>.
        Your plan then continues by itself, so tracking and alerts keep running.
      </Text>

      <div style={styles.card}>
        <span style={styles.label}>What happens next</span>
        <Text style={{ fontSize: 13, color: "#a1a1aa", margin: "0 0 6px" }}>
          Your card is charged on {trialEndFormatted}{price ? `, then ${price}` : ""}.
        </Text>
        <Text style={{ fontSize: 13, color: "#a1a1aa", margin: 0 }}>
          If you don&apos;t want to continue, cancel before that date and you pay nothing.
        </Text>
      </div>

      <a href="https://finalpingapp.com/dashboard?tab=billing" style={{ ...styles.btn, display: "inline-block" }}>
        Manage Subscription →
      </a>

      <Hr style={styles.divider} />
      <Text style={styles.muted}>
        Want to cancel before your trial ends? Visit your{" "}
        <a href="https://finalpingapp.com/dashboard?tab=billing" style={{ color: "#71717a" }}>billing settings</a>.
      </Text>

    </EmailLayout>
  );
}

export default TrialEndingSoon;
