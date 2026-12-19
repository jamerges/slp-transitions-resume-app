import { QUIZ_PATH_GROUPS } from "./mailerlite";
import { priceOf } from "./pricing";
import type { Picked } from "./jobs-review";

const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("$", "&#36;");
export function draft(date: string, picks: Picked[]) {
  if (!picks.length) throw Error("No matching jobs");
  const groups = Object.values(QUIZ_PATH_GROUPS);
  const rows = picks
    .map(
      (j) => `<div style="border-top:1px solid #c8dace;padding:18px 0">
    <a style="font:bold 18px Georgia;color:#095d47" href="${escape(j.url)}">${escape(j.title)} at ${escape(j.company)} →</a>
    <p>${escape(j.location)} · ${escape(j.pay)}</p><p>${escape(j.fit)}</p>
    <strong>Check first.</strong> ${escape(j.caveat)}</div>`,
    )
    .join("");
  const content = `<!doctype html><html><body><div style="max-width:590px;margin:auto;color:#213e35;font:16px/1.55 Arial,sans-serif">
    <strong>SLP TRANSITIONS · JOBS · ${date}</strong><h1 style="font:28px Georgia">Where your clinical experience could take you</h1>
    <p>Hi {$name|default(there)},</p><p>Here’s what stood out on the job board this week. Check the location and experience requirements before you spend time tailoring your résumé.</p>
    ${rows}<p><a href="https://app.slptransitions.com/jobs?utm_source=mailerlite&amp;utm_medium=email&amp;utm_campaign=job_digest">Browse all open roles</a></p>
    <div style="background:#edf5ef;padding:18px">Found a match? Paste the job description and your résumé into the Career Pivot Suite.
    <a href="https://app.slptransitions.com/?utm_source=mailerlite&amp;utm_medium=email&amp;utm_campaign=job_digest&amp;utm_content=${date}">Preview three rewritten bullets for free</a>. The full application package is $${priceOf("suite")} once.</div>
    <p>What role should I look for next week? Hit reply and let me know.</p><p>James</p>
    <p style="font-size:13px">You’re receiving this because you took the SLP Transitions career quiz. Openings may close at any time.<br>
    {$account} · {$address} · {$city} · {$country} · <a href="{$unsubscribe}">Unsubscribe</a></p></div></body></html>`;
  return {
    name: date + " Job digest — quiz takers",
    type: "regular",
    groups,
    emails: [
      {
        subject:
          (picks.length === 1 ? "One opening" : picks.length + " openings") +
          " for SLPs exploring a career change · " +
          picks[0].company,
        from_name: "James from SLP Transitions",
        from: "james@slptransitions.com",
        content,
      },
    ],
  };
}

// Only the campaigns collection can receive a POST. No send, schedule or test operations.
export async function campaigns(
  query = "",
  payload?: ReturnType<typeof draft>,
) {
  if (payload && query) throw Error("Invalid draft endpoint");
  const res = await fetch(
    "https://connect.mailerlite.com/api/campaigns" + query,
    {
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      redirect: "error",
      headers: {
        Authorization: "Bearer " + process.env.MAILERLITE_API_KEY,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      ...(payload ? { method: "POST", body: JSON.stringify(payload) } : {}),
    },
  );
  if (!res.ok) throw Error("MailerLite campaigns HTTP " + res.status);
  return (await res.json()).data;
}
