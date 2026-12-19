import { examples, reportLinkFor } from "./quiz-followup";
import { Resend } from "resend";
import { priceOf, wasNote } from "./pricing";
import { PATHS, STAGES, pathImage, type StageKey } from "@/lib/quiz";
import { STAGE_MAP, offerForStage, mapUrl } from "@/lib/stage-map";
import { SUPPORT_EMAIL } from "./contact";

let resend: Resend | null = null;
function getResend(): Resend {
  if (!resend) {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error("RESEND_API_KEY is not set");
    resend = new Resend(key);
  }
  return resend;
}

// Override with RESEND_FROM once a sending domain is verified in Resend.
// For pre-verification testing you can set it to "SLP Transitions <onboarding@resend.dev>"
// (Resend's sandbox sender — only delivers to the Resend account owner's email).
const FROM_ADDRESS =
  process.env.RESEND_FROM || "SLP Transitions <results@slptransitions.com>";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://app.slptransitions.com";

interface FullResultsEmailInput {
  to: string;
  jobTitle: string;
  results: any;
  sessionId?: string;
}

/** One line in every results email: there's no account, the link keeps working, the email is the copy. */
function keepLine(link?: string): string {
  const page = link ? `<a href="${link}" style="color:#004820;">Your results page</a>` : "Your results page";
  return `<p style="font-size:13px;color:#555B52;line-height:1.6;margin:0 0 22px;">No login needed. ${page} stays open for a year, and this email is your copy to keep. Lost the link? <a href="${APP_URL}/results/find" style="color:#004820;">Get it sent again</a>.</p>`;
}

