import { NextResponse } from "next/server";
import { canSendQuizFollowup } from "@/lib/mailerlite";
import { SUPPORT_EMAIL } from "@/lib/contact";
import { PATHS } from "@/lib/quiz";
import { completionsBetween, isCustomer, isUnsubscribed, unsubUrl } from "@/lib/quiz-log";
import { claimOnce } from "@/lib/stash";
import { sendQuizFollowupDay2, sendQuizFollowupDay6, sendOpsAlert } from "@/lib/email";
import { runBuyerFollowups } from "@/lib/buyer-followups";

/**
 * Daily. Two personal follow-ups after a quiz result: day 2 (a posting exercise)
 * and day 6 (outreach or a question). Each sends at most
 * once per address per seven days via claimOnce, skips buyers and anyone who opted out, and
 * only considers completions we recorded ourselves. Gated on CRON_SECRET.
 */
export const runtime = "nodejs";
export const maxDuration = 180;

const DAY = 86_400_000;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = Date.now();
  // Keep only the most recent attempt. A new quiz resets the clock. The
  // checkout reminder gets priority over a general note on the same run.
  const buyers = await runBuyerFollowups().catch(() => ({ error: "Buyer follow-up failed" }));
  const sent = { day2: 0, day6: 0 };
  const skipped = { customer: 0, unsubscribed: 0, already: 0, unknownPath: 0, ineligible: 0 };
  let failures = 0;
  const recent = await completionsBetween(now - 7 * DAY, now);
  const latest = new Map(recent.map(c => [c.email, c]));
  for (const c of latest.values()) {
    const age = (now - c.ts) / DAY;
    const step = age >= 2 && age < 3 ? "day2" : age >= 6 && age < 7 ? "day6" : null;
    if (!step) continue;
    const top = PATHS[c.slug];
    if (!top?.slug) { skipped.unknownPath++; continue; }
    try {
      if (c.email === SUPPORT_EMAIL || await isUnsubscribed(c.email)) { skipped.unsubscribed++; continue; }
      if (await isCustomer(c.email)) { skipped.customer++; continue; }
      if (!(await canSendQuizFollowup(c.email))) { skipped.ineligible++; continue; }
      if (!(await claimOnce(`fu:${step}:${c.email}`))) { skipped.already++; continue; }
      if (!(await claimOnce(`quiz-contact:${c.email}`, 20 * 3600))) { skipped.already++; continue; }
      const send = step === "day2" ? sendQuizFollowupDay2 : sendQuizFollowupDay6;
      await send({ to: c.email, name: c.name, top, unsubUrl: unsubUrl(c.email), stage: c.stage });
      sent[step]++;
    } catch {
      // Keep the claim on ambiguous delivery errors to avoid duplicate messages.
      failures++;
    }
  }
  if (recent.length || failures) {
    await sendOpsAlert({
      subject: `Quiz follow-ups sent: ${sent.day2} day-2, ${sent.day6} day-6, ${failures} errors`,
      lines: [`Completions in seven days: ${recent.length}`, `Skipped: ${JSON.stringify(skipped)}`],
    }).catch(() => {});
  }
  return NextResponse.json({ sent, skipped, failures, buyers });
}
