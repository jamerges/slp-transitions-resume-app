// MailerLite subscriber sync. Kept in one place so the group/field names can't
// drift between the quiz route and the two finalize routes.
//
// IMPORTANT: MailerLite silently ignores `fields` keys that don't exist on the
// account. The quiz wrote `quiz_result` for months against a field that was
// never created, so every taker's path was dropped. The fields below exist
// (created 2026-08-01); adding a new one here means creating it in MailerLite
// too, or it will fail the same silent way.

const API = "https://connect.mailerlite.com/api";

/** Per-quiz-path groups, so a sequence can target one path's takers.
 *  KEYED BY `roleOption` from lib/quiz.ts — not the display label. Those two
 *  differ for several paths, and a mismatch fails silently (no group added). */
export const QUIZ_PATH_GROUPS: Record<string, string> = {
  "Customer Success / Implementation": "194651287211476747",
  "Project / Program Management": "194651287961207874",
  "Data Analysis": "194651288674239817",
  "Clinical Liaison / Utilization Review": "194651289392514526",
  "Clinical Informatics / EHR": "194651290097157641",
  "Instructional Design": "194651290808092182",
  "Content Strategy / Marketing": "194651291552581188",
  "Clinical Educator / Trainer": "194651292277147519",
  "Clinical Research / Coordination": "195898576395569072",
  "Sales / Business Development": "197641341495150463",
  "Operations": "197641341875783580",              // Rehab Management / Leadership
};

export const CUSTOMER_GROUPS = {
  report: "194651292982838675",  // $9 Pivot Report
  suite: "194651293732570803",   // $24 Career Pivot Suite
  ground: "198364363480893430",  // $24 Ground: Week 1 of Transition OS (created 2026-09-11)
} as const;

export const COURSE_GROUPS = {
  free: "198976109575931265",   // "Course · Module 0 (free link)" (created 2026-09-18): asked for a link back at the end of Module 0
} as const;

export const WAITLIST_GROUPS = {
  ground: "198391691796809364",  // "Waitlist · Ground (opening notice)" (created 2026-09-12)
  os: "204785698088158908",      // "Waitlist · Transition OS (opening notice)" (created 2026-11-21): the sales page's "tell me when it opens"
} as const;

export async function upsertSubscriber(input: {
  email: string;
  name?: string;
  groups?: string[];
  fields?: Record<string, string>;
  /** e.g. "unsubscribed" — forwarded verbatim; MailerLite accepts it on upsert. */
  status?: string;
}): Promise<boolean> {
  const apiKey = process.env.MAILERLITE_API_KEY;
  if (!apiKey || !input.email) return false;

  const groups = (input.groups || []).filter(Boolean);
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.fields || {})) {
    if (v) fields[k] = v;
  }
  if (input.name) fields.name = input.name;

  try {
    const resp = await fetch(`${API}/subscribers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ email: input.email, groups, fields, ...(input.status ? { status: input.status } : {}) }),
    });
    if (!resp.ok) {
      console.error("[mailerlite]", resp.status, (await resp.text()).slice(0, 240));
      return false;
    }
    return true;
  } catch (e) {
    console.error("[mailerlite] failed", e);
    return false;
  }
}

// A subscriber can opt out in a newsletter without touching the app's opt-out link.
// Skip promotional mail when we cannot confirm an active subscription.
export async function canSendQuizFollowup(email: string): Promise<boolean> {
  const key = process.env.MAILERLITE_API_KEY;
  if (!key) throw new Error("Missing MailerLite credentials");
  const response = await fetch(`${API}/subscribers/${encodeURIComponent(email)}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    cache: "no-store", signal: AbortSignal.timeout(4000),
  });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error("Subscriber lookup failed");
  const { data } = await response.json();
  return data?.status === "active" && !data.fields?.customer_product &&
    !data.groups?.some((group: { id: string }) => Object.values<string>(CUSTOMER_GROUPS).includes(String(group.id)));
}
