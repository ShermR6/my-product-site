import { Text, Hr } from "@react-email/components";
import * as React from "react";
import { EmailLayout, styles } from "./layout";

// Sent when someone cancels and the plan still has time left on it.
// SubscriptionCancelled follows on the day it actually ends.
export function CancellationScheduled({
  endsFormatted = "",
  isTrial = false,
}: {
  endsFormatted?: string;
  isTrial?: boolean;
}) {
  return (
    <EmailLayout preview={`Your FinalPing plan is cancelled and runs until ${endsFormatted}.`}>

      <Text style={styles.h1}>Your plan is cancelled</Text>
      <Text style={styles.p}>
        You won&apos;t be charged again. {isTrial ? "Your trial keeps" : "What you have paid for keeps"} running until{" "}
        <strong style={{ color: "#fafafa" }}>{endsFormatted}</strong>. After that, tracking and alerts stop.
        Your aircraft and settings are kept in case you come back.
      </Text>

      <Text style={{ ...styles.p, marginTop: -8 }}>
        Changed your mind? You can keep the plan any time before that date from your billing page.
      </Text>

      <a href="https://finalpingapp.com/dashboard?tab=billing" style={{ ...styles.btn, display: "inline-block" }}>
        Open billing
      </a>

      <Hr style={styles.divider} />
      <Text style={styles.muted}>
        Didn&apos;t cancel this, or want to tell us why? Write to us at{" "}
        <a href="https://finalpingapp.com/contact" style={{ color: "#71717a" }}>finalpingapp.com/contact</a>.
      </Text>

    </EmailLayout>
  );
}

export default CancellationScheduled;