function esc(s: unknown): string {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function nl2br(s: unknown): string {
  return esc(s).replace(/\n/g, "<br/>");
}

function renderResultsHTML(jobTitle: string, r: any, sessionId?: string): string {
  const bullets = (r.translatedBullets || [])
    .map(
      (b: any) => `
        <tr>
          <td style="padding:8px 12px;background:#F9FAFB;border-left:3px solid #E5E7EB;font-size:13px;color:#6B7280;width:50%;vertical-align:top;">${esc(b.original)}</td>
          <td style="padding:8px 12px;background:#E5E7D9;border-left:3px solid #004820;font-size:13px;color:#1B1B1E;width:50%;vertical-align:top;font-weight:500;">${esc(b.translated)}</td>
        </tr>`
    )
    .join("");

  const skills = r.skillsSection
    ? Object.entries(r.skillsSection)
        .map(
          ([cat, s]: any) =>
            `<div style="margin-bottom:10px;"><div style="font-size:13px;font-weight:600;color:#004820;margin-bottom:4px;">${esc(cat)}</div><div style="font-size:13px;color:#1B1B1E;">${(s as string[]).map(esc).join(" · ")}</div></div>`
        )
        .join("")
    : "";

  const gaps = (r.gapAnalysis || [])
    .map(
      (g: any) => `
      <div style="padding:12px 14px;background:#FEF3C7;border-radius:8px;margin-bottom:10px;">
        <div style="font-size:14px;font-weight:600;margin-bottom:6px;">${esc(g.gap)}</div>
        ${(g.actionSteps || []).map((s: string) => `<div style="font-size:13px;color:#6B7280;padding-left:12px;">→ ${esc(s)}</div>`).join("")}
        ${g.timeframe ? `<div style="font-size:12px;color:#6B7280;margin-top:6px;">⏱ ${esc(g.timeframe)}</div>` : ""}
      </div>`
    )
    .join("");

  const artifacts = (r.proofArtifacts || [])
    .map(
      (a: any) => `
      <div style="padding:12px 14px;background:#E5E7D9;border-radius:8px;margin-bottom:10px;">
        <div style="font-size:14px;font-weight:600;margin-bottom:4px;">${esc(a.artifact)}</div>
        <div style="font-size:13px;color:#6B7280;line-height:1.6;">${esc(a.why)}</div>
        <div style="font-size:12px;color:#6B7280;margin-top:6px;">${a.timeEstimate ? `⏱ ${esc(a.timeEstimate)}` : ""}${a.timeEstimate && a.cost ? " &nbsp;·&nbsp; " : ""}${a.cost ? `💰 ${esc(a.cost)}` : ""}</div>
      </div>`
    )
    .join("");

  const knockouts = (r.knockoutAnswers || [])
    .map(
      (k: any) => `
      <div style="margin-bottom:12px;">
        <div style="font-size:14px;font-weight:600;margin-bottom:4px;">&ldquo;${esc(k.question)}&rdquo;</div>
        <div style="font-size:13px;color:#1B1B1E;padding:10px 14px;background:#F0F9FF;border-left:3px solid #0369A1;border-radius:6px;line-height:1.6;">${esc(k.strategy)}</div>
      </div>`
    )
    .join("");

  const roadmap = (r.ninetyDayPlan || [])
    .map(
      (p: any) => `
      <div style="margin-bottom:14px;">
        <div style="font-size:12px;font-weight:700;color:#004820;letter-spacing:0.04em;text-transform:uppercase;">${esc(p.phase)}</div>
        <div style="font-size:14px;font-weight:600;margin:2px 0 4px;">${esc(p.focus)}</div>
        ${(p.actions || []).map((a: string) => `<div style="font-size:13px;color:#6B7280;padding:2px 0 2px 14px;line-height:1.6;">→ ${esc(a)}</div>`).join("")}
      </div>`
    )
    .join("");

  const interviews = (r.talkingPoints || [])
    .map(
      (t: any) => `
      <div style="margin-bottom:14px;">
        <div style="font-size:14px;font-weight:600;margin-bottom:6px;">Q: ${esc(t.question)}</div>
        <div style="font-size:13px;color:#1B1B1E;padding:10px 14px;background:#E5E7D9;border-left:3px solid #004820;border-radius:6px;">${esc(t.bridgeStatement)}</div>
      </div>`
    )
    .join("");

  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#FAFAF9;font-family:-apple-system,'DM Sans',sans-serif;color:#1B1B1E;">
<div style="max-width:680px;margin:0 auto;padding:32px 20px;">

  <div style="text-align:center;margin-bottom:28px;">
    <div style="font-size:20px;font-weight:700;color:#004820;font-family:Georgia,serif;">SLP Transitions</div>
    <div style="font-size:13px;color:#6B7280;">Career Pivot Suite</div>
  </div>

  <h1 style="font-family:Georgia,serif;font-size:26px;font-weight:700;margin:0 0 8px;">Your Complete Translation: ${esc(jobTitle)}</h1>
  <p style="font-size:14px;color:#6B7280;margin:0 0 12px;">Everything below is yours to copy into your resume, cover letter, and LinkedIn.</p>
  ${keepLine(sessionId ? `${APP_URL}/success?session_id=${encodeURIComponent(sessionId)}` : undefined)}

  ${
    r.elevatorPitch
      ? `<div style="background:#E5E7D9;border:1px solid #DCE1D2;border-radius:12px;padding:20px;margin-bottom:16px;">
          <div style="font-size:11px;font-weight:600;color:#004820;letter-spacing:0.04em;margin-bottom:6px;">YOUR 30-SECOND PITCH</div>
          <div style="font-size:15px;line-height:1.7;">${esc(r.elevatorPitch)}</div>
        </div>`
      : ""
  }

  ${
    r.linkedinHeadline
      ? `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:16px;">
          <div style="font-size:11px;font-weight:600;color:#004820;letter-spacing:0.04em;margin-bottom:4px;">LINKEDIN HEADLINE</div>
          <div style="font-size:15px;font-weight:500;">${esc(r.linkedinHeadline)}</div>
          ${
            r.linkedinAbout
              ? `<div style="border-top:1px solid #E5E7EB;margin-top:12px;padding-top:12px;">
                  <div style="font-size:11px;font-weight:600;color:#004820;letter-spacing:0.04em;margin-bottom:6px;">LINKEDIN ABOUT SECTION</div>
                  <div style="font-size:14px;line-height:1.7;">${nl2br(r.linkedinAbout)}</div>
                </div>`
              : ""
          }
        </div>`
      : ""
  }

  ${
    r.professionalSummary
      ? `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:16px;">
          <h2 style="font-size:16px;margin:0 0 10px;">Professional summary</h2>
          <div style="font-size:14px;line-height:1.7;padding:12px 16px;background:#E5E7D9;border-left:3px solid #004820;border-radius:6px;">${esc(r.professionalSummary)}</div>
        </div>`
      : ""
  }

  ${
    bullets
      ? `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:16px;">
          <h2 style="font-size:16px;margin:0 0 6px;">Your experience, rewritten</h2>
          <p style="font-size:12px;color:#6B7280;margin:0 0 12px;">Original (left) → Rewritten for hiring managers (right)</p>
          <table cellpadding="0" cellspacing="6" style="width:100%;border-collapse:separate;">${bullets}</table>
        </div>`
      : ""
  }

  ${
    skills
      ? `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:16px;">
          <h2 style="font-size:16px;margin:0 0 6px;">Skills to paste into your résumé</h2><p style="font-size:12px;color:#6B7280;margin:0 0 12px;">Use this exact wording in your resume's Skills section. Screening software and recruiters match on these terms.</p>
          ${skills}
        </div>`
      : ""
  }

  ${
    r.coverLetter
      ? `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:16px;">
          <h2 style="font-size:16px;margin:0 0 12px;">Your cover letter</h2>
          <div style="font-size:14px;line-height:1.75;padding:16px 20px;background:#FEFEFE;border:1px solid #E5E7EB;border-radius:8px;">${nl2br(r.coverLetter)}</div>
        </div>`
      : ""
  }

  ${
    gaps
      ? `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:16px;">
          <h2 style="font-size:16px;margin:0 0 6px;">What the job wants that you don't show yet</h2>
          <p style="font-size:12px;color:#6B7280;margin:0 0 12px;">Honest assessment + action plan.</p>
          ${gaps}
        </div>`
      : ""
  }

  ${
    artifacts
      ? `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:16px;">
          <h2 style="font-size:16px;margin:0 0 6px;">One thing to build that proves you can do it</h2>
          <p style="font-size:12px;color:#6B7280;margin:0 0 12px;">Career changers get hired on what they can show. Each item below is something to build.</p>
          ${artifacts}
        </div>`
      : ""
  }

  ${
    interviews
      ? `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:16px;">
          <h2 style="font-size:16px;margin:0 0 12px;">Answering &ldquo;why are you leaving clinical work?&rdquo;</h2>
          ${interviews}
        </div>`
      : ""
  }

  ${
    knockouts
      ? `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:16px;">
          <h2 style="font-size:16px;margin:0 0 6px;">Answers for the application questions</h2>
          <p style="font-size:12px;color:#6B7280;margin:0 0 12px;">The form questions that silently filter career changers out, and how to answer them.</p>
          ${knockouts}
        </div>`
      : ""
  }

  ${
    roadmap
      ? `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:16px;">
          <h2 style="font-size:16px;margin:0 0 6px;">Your 90-day plan</h2>
          <p style="font-size:12px;color:#6B7280;margin:0 0 12px;">Real transitions take months. This is the sequence.</p>
          ${roadmap}
        </div>`
      : ""
  }

  <div style="text-align:center;padding:24px;background:#E5E7D9;border-radius:12px;margin-top:24px;">
    <div style="font-size:15px;font-weight:600;margin-bottom:8px;">Translating for another role?</div>
    <a href="${APP_URL}" style="display:inline-block;padding:12px 28px;background:#004820;color:#fff;text-decoration:none;border-radius:8px;font-size:15px;font-weight:600;">Open SLP Transitions →</a>
  </div>

  <p style="font-size:11px;color:#6B7280;text-align:center;margin-top:32px;">
    SLP Transitions • Your degree isn't a prison. Your skills can translate outside of clinical work.
  </p>
</div>
</body></html>`;
}

export interface QuizResultEmailInput {
  to: string;
  name?: string;
  top: { label: string; slug?: string; roleOption?: string; icon?: string; range: string; timeline: string; why: string; entryDoor: string; firstMove: string; caveat: string };
  runnerUp?: { label: string; range: string; timeline: string } | null;
  stage?: StageKey | null;
}
/** The HTML only, so the email can be previewed in dev without sending. */
export function renderQuizResultEmail(input: QuizResultEmailInput): string {
  const { name, top, runnerUp, stage } = input;
  const hi = name ? `Hi ${esc(name.split(" ")[0])},` : "Hi,";
  const opener = stage ? STAGES[stage].opener : "";
  const offer = offerForStage(stage);
  const suiteLink = `${APP_URL}/?from=quiz${top.roleOption ? `&path=${encodeURIComponent(top.roleOption)}` : ""}`;
  const reportLink = `${APP_URL}/quiz?path=${encodeURIComponent(top.slug || "")}`;
  const sheet = mapUrl(stage, top.slug || "", APP_URL);
  const btn = (href: string, text: string) => `<a href="${href}" style="display:inline-block;padding:13px 30px;background:#004820;color:#fff;text-decoration:none;border-radius:8px;font-size:15px;font-weight:600;">${text}</a>`;
  const map = stage ? (() => {
    const m = STAGE_MAP[stage];
    const href = stage === "action" ? suiteLink : m.move.href;
    return `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin:20px 0 14px;">
    <div style="font-size:11px;font-weight:600;color:#004820;letter-spacing:0.05em;">YOUR MAP &middot; STAGE ${m.n} OF 5 &middot; ${esc(m.name.toUpperCase())}</div>
    <div style="font-size:14px;line-height:1.7;color:#6B7280;margin-top:6px;">${esc(m.here)}</div>
    <div style="font-size:14px;line-height:1.65;background:#E5E7D9;border-left:3px solid #004820;border-radius:6px;padding:10px 14px;margin-top:12px;"><b>The one move: ${esc(m.move.label)}.</b> ${esc(m.move.detail)}${href && m.move.cta ? ` <a href="${href}" style="color:#004820;font-weight:600;">${esc(m.move.cta)} &rarr;</a>` : ""}</div>
    <div style="font-size:13px;line-height:1.6;color:#6B7280;margin-top:10px;"><b style="color:#1B1B1E;">Next, when you're there: ${esc(m.next.name)}.</b> ${esc(m.next.line)}</div>
    <div style="text-align:center;margin-top:14px;"><a href="${sheet}" style="display:inline-block;padding:10px 20px;border:1.5px solid #004820;color:#004820;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">Print or save your map &rarr;</a></div>
  </div>`;
  })() : "";
  // Stages 1 to 3 get no pitch: a checkout button under a stage-2 reader's
  // result is the point at which she stops reading. Stage 5 skips the report.
  const groundLink = `${APP_URL}/course/ground?stage=${stage || ""}&path=${encodeURIComponent(top.slug || "")}`;
  const cta = offer === "map"
    ? `<div style="padding:22px;background:#E5E7D9;border:1px solid #DCE1D2;border-radius:12px;margin-top:20px;">
    <div style="font-size:17px;font-weight:700;margin-bottom:8px;">Start with the free twenty minutes</div>
    <div style="font-size:14px;line-height:1.7;color:#1B1B1E;margin-bottom:14px;">Your result is a direction. Before you pick one, get three things in writing: the number your next job has to clear, a date to aim at, and whether the problem is this workplace, the fit, or a bad season. Four short lessons, free, no r\u00e9sum\u00e9 needed.</div>
    <div style="text-align:center;">${btn(`${APP_URL}/course/start/0.1`, "Start free &rarr;")}</div>
    <div style="font-size:13px;line-height:1.7;color:#6B7280;margin-top:14px;">When you want to keep going, the <a href="${groundLink}" style="color:#004820;">Getting Started for SLPs kit</a> is $${priceOf("ground")} once${wasNote("ground")}. The <a href="${reportLink}" style="color:#004820;">$${priceOf("report")} Pivot Report</a> turns your quiz answers into three paths and a 30-day plan, with no r\u00e9sum\u00e9 needed. The <a href="${suiteLink}" style="color:#004820;">$${priceOf("suite")} Career Pivot Suite</a> rewrites a whole application against one posting.</div>
  </div>`
    : offer === "suite"
    ? `<div style="padding:22px;background:#E5E7D9;border:1px solid #DCE1D2;border-radius:12px;margin-top:20px;">
    <div style="font-size:17px;font-weight:700;margin-bottom:8px;">Your résumé is the bottleneck.</div>
    <div style="font-size:14px;line-height:1.7;color:#1B1B1E;margin-bottom:14px;">You said you're applying and not getting traction. Nine times out of ten the résumé still reads clinical, so a recruiter files it in the wrong pile in about seven seconds. The <b>Career Pivot Suite</b> rewrites every bullet against a real posting, plus the cover letter, your LinkedIn and the interview answers. $${priceOf("suite")}${wasNote("suite")} once, free preview first, and it includes the $9 Pivot Report.</div>
    <div style="text-align:center;">${btn(suiteLink, "Translate my résumé &rarr;")}</div>
  </div>`
    : `<div style="padding:22px;background:#E5E7D9;border:1px solid #DCE1D2;border-radius:12px;margin-top:20px;">
    <div style="font-size:17px;font-weight:700;margin-bottom:8px;">Which of the twenty is actually open to you?</div>
    <div style="font-size:14px;line-height:1.7;color:#1B1B1E;margin-bottom:14px;">
      Your result names one path. The <b>Pivot Report</b> is written from the nine answers you gave: the stage you're actually in, your top three paths with the first job title to apply for in each, and a week-by-week 30-day plan. No résumé needed, and it opens the moment you pay. $${priceOf("report")}, once.
    </div>
    <div style="text-align:center;">${btn(reportLink, "Get my Pivot Report &rarr;")}</div>
  </div>`;
  const card = top.slug ? `<img src="${APP_URL}${pathImage(top.slug)}" alt="${esc(top.label)}" width="600" style="width:100%;max-width:600px;height:auto;display:block;border-radius:12px;border:1px solid #DCE1D2;margin:0 auto 16px;" />` : "";
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#FAFAF9;font-family:-apple-system,'DM Sans',sans-serif;color:#1B1B1E;">
<div style="max-width:640px;margin:0 auto;padding:32px 20px;">
  <div style="text-align:center;margin-bottom:24px;">
    <div style="font-size:20px;font-weight:700;color:#004820;font-family:Georgia,serif;">SLP Transitions</div>
  </div>
  <p style="font-size:15px;line-height:1.7;">${hi}</p>
  <p style="font-size:15px;line-height:1.7;">Here's your quiz result, saved so you don't lose it.</p>
  ${opener ? `<p style="font-size:16px;line-height:1.7;color:#004820;">${esc(opener)}</p>` : ""}
  ${card}

  <div style="background:#E5E7D9;border:1px solid #DCE1D2;border-radius:12px;padding:22px;margin:20px 0;">
    <div style="font-size:11px;font-weight:600;color:#004820;letter-spacing:0.05em;">YOUR DIRECTION</div>
    <div style="font-size:24px;font-weight:700;font-family:Georgia,serif;margin:6px 0 4px;">${esc(top.label)}</div>
    <div style="font-size:14px;color:#004820;font-weight:600;margin-bottom:12px;">${esc(top.range)} · typically ${esc(top.timeline)}</div>
    <div style="font-size:14px;line-height:1.75;">${esc(top.why)}</div>
  </div>
  ${map}
  <div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:14px;">
    <h2 style="font-size:15px;margin:0 0 8px;">How people actually get in</h2>
    <div style="font-size:14px;color:#6B7280;line-height:1.7;">${esc(top.entryDoor)}</div>
    <div style="font-size:14px;line-height:1.65;background:#E5E7D9;border-left:3px solid #004820;border-radius:6px;padding:10px 14px;margin-top:12px;"><b>Your first move this week:</b> ${esc(top.firstMove)}</div>
    <div style="font-size:14px;line-height:1.65;background:#FEF3C7;border-radius:6px;padding:10px 14px;margin-top:8px;"><b>The caveat:</b> ${esc(top.caveat)}</div>
  </div>

  ${
    runnerUp
      ? `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:16px 20px;margin-bottom:14px;">
          <div style="font-size:11px;font-weight:600;color:#004820;letter-spacing:0.05em;">ALSO WORTH A LOOK</div>
          <div style="font-size:16px;font-weight:600;margin-top:4px;">${esc(runnerUp.label)}</div>
          <div style="font-size:13px;color:#6B7280;">${esc(runnerUp.range)} · ${esc(runnerUp.timeline)}</div>
        </div>`
      : ""
  }

  ${cta}

  <p style="font-size:14px;line-height:1.7;margin-top:22px;">
    I'll also send you the occasional note with real SLP transition stories and what actually worked. If that's not useful, unsubscribe any time. No hard feelings.
  </p>
  <p style="font-size:14px;line-height:1.7;">James</p>
  <p style="font-size:11px;color:#6B7280;text-align:center;margin-top:28px;">
    SLP Transitions • Your degree isn't a prison. Your skills can translate outside of clinical work.
  </p>
</div>
</body></html>`;

  return html;
}

export async function sendQuizResultEmail(input: QuizResultEmailInput): Promise<void> {
  const html = renderQuizResultEmail(input);
  const { to, top } = input;
  await getResend().emails.send({
    from: FROM_ADDRESS,
    to,
    subject: `Your result: ${top.label}`,
    html,
  });
}

/**
 * Quiz buyers pay before uploading a resume — usually on a phone, nowhere near
 * the file. This is their way back: without it, "come back from your computer"
 * is a promise with no link attached.
 */
export async function sendResumeLinkEmail(input: {
  to: string;
  sessionId: string;
}): Promise<void> {
  const { to, sessionId } = input;
  const link = `${APP_URL}/report?session_id=${encodeURIComponent(sessionId)}`;
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#F7F7F5;">
<div style="max-width:600px;margin:0 auto;padding:32px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1F2937;background:#fff;">
  <p style="font-size:13px;color:#004820;font-weight:600;letter-spacing:0.04em;margin:0 0 6px;">✓ PAYMENT CONFIRMED</p>
  <h1 style="font-size:24px;line-height:1.3;margin:0 0 14px;">Your Pivot Report is ready to build</h1>
  <p style="font-size:15px;line-height:1.7;">
    Thanks for picking this up. One thing left: add your résumé, and we'll build the report around your actual experience.
  </p>
  <p style="font-size:15px;line-height:1.7;">
    It takes about a minute. No résumé file on your phone? Copy the Experience section of your LinkedIn profile and paste that in. It's enough to build from, so you can do it right now.
  </p>
  <p style="text-align:center;margin:26px 0;">
    <a href="${link}" style="display:inline-block;padding:14px 32px;background:#004820;color:#fff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">Add my résumé →</a>
  </p>
  <p style="font-size:13px;line-height:1.7;color:#6B7280;">
    This link is good for 7 days. If it expires or anything goes sideways, reply to this email with your receipt and I'll build it for you by hand.
  </p>
  <p style="font-size:14px;line-height:1.7;">James</p>
  <p style="font-size:11px;color:#6B7280;text-align:center;margin-top:28px;">
    SLP Transitions • Your degree isn't a prison. Your skills can translate outside of clinical work.
  </p>
</div>
</body></html>`;

  await getResend().emails.send({
    from: FROM_ADDRESS,
    to,
    subject: "Your Pivot Report: one step left",
    html,
  });
}

/**
 * Second nudge for a $9 buyer who paid but never uploaded a resume. Four of
 * the first six buyers stalled exactly here (2026-09-03 replay), and a single
 * link on purchase day was all they ever got. Sent once, 48h+ after payment,
 * by the stalled-reports cron.
 */
/** The Ground access link. The link is the login: it sets access in whichever
 *  browser opens it, so the email is the thing to keep. */
export async function sendGroundAccessEmail(input: { to: string; unlockUrl: string }): Promise<void> {
  const { to, unlockUrl } = input;
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#FAFAF9;font-family:-apple-system,'DM Sans',sans-serif;color:#1B1B1E;">
<div style="max-width:560px;margin:0 auto;padding:32px 20px;">
  <div style="text-align:center;margin-bottom:22px;"><div style="font-size:20px;font-weight:700;color:#004820;font-family:Georgia,serif;">SLP Transitions</div></div>
  <p style="font-size:16px;line-height:1.7;">Thanks. Here's your way into Getting Started for SLPs.</p>
  <div style="text-align:center;margin:22px 0;"><a href="${unlockUrl}" style="display:inline-block;padding:14px 30px;background:#004820;color:#fff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">Open my lessons &rarr;</a></div>
  <p style="font-size:15px;line-height:1.7;">That link is your login. It works in any browser, on any device, as many times as you like, so keep this email. Your progress is saved to your purchase, so it is there on any device you open this link on. If you haven't done the free fifteen-minute setup yet, it comes first.</p>
  <p style="font-size:15px;line-height:1.7;">Twelve lessons across the first month, and every one ends with something to actually do. Your <a href="${APP_URL}/course/workbook" style="color:#004820;">workbook</a> fills in as you go and prints to PDF whenever you want it on paper.</p>
  <p style="font-size:15px;line-height:1.7;">What you paid today is credited toward the full program when it launches, so you won't pay for it twice.</p>
  <p style="font-size:15px;line-height:1.7;">If it doesn't help, reply within 30 days and I'll refund it. No form.</p>
  <p style="font-size:15px;line-height:1.7;">James</p>
  <p style="font-size:12px;color:#6B7280;margin-top:26px;">If the button doesn't work, paste this into your browser:<br/><span style="word-break:break-all;">${unlockUrl}</span></p>
</div></body></html>`;
  await getResend().emails.send({ from: FROM_ADDRESS, to, replyTo: REPLY_TO, subject: "Your Transition OS login link", html });
}

export type ResultLink = { label: string; url: string };

/** Results links again, for a Suite or report buyer who lost the email. Sent from /api/results/find-link. */
export async function sendResultsLinkEmail(input: { to: string; links: ResultLink[] }): Promise<void> {
  const { to, links } = input;
  const rows = links
    .map((l) => `<div style="margin:0 0 12px;"><a href="${l.url}" style="display:inline-block;padding:12px 22px;background:#004820;color:#fff;text-decoration:none;border-radius:8px;font-size:15px;font-weight:600;">${esc(l.label)} &rarr;</a></div>`)
    .join("");
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#FAFAF9;font-family:-apple-system,'DM Sans',sans-serif;color:#1B1B1E;">
<div style="max-width:560px;margin:0 auto;padding:32px 20px;">
  <div style="text-align:center;margin-bottom:22px;"><div style="font-size:20px;font-weight:700;color:#004820;font-family:Georgia,serif;">SLP Transitions</div></div>
  <p style="font-size:16px;line-height:1.7;">Here's your way back to your results.</p>
  ${rows}
  <p style="font-size:15px;line-height:1.7;">No login needed. Each link works in any browser, on any device, for a year from your purchase. Bookmark the page once it opens.</p>
  <p style="font-size:15px;line-height:1.7;">If you didn't ask for this, ignore it.</p>
  <p style="font-size:15px;line-height:1.7;">James</p>
</div></body></html>`;
  await getResend().emails.send({ from: FROM_ADDRESS, to, replyTo: REPLY_TO, subject: "Your SLP Transitions results", html });
}

export interface PreviewEmailInput {
  to: string;
  jobTitle: string;
  preview: any;
  /** Reopens the preview with the résumé and posting in place. Null when it couldn't be saved. */
  link: string | null;
}

/** The Suite's free preview, by email. The wizard's last step asks "Where should
 *  we send your results?", so this is the email that answers it, and the way back
 *  for someone who ran it on a phone. Returns HTML without sending, for dev preview. */
export function renderPreviewEmail(input: PreviewEmailInput): { subject: string; html: string } {
  const { jobTitle, preview, link } = input;
  const score = Number(preview?.matchScore);
  const hasScore = Number.isFinite(score) && score > 0;
  const bullets: any[] = Array.isArray(preview?.translatedBullets) ? preview.translatedBullets.slice(0, 3) : [];
  const wins: string[] = Array.isArray(preview?.quickWins) ? preview.quickWins.slice(0, 3) : [];
  const open = link || APP_URL;
  const button = (label: string) =>
    `<div style="text-align:center;margin:22px 0;"><a href="${open}" style="display:inline-block;padding:14px 30px;background:#004820;color:#fff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">${label}&nbsp;&rarr;</a></div>`;
  const bulletRows = bullets
    .map(
      (b) => `<div style="margin:0 0 16px;">
    <div style="font-size:12px;font-weight:700;letter-spacing:.04em;color:#5B6157;margin-bottom:3px;">BEFORE</div>
    <div style="font-size:14px;line-height:1.6;color:#5B6157;padding:8px 12px;border-left:3px solid #DAD8C6;background:#F6F5EC;margin-bottom:8px;">${esc(b?.original)}</div>
    <div style="font-size:12px;font-weight:700;letter-spacing:.04em;color:#004820;margin-bottom:3px;">AFTER</div>
    <div style="font-size:15px;line-height:1.6;padding:8px 12px;border-left:3px solid #004820;background:#E5E7D9;">${esc(b?.translated)}</div>
  </div>`
    )
    .join("");
  const winRows = wins.map((w) => `<li style="margin:0 0 8px;">${esc(w)}</li>`).join("");
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#FAFAF9;font-family:-apple-system,'DM Sans',sans-serif;color:#1B1B1E;">
<div style="max-width:560px;margin:0 auto;padding:32px 20px;">
  <div style="text-align:center;margin-bottom:22px;"><div style="font-size:20px;font-weight:700;color:#004820;font-family:Georgia,serif;">SLP Transitions</div></div>
  <p style="font-size:16px;line-height:1.7;">Here's the free preview you ran for <b>${esc(jobTitle)}</b>.</p>
  ${hasScore ? `<div style="text-align:center;padding:18px 16px;border:1px solid #DAD8C6;border-radius:12px;background:#fff;margin:0 0 16px;">
    <div style="font-size:44px;font-weight:700;color:#004820;font-family:Georgia,serif;line-height:1;">${score}%</div>
    <div style="font-size:14px;font-weight:600;color:#004820;margin-top:4px;">${esc(preview?.matchLevel)}</div>
  </div>` : ""}
  ${preview?.snapshot ? `<p style="font-size:15px;line-height:1.7;">${esc(preview.snapshot)}</p>` : ""}
  ${link ? button("Open your preview") : ""}
  ${link ? `<p style="font-size:13px;color:#555B52;line-height:1.6;margin:0 0 22px;text-align:center;">It opens with your résumé and the posting already in place, on any device, for 7 days.</p>` : ""}
  ${bulletRows ? `<h2 style="font-size:17px;margin:26px 0 12px;">${bullets.length === 3 ? "Three of your bullets, rewritten" : "Your bullets, rewritten"}</h2>${bulletRows}` : ""}
  ${winRows ? `<h2 style="font-size:17px;margin:26px 0 10px;">${wins.length === 2 ? "Two things to do this week" : "To do this week"}</h2><ul style="font-size:15px;line-height:1.65;padding-left:20px;margin:0 0 8px;">${winRows}</ul>` : ""}
  <p style="font-size:15px;line-height:1.7;margin-top:24px;">The full package rewrites every bullet for this job and adds the cover letter, your LinkedIn headline and About, and your answer to &quot;why are you leaving clinical work?&quot;. $${priceOf("suite")} once${wasNote("suite")}, with a 30-day refund.</p>
  ${link ? button("Get the full package") : ""}
  <p style="font-size:15px;line-height:1.7;">If you didn't ask for this, ignore it.</p>
  <p style="font-size:15px;line-height:1.7;">James</p>
  ${link ? `<p style="font-size:12px;color:#6B7280;margin-top:26px;">If the button doesn't work, paste this into your browser:<br/><span style="word-break:break-all;">${link}</span></p>` : ""}
</div></body></html>`;
  const subject = hasScore
    ? `Your free preview: ${score}% match for ${jobTitle}`
    : `Your free preview for ${jobTitle}`;
  return { subject, html };
}

export async function sendPreviewEmail(input: PreviewEmailInput): Promise<void> {
  const { subject, html } = renderPreviewEmail(input);
  await getResend().emails.send({ from: FROM_ADDRESS, to: input.to, replyTo: REPLY_TO, subject, html });
}

/** The same link again, for a buyer on a new device or with a cleared browser. Sent from /api/course/find-link. */
export async function sendCourseLinkEmail(input: { to: string; unlockUrl: string }): Promise<void> {
  const { to, unlockUrl } = input;
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#FAFAF9;font-family:-apple-system,'DM Sans',sans-serif;color:#1B1B1E;">
<div style="max-width:560px;margin:0 auto;padding:32px 20px;">
  <div style="text-align:center;margin-bottom:22px;"><div style="font-size:20px;font-weight:700;color:#004820;font-family:Georgia,serif;">SLP Transitions</div></div>
  <p style="font-size:16px;line-height:1.7;">Here's your way back into Transition OS.</p>
  <div style="text-align:center;margin:22px 0;"><a href="${unlockUrl}" style="display:inline-block;padding:14px 30px;background:#004820;color:#fff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">Open my lessons &rarr;</a></div>
  <p style="font-size:15px;line-height:1.7;">This link is your login. It works in any browser, on any device, as many times as you like, and your answers and your people list are saved to your purchase, so they will be there when it opens.</p>
  <p style="font-size:15px;line-height:1.7;">If you didn't ask for this, ignore it. Nothing changes until the link is opened.</p>
  <p style="font-size:15px;line-height:1.7;">James</p>
  <p style="font-size:12px;color:#6B7280;margin-top:26px;">If the button doesn't work, paste this into your browser:<br/><span style="word-break:break-all;">${unlockUrl}</span></p>
</div></body></html>`;
  await getResend().emails.send({ from: FROM_ADDRESS, to, replyTo: REPLY_TO, subject: "Your Transition OS link", html });
}

/** The free tier's link, with the starting line in it so the email is worth keeping. Sent from /api/course/free-link. */
export async function sendFreeLinkEmail(input: { to: string; unlockUrl: string; summary: { floor: string; date: string; verdict: string } }): Promise<void> {
  const { to, unlockUrl, summary } = input;
  const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
  const lines = [
    summary.floor ? `<li>The number your next job has to clear: <b>${esc(summary.floor)}</b></li>` : "",
    summary.date ? `<li>The date you are aiming at: <b>${esc(summary.date)}</b></li>` : "",
    summary.verdict ? `<li>Your verdict: <b>${esc(summary.verdict)}</b></li>` : "",
  ].filter(Boolean).join("");
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#FAFAF9;font-family:-apple-system,'DM Sans',sans-serif;color:#1B1B1E;">
<div style="max-width:560px;margin:0 auto;padding:32px 20px;">
  <div style="text-align:center;margin-bottom:22px;"><div style="font-size:20px;font-weight:700;color:#004820;font-family:Georgia,serif;">SLP Transitions</div></div>
  <p style="font-size:16px;line-height:1.7;">Here's your starting line, and the way back to it.</p>
  ${lines ? `<ul style="font-size:15px;line-height:1.8;padding-left:20px;">${lines}</ul>` : ""}
  <div style="text-align:center;margin:22px 0;"><a href="${unlockUrl}" style="display:inline-block;padding:14px 30px;background:#004820;color:#fff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">Open my lessons &rarr;</a></div>
  <p style="font-size:15px;line-height:1.7;">That link is your login. It works in any browser, on any device, as many times as you like, and everything you answer is saved to it. Keep this email.</p>
  <p style="font-size:15px;line-height:1.7;">Getting Started for SLPs is the first month in one kit, your reasons in writing, the people who already made the move and the r\u00e9sum\u00e9 pass, for $${priceOf("ground")}${wasNote("ground")}. It opens from the same link if you decide to.</p>
  <p style="font-size:15px;line-height:1.7;">James</p>
  <p style="font-size:12px;color:#6B7280;margin-top:26px;">If the button doesn't work, paste this into your browser:<br/><span style="word-break:break-all;">${unlockUrl}</span></p>
</div></body></html>`;
  await getResend().emails.send({ from: FROM_ADDRESS, to, replyTo: REPLY_TO, subject: "Your starting line, and your Transition OS link", html });
}

/** What they worked out in Module 1, in their inbox, plus the links back in. */
export function renderModule1SummaryEmail(summary: Record<string, string>): string {
  const row = (k: string, v: string) =>
    `<tr><td style="padding:10px 0;border-bottom:1px solid #E5E7EB;font-size:13px;color:#6B7280;width:38%;vertical-align:top;">${esc(k)}</td>
      <td style="padding:10px 0;border-bottom:1px solid #E5E7EB;font-size:14px;line-height:1.6;">${nl2br(v)}</td></tr>`;
  const rows = Object.entries(summary).filter(([, v]) => v && v.trim()).map(([k, v]) => row(k, v)).join("");
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#FAFAF9;font-family:-apple-system,'DM Sans',sans-serif;color:#1B1B1E;">
<div style="max-width:620px;margin:0 auto;padding:32px 20px;">
  <div style="text-align:center;margin-bottom:22px;"><div style="font-size:20px;font-weight:700;color:#004820;font-family:Georgia,serif;">SLP Transitions</div></div>
  <p style="font-size:16px;line-height:1.7;">You finished Module 1. Here is what you worked out, so it is somewhere other than one browser.</p>
  <table style="width:100%;border-collapse:collapse;margin:18px 0;">${rows}</table>
  <div style="background:#E5E7D9;border:1px solid #DCE1D2;border-radius:12px;padding:20px;margin-top:18px;">
    <div style="font-size:15px;font-weight:700;margin-bottom:8px;">Everything that came with it</div>
    <div style="font-size:14px;line-height:1.9;">
      &bull; <a href="${APP_URL}/course/workbook" style="color:#004820;">Your workbook</a>, with these answers filled in, ready to print<br/>
      &bull; <a href="${APP_URL}/api/course/workbook?f=pdf" style="color:#004820;">A blank copy</a> to write on by hand<br/>
      &bull; <a href="${APP_URL}/course" style="color:#004820;">Your lessons</a>, to change any answer whenever you want
    </div>
  </div>
  <p style="font-size:15px;line-height:1.7;margin-top:20px;">The rest of the program isn&rsquo;t open yet. What you paid is credited toward it when it is, and I&rsquo;ll write to you the day that happens. Nothing else to do.</p>
  <p style="font-size:15px;line-height:1.7;">If any of this didn&rsquo;t help, reply and I&rsquo;ll refund you. That offer stands for thirty days.</p>
  <p style="font-size:15px;line-height:1.7;">James</p>
</div></body></html>`;
  return html;
}

export async function sendModule1SummaryEmail(input: { to: string; summary: Record<string, string> }): Promise<void> {
  await getResend().emails.send({
    from: FROM_ADDRESS, to: input.to, replyTo: REPLY_TO,
    subject: "Your Module 1 answers", html: renderModule1SummaryEmail(input.summary),
  });
}

export async function sendReportReminderEmail(input: {
  to: string;
  sessionId: string;
  /** 1 = the day-after reminder, 2 = the shorter day-five nudge. */
  nudge?: 1 | 2;
}): Promise<void> {
  const { to, sessionId, nudge = 1 } = input;
  const link = `${APP_URL}/report?session_id=${encodeURIComponent(sessionId)}`;
  const opening = nudge === 2
    ? `<h1 style="font-size:22px;line-height:1.3;margin:0 0 14px;">Still want your Pivot Report?</h1>
  <p style="font-size:15px;line-height:1.7;">
    You paid for it five days ago and it is still unbuilt, because it needs your résumé. This is the last time I will nudge you about it.
  </p>
  <p style="font-size:15px;line-height:1.7;">
    You can do it from your phone: copy the Experience section of your LinkedIn profile and paste it in. About a minute:
  </p>`
    : `<h1 style="font-size:22px;line-height:1.3;margin:0 0 14px;">Your Pivot Report is still waiting</h1>
  <p style="font-size:15px;line-height:1.7;">
    You picked up the $${priceOf("report")} Pivot Report yesterday and it never got built. It needs your résumé first, and that step is easy to lose on a phone.
  </p>
  <p style="font-size:15px;line-height:1.7;">
    Nothing has expired. No file on your phone? Paste the Experience section of your LinkedIn profile instead. It takes about a minute:
  </p>`;
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#F7F7F5;">
<div style="max-width:600px;margin:0 auto;padding:32px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1F2937;background:#fff;">
  ${opening}
  <p style="text-align:center;margin:26px 0;">
    <a href="${link}" style="display:inline-block;padding:14px 32px;background:#004820;color:#fff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">Finish my report &rarr;</a>
  </p>
  <p style="font-size:13px;line-height:1.7;color:#6B7280;">
    If anything goes sideways, reply to this email and I&rsquo;ll build it for you by hand. And if you&rsquo;ve changed your mind, reply and say so. The 30-day refund is real.
  </p>
  <p style="font-size:14px;line-height:1.7;">James</p>
  <p style="font-size:11px;color:#6B7280;text-align:center;margin-top:28px;">
    SLP Transitions &bull; Your degree isn&rsquo;t a prison. Your skills can translate outside of clinical work.
  </p>
</div>
</body></html>`;

  await getResend().emails.send({
    from: FROM_ADDRESS,
    to,
    subject: nudge === 2 ? "Still want your Pivot Report?" : "Your Pivot Report is still waiting",
    html,
  });
}

/**
 * Personal follow-ups after a quiz result. Deliberately plain: no header art,
 * short paragraphs, from James, reply-to James, and grounded in the reader's
 * own result (path, range, first move) rather than a template. Sent by the
 * quiz-followups cron: day 2 nudges toward the report, day 6 offers a message to adapt or asks a
 * stage-specific question. Every one carries a signed opt-out link.
 */
const REPLY_TO = SUPPORT_EMAIL;
const plainWrap = (paras: string[], unsub: string, why: string = "You took the career quiz at slptransitions.com.") =>
  `<div style="max-width:560px;margin:0 auto;padding:24px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:#1F2937;">
${paras.map((t) => `<p style="margin:0 0 16px;">${t}</p>`).join("\n")}
<p style="margin:28px 0 0;font-size:12px;color:#6B7280;">${why} <a href="${unsub}" style="color:#6B7280;">Stop these emails</a>.</p>
</div>`;

export interface QuizFollowupDay2Input {
  to: string;
  name?: string;
  top: { slug: string; label: string; roleOption: string; range: string; timeline: string; firstMove: string; caveat: string };
  unsubUrl: string;
  stage?: string | null;
}
export function renderQuizFollowupDay2(input: QuizFollowupDay2Input): { subject: string; html: string } {
  const { name, top, unsubUrl, stage } = input;
  const first = (name || "").trim().split(/\s+/)[0] || "there";
  const opening = `Hi ${esc(first)},`;
  const intro = `Your quiz pointed to <strong>${esc(top.label)}</strong>. `;
  const wrap = (subject: string, ...lines: string[]) => ({
    subject, html: plainWrap([opening, ...lines, "James"], unsubUrl),
  });
  if (stage === "private" || stage === "guilt") {
    return wrap("A way to try out your quiz result privately",
      intro + (stage === "private" ? "You can explore that quietly." : "It’s okay to like parts of your work and wonder what else you could do."),
      "Open one job description. Pick one task you’d enjoy doing more often and one you’d be happy to leave behind. Keep those two lines for the next posting you read.",
      `<a href="${esc(mapUrl(stage, top.slug))}">Save your free career map</a>`);
  }
  if (stage === "action") return wrap("Try this with one job posting",
    intro + "Pick a job you’d actually apply for. Find the first requirement you can back up with a story from your work.",
    "Write down who needed help, what you changed and how you knew it worked. That’s the start of a résumé bullet.",
    `<a href="${APP_URL}/?from=quiz&amp;path=${encodeURIComponent(top.roleOption)}">Preview three rewritten bullets for free</a>`);
  const example = examples[top.slug];
  if (!example) return wrap("One small step after your quiz", intro + esc(top.firstMove));
  const [title, task, question] = example;
  return wrap(`Try searching for “${title}”`,
    intro + (stage === "permission" ? "If you’re wondering whether an SLP could do that work, try this with one posting." : "I’d start with one job title this week."),
    `Search for <strong>${esc(title)}</strong>. If you see a line like “${esc(task)},” think back to your clinical work.`,
    esc(question),
    "If so, write down what you did and what changed. That’s one example you can bring to an interview. If the task is new to you, save it as a question for someone in the role.",
    `The $${priceOf("report")} Pivot Report compares three paths and gives you a week-by-week plan. You can see a sample before you decide.`,
    reportCta(top.slug, "day2"));
}

function reportCta(slug: string, step: "day2" | "day6") {
  return `<a href="${esc(reportLinkFor(APP_URL, slug, step))}" style="color:#004820;font-weight:600;">See my result and a sample plan &rarr;</a>`;
}

export function renderQuizFollowupDay6(input: QuizFollowupDay2Input): { subject: string; html: string } {
  const { name, top, stage, unsubUrl } = input;
  const hello = `Hi ${esc((name || "").trim().split(/\s+/)[0] || "there")},`;
  const title = examples[top.slug]?.[0];
  if (title && (!stage || stage === "permission" || stage === "panic")) {
    return { subject: "What I’d ask an SLP who made the switch", html: plainWrap([
      hello,
      `If you’re still curious about <strong>${esc(top.label)}</strong>, try looking up “${esc(title)}” and “SLP” on LinkedIn. Here’s a note you can borrow.`,
      `<em>Hi [Name], I’m an SLP exploring ${esc(title)} roles. I saw you made a similar move. Which part of your clinical work helped most in your first month, and what did you have to learn from scratch?</em>`,
      "Even a short reply can tell you which part of the job to try out first.",
      `Want help with the next few weeks? The Pivot Report includes a 30-day plan and three messages you can adapt, including a follow-up to ask for a referral. It’s $${priceOf("report")} once. No résumé needed.`,
      reportCta(top.slug, "day6"), "James",
    ], unsubUrl) };
  }
  const question = stage === "action" ? "Where are you getting stuck with applications right now?" :
    stage === "guilt" ? "What part of being an SLP would you most want to keep in your next job?" :
    "What would you want to find out before taking another step?";
  return { subject: "One question about your quiz result", html: plainWrap([
    hello, `You matched with <strong>${esc(top.label)}</strong> last week. ${question}`,
    "If you feel like replying, a sentence is plenty.", "James",
  ], unsubUrl) };
}

async function sendQuizNote(to: string, note: { subject: string; html: string }) {
  const { error } = await getResend().emails.send({ from: FROM_ADDRESS, to, replyTo: REPLY_TO, ...note });
  if (error) throw new Error("Resend rejected quiz follow-up");
}

export async function sendQuizFollowupDay2(input: QuizFollowupDay2Input) {
  await sendQuizNote(input.to, renderQuizFollowupDay2(input));
}
export async function sendQuizFollowupDay6(input: QuizFollowupDay2Input) {
  await sendQuizNote(input.to, renderQuizFollowupDay6(input));
}

/** A few days after a purchase: one question, a reminder that the refund is real, and
 *  permission to quote. The site has no testimonials because nobody was ever asked.
 *  Sent by lib/buyer-followups.ts, once per address. */
export function renderBuyerFeedbackEmail(input: { name?: string; product: string; unsubUrl: string }): { subject: string; html: string } {
  const first = (input.name || "").trim().split(/\s+/)[0] || "there";
  const html = plainWrap([
    `Hi ${esc(first)},`,
    `You bought the <strong>${esc(input.product)}</strong> a few days ago. Did it help?`,
    `Reply with one line: what was useful, what was missing, or what you did next. I answer each one myself.`,
    `If it missed, say so. The 30-day refund is one reply away.`,
    `And if you&rsquo;d be fine with me quoting your reply on the site, first name only, tell me that too.`,
    `James`,
  ], input.unsubUrl, "You bought this at slptransitions.com.");
  return { subject: `Did the ${input.product} help?`, html };
}

export async function sendBuyerFeedbackEmail(input: { to: string; name?: string; product: string; unsubUrl: string }): Promise<void> {
  const { subject, html } = renderBuyerFeedbackEmail(input);
  await getResend().emails.send({ from: FROM_ADDRESS, to: input.to, replyTo: REPLY_TO, subject, html });
}

/** The day after a free Suite preview that wasn't bought: the link back, while it still works. */
export function renderPreviewFollowupEmail(input: { jobTitle: string; score: number; link: string; until: string; unsubUrl: string }): { subject: string; html: string } {
  const { jobTitle, score, link, until, unsubUrl } = input;
  const html = plainWrap([
    `Hi there,`,
    `Yesterday you ran a free preview for <strong>${esc(jobTitle)}</strong>${score > 0 ? `, and the match came out at ${score}%` : ""}.`,
    `It&rsquo;s still open, with your r&eacute;sum&eacute; and the posting in place: <a href="${link}" style="color:#004820;font-weight:600;">open your preview</a>. The link works until ${esc(until)}.`,
    `The full package rewrites every bullet for that job and adds the cover letter, your LinkedIn headline and About, and your answer to &ldquo;why are you leaving clinical work?&rdquo;. $${priceOf("suite")} once${wasNote("suite")}, with a 30-day refund.`,
    `If the preview got something wrong, reply and tell me what. I answer each one myself.`,
    `James`,
  ], unsubUrl, "You ran a free preview at slptransitions.com.");
  return { subject: `Your ${jobTitle} preview is still open`, html };
}

/**
 * One note to someone who opened the Pivot Report's checkout and left without
 * paying. Plain, from James, and it asks what stopped them before it offers
 * the way back: a reply saying why is worth more than the sale.
 */
export function renderUnfinishedCheckoutEmail(input: { name?: string; pathLabel?: string; link: string; unsubUrl: string }): { subject: string; html: string } {
  const { name, pathLabel, link, unsubUrl } = input;
  const html = plainWrap([
    `Hi ${esc((name || "").trim().split(/\s+/)[0] || "there")},`,
    `Did you have a question about the Pivot Report${pathLabel ? ` for <strong>${esc(pathLabel)}</strong>` : ""}?`,
    `You can start with your quiz result and add your résumé later for one free update. If something else gave you pause, just reply and ask.`,
    `The report costs $${priceOf("report")} once and comes with a 30-day refund. <a href="${esc(link)}" style="color:#004820;font-weight:600;">Return to the quiz</a>`,
    `James`,
  ], unsubUrl, "You started a checkout at slptransitions.com.");
  return { subject: "Any questions about the Pivot Report?", html };
}

export async function sendUnfinishedCheckoutEmail(input: { to: string; name?: string; pathLabel?: string; link: string; unsubUrl: string }): Promise<void> {
  const { subject, html } = renderUnfinishedCheckoutEmail(input);
  await sendQuizNote(input.to, { subject, html });
}

export async function sendPreviewFollowupEmail(input: { to: string; jobTitle: string; score: number; link: string; until: string; unsubUrl: string }): Promise<void> {
  const { subject, html } = renderPreviewFollowupEmail(input);
  await getResend().emails.send({ from: FROM_ADDRESS, to: input.to, replyTo: REPLY_TO, subject, html });
}

export async function sendReportEmail(input: {
  to: string;
  report: any;
  sessionId?: string;
}): Promise<void> {
  const { to, report: r, sessionId } = input;
  // Carry their resume forward so the $24 upsell is one paste, not a re-entry.
  const topRoleLabel = r?.topRoles?.[0]?.role || "";
  // The quiz edition has no résumé to carry, so it starts the Suite with the path picked.
  const quizRoleOption = Object.values(PATHS).find((p) => p.label === topRoleLabel)?.roleOption || "";
  const continueParam = r?.edition === "quiz"
    ? `/?from=quiz${quizRoleOption ? `&path=${encodeURIComponent(quizRoleOption)}` : ""}`
    : sessionId
    ? `/?continue=${encodeURIComponent(sessionId)}${topRoleLabel ? `&path=${encodeURIComponent(topRoleLabel)}` : ""}`
    : "";
  const sec = (title: string, body: string) =>
    `<div style="background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:16px;"><h2 style="font-size:16px;margin:0 0 10px;">${title}</h2>${body}</div>`;

  const roles = (r.topRoles || [])
    .map(
      (t: any) => `
      <div style="padding:14px 16px;background:#E5E7D9;border-radius:8px;margin-bottom:10px;">
        <div style="font-size:15px;font-weight:600;">${esc(t.role)}</div>
        <div style="font-size:13px;color:#1B1B1E;margin-top:4px;line-height:1.6;">${esc(t.whyYou)}</div>
        <div style="font-size:12px;color:#6B7280;margin-top:6px;">💰 ${esc(t.salaryRange)} &nbsp;·&nbsp; ⏱ ${esc(t.timeline)}</div>
        <div style="font-size:13px;color:#6B7280;margin-top:6px;"><b>Entry path:</b> ${esc(t.entryPath)}</div>
        <div style="font-size:13px;color:#004820;margin-top:4px;"><b>First move:</b> ${esc(t.firstMove)}</div>
      </div>`
    )
    .join("");

  const weeks = (r.thirtyDayPlan || [])
    .map(
      (w: any) => `
      <div style="margin-bottom:12px;">
        <div style="font-size:12px;font-weight:700;color:#004820;text-transform:uppercase;">${esc(w.week)}: ${esc(w.theme)}</div>
        ${(w.actions || []).map((a: string) => `<div style="font-size:13px;color:#6B7280;padding:2px 0 2px 14px;line-height:1.6;">→ ${esc(a)}</div>`).join("")}
      </div>`
    )
    .join("");

  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#FAFAF9;font-family:-apple-system,'DM Sans',sans-serif;color:#1B1B1E;">
<div style="max-width:680px;margin:0 auto;padding:32px 20px;">
  <div style="text-align:center;margin-bottom:28px;">
    <div style="font-size:20px;font-weight:700;color:#004820;font-family:Georgia,serif;">SLP Transitions</div>
    <div style="font-size:13px;color:#6B7280;">Your Pivot Report</div>
  </div>
  ${keepLine(sessionId ? `${APP_URL}/report?session_id=${encodeURIComponent(sessionId)}` : undefined)}
  ${
    r.edition === "quiz" && sessionId
      ? `<div style="background:#E5E7D9;border:1px solid #B3C4B1;border-radius:10px;padding:14px 16px;margin-bottom:20px;font-size:14px;line-height:1.6;">
          This report is built from your quiz answers. Add your résumé or your LinkedIn Experience section and we'll rebuild it around the work you've actually done, free, once.
          <div style="margin-top:10px;"><a href="${APP_URL}/report?session_id=${encodeURIComponent(sessionId)}&amp;add=resume" style="display:inline-block;background:#004820;color:#fff;text-decoration:none;font-weight:600;padding:10px 16px;border-radius:8px;">Add my résumé</a></div>
        </div>`
      : ""
  }
  ${r.headline ? `<p style="font-size:16px;line-height:1.7;font-weight:500;">${esc(r.headline)}</p>` : ""}
  ${
    r.readinessProfile
      ? sec(
          `Your profile: ${esc(r.readinessProfile.profile)}`,
          `<div style="font-size:14px;line-height:1.7;">${esc(r.readinessProfile.meaning)}</div>
           <div style="font-size:13px;color:#92400E;background:#FEF3C7;border-radius:6px;padding:8px 12px;margin-top:10px;"><b>Watch out for:</b> ${esc(r.readinessProfile.watchOutFor)}</div>
           <div style="font-size:13px;color:#004820;background:#DCE1D2;border-radius:6px;padding:8px 12px;margin-top:8px;"><b>Your underrated strength:</b> ${esc(r.readinessProfile.superpower)}</div>`
        )
      : ""
  }
  ${
    r.phase
      ? (() => {
          const arc = [
            ["Ground", "Get clear on what you actually want and what you already have."],
            ["Explore", "Research real roles and talk to people who've made the jump."],
            ["Test", "Run small, low-risk experiments to build proof and confidence."],
            ["Leap", "Apply, interview, and negotiate with materials that land."],
          ];
          const idx = arc.findIndex(([n]) => n.toLowerCase() === String(r.phase.name || "").toLowerCase());
          const steps = arc
            .map(([n, blurb], i) => {
              const cur = i === idx;
              return `<div style="padding:8px 12px;border-radius:6px;margin-bottom:5px;border:1px solid ${cur ? "#004820" : "#E5E7EB"};background:${cur ? "#E5E7D9" : "#fff"};opacity:${idx > -1 && i < idx ? "0.6" : "1"};">
                <span style="font-size:13px;font-weight:${cur ? 700 : 600};color:${cur ? "#004820" : "#1B1B1E"};">${i + 1}. ${esc(n)}${cur ? " ← you are here" : ""}</span>
                <div style="font-size:12px;color:#6B7280;margin-top:2px;">${esc(blurb)}</div>
              </div>`;
            })
            .join("");
          return sec(
            `Where you are: Stage ${Math.max(1, idx + 1)} of 4, ${esc(r.phase.name)}`,
            `<div style="font-size:14px;line-height:1.7;">${esc(r.phase.diagnosis)}</div>
             <div style="font-size:13px;margin-top:8px;"><b>Focus now:</b> ${esc(r.phase.focusNow)}</div>
             <div style="font-size:13px;color:#6B7280;margin-top:4px;"><b>Not yet:</b> ${esc(r.phase.notYet)}</div>
             <div style="font-size:11px;font-weight:600;color:#6B7280;letter-spacing:0.04em;margin:14px 0 8px;">THE FOUR STAGES OF A TRANSITION</div>
             ${steps}`
          );
        })()
      : ""
  }
  ${roles ? sec("Your top 3 realistic paths", roles) : ""}
  ${weeks ? sec("Your 30-day starter plan", weeks) : ""}
  ${
    (r.outreach?.messages || []).length
      ? sec(
          "Your outreach scripts",
          `${r.outreach.why ? `<div style="font-size:14px;color:#6B7280;line-height:1.7;margin-bottom:12px;">${esc(r.outreach.why)}</div>` : ""}
           ${(r.outreach.whoToMessage || []).map((w: string) => `<div style="font-size:13px;color:#6B7280;padding:2px 0 2px 14px;line-height:1.6;">→ ${esc(w)}</div>`).join("")}
           ${(r.outreach.messages || [])
             .map(
               (m: any) => `<div style="margin-top:14px;">
                 <div style="font-size:13px;font-weight:600;margin-bottom:5px;">${esc(m.scenario)}</div>
                 <div style="font-size:14px;line-height:1.7;padding:12px 14px;background:#FEFEFE;border:1px solid #E5E7EB;border-radius:8px;">${nl2br(m.template)}</div>
               </div>`
             )
             .join("")}
           ${r.outreach.followUp ? `<div style="font-size:13px;color:#6B7280;line-height:1.6;margin-top:12px;"><b>Following up:</b> ${esc(r.outreach.followUp)}</div>` : ""}`
        )
      : ""
  }

  ${
    (r.honestTruths || []).length
      ? sec("Plain truths", (r.honestTruths as string[]).map((h) => `<div style="font-size:14px;line-height:1.7;padding:6px 0;">• ${esc(h)}</div>`).join(""))
      : ""
  }
  ${r.closing ? `<p style="font-size:14px;line-height:1.75;font-style:italic;">${nl2br(r.closing)}</p>` : ""}
  <div style="padding:24px;background:#E5E7D9;border:1px solid #DCE1D2;border-radius:12px;margin-top:24px;">
    <div style="font-size:18px;font-weight:700;margin-bottom:8px;text-align:center;">Next: turn this into an application</div>
    <div style="font-size:14px;color:#1B1B1E;line-height:1.7;margin-bottom:14px;">
      When you find a posting for ${esc(topRoleLabel || "one of these roles")}, the <b>Career Pivot Suite</b> rewrites your actual resume for that specific job:
    </div>
    <div style="font-size:13px;color:#1B1B1E;line-height:1.9;margin-bottom:16px;">
      ✓ Every bullet translated into that employer's language<br/>
      ✓ A cover letter in your voice that can match a writing sample<br/>
      ✓ Which of the job's requirements you already meet, and how to close the rest<br/>
      ✓ The screening questions that filter out career changers, answered<br/>
      ✓ LinkedIn headline + About section, and a 90-day plan<br/>
      ✓ Editable Word docs, and you can refine any section until it sounds like you
    </div>
    <div style="text-align:center;">
      <a href="${APP_URL}${continueParam}" style="display:inline-block;padding:14px 32px;background:#004820;color:#fff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">Get the full package for $${priceOf("suite")}${wasNote("suite")} →</a>
      <div style="font-size:12px;color:#6B7280;margin-top:10px;">
        ${continueParam && r?.edition !== "quiz" ? "Your résumé is already saved. Just add the job posting. " : ""}Free preview first. One-time payment, no subscription, 30-day refund.
      </div>
    </div>
  </div>
  <p style="font-size:11px;color:#6B7280;text-align:center;margin-top:32px;">SLP Transitions • Your degree isn't a prison. Your skills can translate outside of clinical work.</p>
</div>
</body></html>`;

  await getResend().emails.send({
    from: FROM_ADDRESS,
    to,
    subject: "Your Pivot Report is ready",
    html,
  });
}

export async function sendFullResultsEmail(input: FullResultsEmailInput): Promise<void> {
  const { to, jobTitle, results, sessionId } = input;
  const html = renderResultsHTML(jobTitle, results, sessionId);
  await getResend().emails.send({
    from: FROM_ADDRESS,
    to,
    subject: `Your SLP → ${jobTitle} Translation Package`,
    html,
  });
}

/**
 * Operational alert to the owner. Fired from the Stripe webhook on every
 * completed checkout, so a purchase that fails to fulfil is noticed within
 * seconds instead of whenever someone next opens the Stripe dashboard.
 * Deliberately plain text — this is a pager, not a newsletter.
 */
export async function sendOpsAlert(input: {
  subject: string;
  lines: string[];
}): Promise<void> {
  const to = process.env.OPS_ALERT_EMAIL || "jamoberges@gmail.com";
  const body = input.lines.map((l) => esc(l)).join("<br/>");
  await getResend().emails.send({
    from: FROM_ADDRESS,
    to,
    subject: input.subject,
    html: `<div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:14px;line-height:1.7;color:#1F2937">${body}</div>`,
  });
}

/**
 * A transitioner's "share your story" submission, to the ops inbox. Every
 * answer is in the body so James can read it on a phone; the private link
 * returns the same thing as JSON, photo included, which is what a draft is
 * built from. The résumé and photo ride along as attachments.
 */
export async function sendStorySubmission(input: {
  story: import("./story").StorySubmission;
  privateUrl: string;
  attachments: { filename: string; content: Buffer }[];
}): Promise<void> {
  const { story: s, privateUrl, attachments } = input;
  const { PROMPTS, creditName } = await import("./story");
  const to = process.env.OPS_ALERT_EMAIL || "jamoberges@gmail.com";
  const row = (k: string, v: unknown) =>
    v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)
      ? ""
      : `<tr><td style="padding:4px 12px 4px 0;color:#6B7280;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:4px 0">${esc(Array.isArray(v) ? v.join(", ") : v)}</td></tr>`;
  const answers = PROMPTS.filter((p) => (s.answers[p.id] || "").trim())
    .map((p) => `<h3 style="font-size:15px;margin:22px 0 6px">${esc(p.label)}</h3><p style="margin:0;white-space:pre-wrap">${esc(s.answers[p.id])}</p>`)
    .join("");
  const bullets = s.bullets.filter((b) => b.before || b.after)
    .map((b) => `<p style="margin:10px 0 0"><b>Before:</b> ${esc(b.before)}<br/><b>After:</b> ${esc(b.after)}</p>`).join("");
  const html = `<div style="max-width:640px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#1F2937">
  <p style="font-size:13px;color:#004820;font-weight:600;letter-spacing:0.04em;margin:0 0 4px">NEW TRANSITION STORY</p>
  <h1 style="font-size:22px;margin:0 0 4px">${esc(creditName(s))}: SLP → ${esc(s.jobTitle)}${s.company ? ` at ${esc(s.company)}` : ""}</h1>
  <p style="margin:0 0 16px;color:#6B7280">To publish: tell Claude "draft the story from ${esc(s.firstName)}" (id ${esc(s.id)}). Nothing goes live until you approve it, and ${esc(s.firstName)} was told they'd see the draft first.</p>
  <table style="font-size:14px;border-collapse:collapse">
    ${row("Name", [s.firstName, s.lastName].filter(Boolean).join(" "))}
    ${row("Email", s.email)}
    ${row("Credit as", s.credit)}
    ${row("LinkedIn", s.linkedin)}
    ${row("Settings", s.settings)}
    ${row("Years as an SLP", s.years)}
    ${row("New role", s.jobTitle)}
    ${row("Company", s.company ? `${s.company}${s.nameCompany ? "" : " (don't name it)"}` : "")}
    ${row("Started", s.started)}
    ${row("Setup", s.setup)}
    ${row("Search took", s.searchLength)}
    ${row("Applications", s.applications)}
    ${row("Interviews", s.interviews)}
    ${row("How it came", s.howFound)}
    ${row("Pay vs clinical", s.pay ? `${s.pay}${s.payRange ? `, ${s.payRange}` : ""}${s.payPublic ? " (OK to publish)" : " (private)"}` : "")}
    ${row("Follow-up call", s.followUp ? "Yes, open to it" : "")}
    ${row("Résumé", s.resumeFileName ? `${s.resumeFileName} (attached, never published)` : "")}
    ${row("Photo", s.photo ? "Attached" : "None")}
  </table>
  ${answers}
  ${bullets ? `<h3 style="font-size:15px;margin:22px 0 6px">Résumé bullets</h3>${bullets}` : ""}
  <p style="margin:26px 0 0;font-size:13px;color:#6B7280">Private link (the whole submission as JSON, photo included): <a href="${privateUrl}">${esc(privateUrl)}</a></p>
</div>`;
  await getResend().emails.send({
    from: FROM_ADDRESS,
    to,
    replyTo: s.email,
    subject: `Story submission: ${creditName(s)}, SLP → ${s.jobTitle}`,
    html,
    attachments,
  });
}

