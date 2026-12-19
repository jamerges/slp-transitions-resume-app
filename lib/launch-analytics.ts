// Server only. The pool accepts only this project's production deployment.
const pool =
  "//iam.googleapis.com/projects/1084856917733/locations/global/workloadIdentityPools/slp-report/providers/vercel";
const account =
  "slp-ga4-report@smiling-destiny-518219-d0.iam.gserviceaccount.com";
const property = "294600115";
type Table = {
  dimensionHeaders?: { name: string }[];
  metricHeaders?: { name: string }[];
  rows?: {
    dimensionValues?: { value: string }[];
    metricValues: { value: string }[];
  }[];
  metadata?: {
    subjectToThresholding?: boolean;
    samplingMetadatas?: unknown[];
    dataLossFromOtherRow?: boolean;
  };
};
type Result = { rows: string[][]; notes: string[] };
async function post<T>(url: string, body: unknown, token?: string): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(9000),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    console.warn(
      "GA4 request failed",
      new URL(url).hostname,
      url.split(":").pop()?.split("/").pop(),
      response.status,
    );
    throw Error("GA4 request failed");
  }
  return response.json();
}
async function authorize(req: Request) {
  const jwt =
    req.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN;
  if (!jwt) throw Error("Missing workload identity");
  const sts = await post<{ access_token: string }>(
    "https://sts.googleapis.com/v1/token",
    {
      audience: pool,
      grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
      requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
      subjectTokenType: "urn:ietf:params:oauth:token-type:jwt",
      subjectToken: jwt,
      scope: "https://www.googleapis.com/auth/cloud-platform",
    },
  );
  if (!sts.access_token) throw Error("Missing federation token");
  const auth = await post<{ accessToken: string }>(
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${account}:generateAccessToken`,
    {
      scope: ["https://www.googleapis.com/auth/analytics.readonly"],
      lifetime: "600s",
    },
    sts.access_token,
  );
  if (!auth.accessToken) throw Error("Missing Analytics token");
  return auth.accessToken;
}
const stages = [
  ["quiz_question_1", "Question 1"],
  ["quiz_start", "First answer"],
  ["quiz_question_5", "Question 5"],
  ["quiz_question_9", "Question 9"],
  ["quiz_email_prompt", "Email prompt"],
  ["quiz_email_submit", "Email submitted"],
  ["quiz_result_new", "New result"],
];
const restricted = (t: Table) =>
  !!(
    t.metadata?.subjectToThresholding ||
    t.metadata?.samplingMetadatas?.length ||
    t.metadata?.dataLossFromOtherRow
  );
const number = (s?: string) => (s && /^\d+$/.test(s) ? Number(s) : undefined);
export async function analytics(req: Request): Promise<Result> {
  const rows: string[][] = [],
    notes: string[] = [];
  try {
    const token = await authorize(req);
    const run = (body: object) =>
      post<Table>(
        `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`,
        body,
        token,
      );
    const after = {
      startDate: "2026-12-19",
      endDate:
        Date.now() >= Date.parse("2027-01-02T20:00Z") ? "2027-01-01" : "today",
    };
    const traffic = (range: typeof after) =>
      run({
        dateRanges: [range],
        metrics: ["totalUsers", "sessions", "screenPageViews"].map((name) => ({
          name,
        })),
      });
    const events = [
      ...stages,
      ["report_offer_seen", "Primary report offer"],
      ["report_sample_open", "Preview openers"],
      ["quiz_email_error", "Email errors"],
    ];
    const [before, current, counts, funnel] = await Promise.allSettled([
      traffic({ startDate: "2026-12-05", endDate: "2026-12-18" }),
      traffic(after),
      run({
        dateRanges: [after],
        dimensions: [{ name: "eventName" }],
        metrics: [{ name: "totalUsers" }, { name: "eventCount" }],
        dimensionFilter: {
          filter: {
            fieldName: "eventName",
            inListFilter: {
              values: events.map(([id]) => id),
              caseSensitive: true,
            },
          },
        },
      }),
      post<{ funnelTable: Table }>(
        `https://analyticsdata.googleapis.com/v1alpha/properties/${property}:runFunnelReport`,
        {
          dateRanges: [after],
          funnel: {
            isOpenFunnel: false,
            steps: stages.map(([eventName, name]) => ({
              name,
              filterExpression: { funnelEventFilter: { eventName } },
            })),
          },
        },
        token,
      ),
    ]);
    notes.push(
      "GA4 uses full property days, Dec 5–18 vs Dec 19–Jan 1. Launch day includes hours before rollout. Recent data can still change. New event tracking has no comparable baseline.",
    );
    const show = (n?: number) => (n === undefined ? "Unavailable" : String(n));
    const only = (label: string, value: string) =>
      rows.push([label, "—", value, "—"]);
    for (const [i, label] of ["Users", "Sessions", "Page views"].entries()) {
      const value = (r: typeof before) =>
        r.status === "fulfilled"
          ? number(r.value.rows?.[0]?.metricValues[i]?.value)
          : undefined;
      const a = value(before),
        b = value(current);
      rows.push([
        "GA4 " + label,
        show(a),
        show(b),
        a === undefined || b === undefined ? "—" : (b > a ? "+" : "") + (b - a),
      ]);
    }
    if (counts.status === "fulfilled") {
      const table = counts.value;
      for (const [id, label] of events) {
        const row = table.rows?.find(
          (r) => r.dimensionValues?.[0].value === id,
        );
        const read = (i: number) =>
          show(
            row
              ? number(row.metricValues[i]?.value)
              : restricted(table) || !table.rows?.length
                ? undefined
                : 0,
          );
        only(label + " · users", read(0));
        if (id === "report_sample_open")
          only("Preview opens incl. repeats", read(1));
      }
      notes.push(
        "Event rows count distinct GA4 users independently. An open means expanding a career example, including the extra text under the visible example. Reading visible content alone doesn’t count.",
      );
    } else
      notes.push("Preview opens and other GA4 event counts were unavailable.");
    if (
      [before, current, counts].some(
        (r) => r.status === "fulfilled" && restricted(r.value),
      )
    )
      notes.push(
        "Google flagged possible thresholding, sampling or grouped data. Treat these figures as estimates.",
      );
    const table =
      funnel.status === "fulfilled" ? funnel.value.funnelTable : undefined;
    const dim =
      table?.dimensionHeaders?.findIndex((h) => h.name === "funnelStepName") ??
      -1;
    const metric =
      table?.metricHeaders?.findIndex((h) => h.name === "activeUsers") ?? -1;
    const totals = stages.map(([, name]) =>
      number(
        table?.rows?.find((r) =>
          r.dimensionValues?.[dim]?.value?.endsWith(name),
        )?.metricValues[metric]?.value,
      ),
    );
    let worst = 0,
      where = "";
    if (
      table &&
      !restricted(table) &&
      totals.every((v, i) => v !== undefined && (!i || v <= totals[i - 1]!)) &&
      totals[0]
    ) {
      for (let i = 1; i < totals.length; i++) {
        const start = totals[i - 1]!,
          lost = start - totals[i]!;
        if (!start) break;
        const step = stages[i - 1][1] + " → " + stages[i][1];
        only(
          "Lost · " + step,
          lost + "/" + start + " (" + ((100 * lost) / start).toFixed(1) + "%)",
        );
        if (lost > worst) {
          worst = lost;
          where = step;
        }
      }
      notes.push(
        "Losses use active users following the quiz steps in order, starting with question 1. " +
          (worst
            ? "Largest loss by count was " + where + " (" + worst + " users)."
            : "No measured losses."),
      );
    } else
      notes.push(
        "An ordered GA4 funnel was unavailable or incomplete. Independent event counts cannot establish drop-off rates.",
      );
  } catch {
    console.warn("GA4 connection unavailable");
    notes.push(
      "GA4 was unavailable. Traffic, drop-offs and preview opens could not be verified.",
    );
  }
  return { rows, notes };
}
