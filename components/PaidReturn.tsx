import Stripe from "stripe";
import { receipt } from "@/lib/receipt";
import PurchaseEvent from "./PurchaseEvent";

// Stream independently of fulfillment, which can take minutes or need a retry.
export default async function PaidReturn({ id, product }: { id: string; product: string }) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !/^cs_live_[a-zA-Z0-9]+$/.test(id)) return null;
  try {
    const stripe = new Stripe(key, { apiVersion: "2025-02-24.acacia", timeout: 3500, maxNetworkRetries: 1 });
    const event = receipt(await stripe.checkout.sessions.retrieve(id), product);
    return event ? <PurchaseEvent event={event} /> : null;
  } catch {
    console.warn("Could not verify analytics receipt");
    return null;
  }
}