/** The thank-you to the person who shared. From James, no pitch, no list signup. */
export async function sendStoryThanks(input: { to: string; firstName: string }): Promise<void> {
  const html = `<div style="max-width:560px;margin:0 auto;padding:24px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:#1F2937">
<p style="margin:0 0 16px">Hi ${esc(input.firstName || "there")},</p>
<p style="margin:0 0 16px">Thank you for sharing your story. I read every one myself.</p>
<p style="margin:0 0 16px">Here's what happens next: I'll shape your answers into an article and email you the draft. Nothing goes on slptransitions.com until you've seen it and said yes. If you want to add or take anything out before then, just reply to this email.</p>
<p style="margin:0 0 4px">Congratulations on the new job.</p>
<p style="margin:0">James</p>
</div>`;
  await getResend().emails.send({
    from: FROM_ADDRESS,
    to: input.to,
    replyTo: REPLY_TO,
    subject: "Thanks for sharing your story",
    html,
  });
}

/** Weekly owner report only. No subscriber send or campaign mutation. */
export async function sendJobsReport(report: import("./jobs-report").Report) {
  const subject = "SLP Transitions jobs · " + report.date + " · " +
    (report.issues.length ? "Needs attention" : report.draftId ? "Draft ready" : "No new matches");
  const board = "https://app.slptransitions.com/jobs";
  const drafts = "https://dashboard.mailerlite.com/campaigns/status/draft";
  const url = report.draftId ? drafts + "?campaign=" + report.draftId + "&step=details" : drafts;
  const label = report.draftId ? "Review the MailerLite draft" : "Open MailerLite drafts";
  const lines = [...report.issues, ...report.results];
  const {data,error} = await getResend().emails.send({
    from: FROM_ADDRESS, to: process.env.OPS_ALERT_EMAIL || "jamoberges@gmail.com",
    subject,
    text: [subject, ...lines, label, url, "View the jobs board", board].join("\n\n"),
    html: `<div style="font:16px/1.5 Arial;color:#193b32;max-width:580px">
      <h2>Monday jobs check · ${esc(report.date)}</h2>
      ${report.issues.length ? "<strong>Needs attention</strong>" : ""}
      ${lines.map(line=>"<p>"+esc(line)+"</p>").join("")}
      <p><a style="color:#095d47;font-weight:bold" href="${esc(url)}">${label}</a></p>
      <p><a href="${board}">View the jobs board</a></p></div>`,
  }, {idempotencyKey:"slp-jobs-verification-"+report.date});
  if (error || !data?.id) throw Error("Resend did not confirm the weekly jobs report");
  return data.id;
}

