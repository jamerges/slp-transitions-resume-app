import { NextResponse } from "next/server";
import { PATHS, STAGES, type StageKey } from "@/lib/quiz";
import { sanitizeQuizSnapshot } from "@/lib/report-quiz";
import { sendQuizResultEmail } from "@/lib/email";
import { upsertSubscriber, QUIZ_PATH_GROUPS } from "@/lib/mailerlite";
import { recordQuizCompletion } from "@/lib/quiz-log";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    const { email, name, topSlug, runnerUpSlug, stage: rawStage, answers: rawAnswers } = (await req.json()) as {
      email?: string;
      name?: string;
      topSlug?: string;
      runnerUpSlug?: string;
      stage?: string | null;
      answers?: Record<string, number[]>;
    };
    const stage: StageKey | null = rawStage && rawStage in STAGES ? (rawStage as StageKey) : null;
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Please enter a valid email." }, { status: 400 });
    }
    const top = topSlug ? PATHS[topSlug] : undefined;
    if (!top) return NextResponse.json({ error: "Missing result" }, { status: 400 });
    const runnerUp = runnerUpSlug ? PATHS[runnerUpSlug] : null;

    // Subscribe first — the list is the point. Never let an email failure block it.
    // Two groups: the master quiz group and the one for this specific path, so a
    // sequence can target "everyone whose quiz said informatics" directly.
    await upsertSubscriber({
      email,
      name,
      groups: [process.env.MAILERLITE_GROUP_ID || "", QUIZ_PATH_GROUPS[top.roleOption] || ""],
      // quiz_slug is the link-safe twin of quiz_result, so an email can link to /quiz?path={$quiz_slug}.
      fields: { quiz_result: top.label, quiz_slug: top.slug, ...(stage ? { stage } : {}) },
    });

    // Our own timestamp for the follow-up cron. Never blocks the result.
    const answers = sanitizeQuizSnapshot({ a: rawAnswers, top: top.slug })?.a;
    await recordQuizCompletion(email, top.slug, name, stage, answers, runnerUp?.slug).catch((e) =>
      console.error("[/api/quiz-result] completion log failed", e)
    );

    let emailed = false;
    try {
      await sendQuizResultEmail({ to: email, name, top, runnerUp, stage });
      emailed = true;
    } catch (e) {
      console.error("[/api/quiz-result] email failed", e);
    }

    // Always release the result — a delivery hiccup shouldn't hold it hostage.
    return NextResponse.json({ ok: true, emailed });
  } catch (err: any) {
    console.error("[/api/quiz-result]", err);
    return NextResponse.json({ ok: true, emailed: false });
  }
}
