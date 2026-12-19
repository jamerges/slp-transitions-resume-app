import { createHash } from "node:crypto";
import type Stripe from "stripe";

type Session = Pick<Stripe.Checkout.Session, "id" | "payment_status" | "livemode" | "currency" | "amount_total" | "metadata" | "created">;

// Only the initial checkout return should count, never old emailed access links.
// Keep Stripe access keys and customer fields off the analytics payload.
export function receipt(s: Session, expected: string) {
  const product = s.metadata?.product || (s.metadata?.stash_key ? "career_pivot_suite" : "");
  if (!s.livemode || s.payment_status !== "paid" || s.currency !== "usd" ||
      !s.amount_total || s.amount_total < 0 || product !== expected ||
      Date.now()/1000 - s.created > 48 * 3600) return null;
  const name = product === "pivot_report" ? "Pivot Report" :
    product === "ground" ? "Getting Started for SLPs" : "Career Pivot Suite";
  const value = s.amount_total / 100;
  return {
    transaction_id: createHash("sha256").update(s.id).digest("hex").slice(0, 32),
    currency: "USD", value,
    items: [{ item_id: product, item_name: name, price: value, quantity: 1 }],
  };
}
