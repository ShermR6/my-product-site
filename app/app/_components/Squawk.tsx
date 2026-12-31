import { TriangleAlert } from "lucide-react";
import { emergencyText } from "../_lib/format";
import type { LiveAircraft } from "../_lib/types";

/** "Squawking 7700: general emergency", only while the aircraft does. */
export default function Squawk({ a, tail }: { a: LiveAircraft | null | undefined; tail?: boolean }) {
  const text = emergencyText(a);
  if (!a || !text) return null;
  return (
    <div className="fa-banner warn" role="status" style={{ margin: "12px 0", padding: "9px 12px", gap: 9, fontWeight: 600 }}>
      <TriangleAlert size={16} style={{ flex: "none" }} aria-hidden="true" />
      <span style={{ minWidth: 0 }}>{tail ? `${a.tail_number}: ${text[0].toLowerCase()}${text.slice(1)}` : text}</span>
    </div>
  );
}