export async function sendLaunchComparison(report:ReturnType<typeof import("./launch-comparison").comparison>|null,key:string){
 const subject="SLP Transitions · Two-week conversion and revenue comparison";
 const windows="Before covers Dec 5–19, 2026. After covers Dec 19, 2026–Jan 2, 2027. Both start and end at noon Pacific, excluding the ending instant.";
 const notes=[
   "Quiz rates count unique quiz emails from the first seven days of each period and same-email purchases within the next seven days. Different addresses and repeat quizzes can affect matching.",
   "Checkout rates count live, positive-value Stripe sessions that paid by the end of their period. Sales use payment dates and actual USD amounts after discounts. Refunds are as of the check. A dash means no denominator. Changes in rates are in percentage points (pp).",
   "Several changes launched together. The baseline includes the morning rollout on Dec 19. Holiday traffic and the shorter refund window for newer orders may affect results. This comparison cannot isolate the previews or attribute sales to individual clicks. GA4 visits and sample opens aren’t included."
 ];
 const header=["Metric","Before","After","Change"];
 const table=report?[header,...report.rows]:[];
 const fallback="I couldn’t verify the full comparison after retrying. Check Stripe sales and the quiz completion log before drawing conclusions.";
 const lines=report?[report.summary,windows,...table.map(r=>r.join(" | ")),report.caution,...notes]:[fallback];
 const html=report?`<div style="font:15px/1.55 Arial;color:#193b32;max-width:660px"><h2>Two weeks after the SLP Transitions updates</h2>
 <p><strong>${esc(report.summary)}</strong></p><p>${esc(windows)}</p>
 <table style="font:14px/1.4 Arial;width:100%;border-collapse:collapse">
 ${table.map((row,i)=>'<tr style="background:'+(i===0?'#dcebe1':i%2?'#f4f7f4':'white')+'">'+row.map((v,c)=>'<td style="padding:8px 4px;text-align:'+(c?'right':'left')+'">'+esc(v)+'</td>').join('')+'</tr>').join('')}</table>
 <p><strong>${esc(report.caution)}</strong></p>${notes.map(n=>'<p style="font-size:13px">'+esc(n)+'</p>').join('')}</div>`:esc(fallback);
 const {data,error}=await getResend().emails.send({from:FROM_ADDRESS,to:process.env.OPS_ALERT_EMAIL||"jamoberges@gmail.com",subject:report?subject:subject+" · data unavailable",text:lines.join("\n"),html},{idempotencyKey:key});
 if(error||!data?.id)throw Error("Comparison email was not accepted");
 return data.id;
}
