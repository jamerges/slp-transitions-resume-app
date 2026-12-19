import { analytics } from "@/lib/launch-analytics";
import Stripe from "stripe";
import { storage } from "@/lib/jobs-store";
import { completionsBetween } from "@/lib/quiz-log";
import { sendLaunchComparison } from "@/lib/email";
import {
  comparison,
  START,
  END,
  DAY,
  KEY,
  type Order,
} from "@/lib/launch-comparison";

export const maxDuration = 180;

async function collect(req: Request) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !/^(sk|rk)_live_/.test(key))
    throw Error("Live Stripe unavailable");
  const stripe = new Stripe(key, { apiVersion: "2025-02-24.acacia" });
  const orders: Order[] = [];
  // Include sessions opened before the baseline that may have paid inside it.
  for await (const s of stripe.checkout.sessions.list({
    created: {
      gte: START - 2 * DAY,
      lt: Math.min(END, Math.floor(Date.now() / 1000)),
    },
    limit: 100,
    expand: ["data.payment_intent.latest_charge"],
  })) {
    if (
      !s.livemode ||
      s.mode !== "payment" ||
      s.currency !== "usd" ||
      !s.amount_total
    )
      continue;
    const product =
      s.metadata?.product ||
      (s.metadata?.stash_key && s.metadata?.job_title ? "suite" : "");
    if (
      product !== "suite" &&
      product !== "pivot_report" &&
      product !== "ground"
    )
      continue;
    const pi = s.payment_intent;
    const charge = pi && typeof pi !== "string" ? pi.latest_charge : null;
    const paid = s.payment_status === "paid";
    if (paid && (!charge || typeof charge === "string" || !charge.paid))
      throw Error("Payment detail unavailable");
    const sale = paid && charge && typeof charge !== "string" ? charge : null;
    orders.push({
      product,
      created: s.created,
      paidAt: sale?.created,
      cents: s.amount_total,
      refunded: sale?.amount_refunded ?? 0,
      email: (s.customer_details?.email || s.customer_email || "")
        .toLowerCase()
        .trim(),
    });
  }
  const quiz = await completionsBetween(START * 1000, END * 1000 - 1);
  const report = comparison(orders, quiz);
  const ga = await analytics(req);
  report.rows.push(...ga.rows);
  report.analyticsNotes = ga.notes;
  if (Date.now() / 1000 < END)
    console.log(
      "GA4 rehearsal",
      JSON.stringify(
        ga.rows
          .filter(([label]) => /Sessions|Preview|Lost/.test(label))
          .slice(0, 4),
      ),
    );
  return report;
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret)
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const now = Date.now() / 1000;
  // January 2 and 3 are scheduled. The year guard makes future annual triggers inert.
  if (now >= END + 2 * DAY) return Response.json({ expired: true });
  const db = storage();
  if (await db.get(KEY + ":sent")) return Response.json({ alreadySent: true });
  try {
    if (now < END) {
      const report = await collect(req);
      console.log(
        "Launch comparison rehearsal",
        report.rows.slice(0, 5).map(([metric, before]) => [metric, before]),
      );
      return Response.json({
        dryRun: true,
        baseline: report.rows.map(([label, value]) => [label, value]),
      });
    }
    let report = await db.get<ReturnType<typeof comparison>>(KEY);
    if (!report) {
      const fresh = await collect(req);
      await db.set(KEY, fresh, { nx: true, ex: 7 * DAY });
      report = await db.get<ReturnType<typeof comparison>>(KEY);
      if (!report) throw Error("Cannot persist comparison");
    }
    const id = await sendLaunchComparison(report, KEY);
    await db.set(KEY + ":sent", id, { ex: 7 * DAY });
    return Response.json({ accepted: true });
  } catch {
    console.error("Launch comparison failed");
    if (now >= END + DAY) {
      const id = await sendLaunchComparison(null, KEY);
      await db.set(KEY + ":sent", id, { ex: 7 * DAY });
      return Response.json({ failureNotice: true });
    }
    return Response.json({ error: "Report unavailable" }, { status: 503 });
  }
}
