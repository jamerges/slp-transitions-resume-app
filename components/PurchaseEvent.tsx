"use client";
import { useEffect } from "react";
import { track } from "@/lib/analytics";
import type { receipt } from "@/lib/receipt";

export default function PurchaseEvent({ event }: { event: NonNullable<ReturnType<typeof receipt>> }) {
  useEffect(() => {
    const key = "slp:purchase:" + event.transaction_id;
    try { if (localStorage.getItem(key)) return; } catch { /* GA also deduplicates by transaction_id */ }
    if (track("purchase", event)) {
      try { localStorage.setItem(key, "1"); } catch { /* storage unavailable */ }
    }
  }, [event]);
  return null;
}
