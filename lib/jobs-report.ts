import { campaigns } from "./jobs-draft";
import { QUIZ_PATH_GROUPS } from "./mailerlite";
import { BOARD, storage, type Board } from "./jobs-store";
import { sendJobsReport } from "./email";

type Run = {
  campaign: string;
  added: number;
  removed: number;
  total: number;
  scanned: number;
  unavailable: number;
  unconfirmed: number;
  shortlist: number;
};
export type Report = {
  date: string;
  issues: string[];
  results: string[];
  draftId?: string;
};
const site = "https://app.slptransitions.com/jobs";
const numeric = (value: unknown) =>
  typeof value === "string" && /^\d+$/.test(value);

async function live(path: string, date: string, board?: Board) {
  const res = await fetch(site + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw Error("Page unavailable");
  const html = (await res.text()).split("<script>self.__next_f.push")[0];
  const label = new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const links = new Set(
    [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].map((m) =>
      m[1].replaceAll("&amp;", "&"),
    ),
  );
  const roles =
    board?.roles.filter((j) => !path || path === "/" + j.path) || [];
  return (
    html.includes(label) &&
    roles.every((j) => links.has(j.url)) &&
    (path !== "" ||
      !board ||
      html
        .replace(/<!--.*?-->/g, "")
        .includes("we found " + roles.length + " listings"))
  );
}

async function checkDraft(report: Report, run?: Run) {
  const { date, issues, results } = report;
  const listed = await campaigns("?limit=100");
  const matches = listed.filter(
    (c: { name: string }) =>
      c.name?.startsWith(date) && /job digest/i.test(c.name),
  );
  if (matches.length > 1)
    issues.push("Multiple digests found for this date. Check for duplicates.");
  const id = numeric(run?.campaign) ? run?.campaign : matches[0]?.id;
  if (!numeric(id)) {
    if (run?.campaign === "No new matches" && run.shortlist === 0)
      results.push("No new matches this week. No draft was expected or found.");
    else issues.push("No dated job digest found in MailerLite.");
    return;
  }
  const saved = await campaigns("/" + id);
  if (saved.status !== "draft") {
    issues.push(
      "The MailerLite campaign is no longer a draft. Check its status before taking action.",
    );
    return;
  }
  report.draftId = id;
  if (!saved.name?.startsWith(date) || !/job digest/i.test(saved.name))
    issues.push("Check the draft name and date.");
  const email = saved.emails?.[0];
  if (
    !email?.subject ||
    email.is_designed === false ||
    !(
      email.plain_text?.trim() ||
      email.content?.trim() ||
      email.is_designed === true
    )
  )
    issues.push("Could not confirm the draft subject and body.");
  else results.push("MailerLite saved an unsent draft with content.");
  const filters = saved.filter?.flat() ?? [];
  const groups =
    filters.length === 1 &&
    filters[0]?.operator === "in_any" &&
    filters[0].args?.[0] === "groups"
      ? filters[0].args[1]
      : saved.groups;
  const expected = Object.values(QUIZ_PATH_GROUPS);
  if (
    !Array.isArray(groups) ||
    groups.length !== expected.length ||
    !expected.every((g) => groups.includes(g))
  )
    issues.push(
      "Could not confirm the exact quiz group audience. Review recipients before sending.",
    );
  else results.push("All " + expected.length + " quiz groups confirmed.");
}

export async function inspectJobs(date: string): Promise<Report> {
  const report: Report = { date, issues: [], results: [] };
  const { issues, results } = report;
  let run: Run | undefined, board: Board | undefined;
  try {
    const db = storage();
    run = (await db.get<Run>("jobs:run:" + date)) ?? undefined;
    board = (await db.get<Board>(BOARD)) ?? undefined;
  } catch {
    issues.push("Job history could not be read.");
  }
  if (!run) issues.push("No completed Monday run was recorded.");
  else {
    results.push(
      run.scanned +
        " openings scanned. " +
        run.added +
        " added, " +
        run.removed +
        " removed, " +
        run.total +
        " on the board.",
    );
    if (run.unavailable || run.unconfirmed)
      results.push(
        run.unavailable +
          " employer requests failed. " +
          run.unconfirmed +
          " missing listings remained unconfirmed.",
      );
  }
  if (board?.generated !== date || (run && board.roles.length !== run.total))
    issues.push("The stored board date or count could not be confirmed.");
  const paths = ["", ...new Set((board?.roles ?? []).map((j) => "/" + j.path))];
  await Promise.all([
    Promise.all(
      paths.map(
        async (path) => await live(path, date, board).catch(() => false),
      ),
    ).then((ok) => {
      const failed = paths.filter((_, i) => !ok[i]);
      if (failed.length)
        issues.push(
          "Could not verify today’s date and listings on " +
            failed.map((p) => "/jobs" + p).join(", ") +
            ".",
        );
      else if (board)
        results.push(
          "Verified the live board and " +
            (paths.length - 1) +
            " career pages against the saved listings.",
        );
      else results.push("The public board shows today’s date.");
    }),
    checkDraft(report, run).catch(() => {
      issues.push("Could not verify the campaign in MailerLite.");
    }),
  ]);
  return report;
}

export async function verifyJobs(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret)
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const date = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const monday = new Date(date + "T12:00:00Z").getUTCDay() === 1;
  const key = "jobs:verification:" + date;
  let report: Report | undefined;
  try {
    const db = storage();
    if (monday && (await db.get(key + ":sent")))
      return Response.json({ skipped: "Already emailed" });
    if (monday) report = (await db.get<Report>(key)) ?? undefined;
  } catch {
    /* Report storage outages too. */
  }
  report ??= await inspectJobs(date);
  if (!monday) {
    console.log("Jobs report rehearsal", report);
    return Response.json({ dryRun: true, report });
  }
  // Freeze the payload for retries. Resend also deduplicates on the Pacific date.
  try {
    await storage().set(key, report, { ex: 86400, nx: true });
  } catch {}
  const id = await sendJobsReport(report);
  try {
    await storage().set(key + ":sent", id, { ex: 7 * 86400 });
  } catch {}
  return Response.json({ accepted: true, issues: report.issues.length });
}
