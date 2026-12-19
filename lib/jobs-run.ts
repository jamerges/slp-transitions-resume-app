import { BOARD, currentBoard, postingKey, storage } from "./jobs-store";
import { identity, scan } from "./jobs-scan";
import { review, type Picked } from "./jobs-review";
import { campaigns, draft } from "./jobs-draft";
import history from "../content/job-digest-seen.json";
import type { Role } from "./open-roles";

const zone = "America/Los_Angeles";
const dateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: zone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: zone,
  hourCycle: "h23",
  hour: "2-digit",
});

export function select(picks: Picked[], seen: Set<string>) {
  const fresh = picks.filter((j) => !seen.has(identity(j.url)));
  const companies = new Set<string>();
  const first = fresh.filter((j) => {
    if (companies.has(j.company)) return false;
    companies.add(j.company);
    return true;
  });
  return first
    .concat(fresh.filter((j) => !first.includes(j) && j.path !== "sales-bd"))
    .slice(0, 6);
}

export async function jobs(req: Request, retry = false) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret)
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const now = new Date();
  const date = dateFormat.format(now);
  const monday = new Date(date + "T12:00:00Z").getUTCDay() === 1;
  // Dashboard Run outside Monday is a read-only rehearsal.
  if (monday && !retry && Number(clock.format(now)) !== 8)
    return Response.json({ skipped: "Pacific time" });
  const week = "jobs:run:" + date;
  const db = storage();
  if (
    monday &&
    ((await db.get(week)) ||
      !(await db.set(week + ":lock", 1, { nx: true, ex: 600 })))
  )
    return Response.json({ skipped: "Already running or completed" });
  const previous = await currentBoard(true);
  const result = await scan(previous.roles, date);
  const seen = new Set([
    ...Object.keys(history).map(identity),
    ...(await db.smembers<string[]>("jobs:emailed")),
  ]);
  const existing = new Map<string, Role>(
    previous.roles.map(({ fitId, ...j }) => [identity(j.url), j]),
  );
  const pending = result.candidates.filter(
    (j) => !existing.has(identity(j.url)) || !seen.has(identity(j.url)),
  );
  const matches = await review(pending, date);
  const fresh = select(matches, seen);
  const removed = previous.roles.filter((j) =>
    result.closed.has(identity(j.url)),
  );
  if (removed.length > previous.roles.length * 0.6)
    throw Error("Unexpected drop in job coverage");
  const board = new Map(existing);
  for (const j of removed) board.delete(identity(j.url));
  for (const match of matches) {
    if (!board.has(identity(match.url))) board.set(identity(match.url), match);
  }
  const roles: Role[] = [...board.values()];
  const stats = {
    date,
    scanned: result.active.size,
    unavailable: result.failures,
    unconfirmed: result.missing.length,
    added: roles.length + removed.length - existing.size,
    removed: removed.length,
    total: roles.length,
    shortlist: fresh.length,
  };
  if (!roles.length) throw Error("Empty board");
  if (monday) {
    // Only publish the new cards after their employer text is available.
    // Keep full descriptions out of board payloads and retain cached copies on feed outages.
    await Promise.all(
      roles.map(async (role) => {
        const text = result.descriptions.get(identity(role.url));
        if (text)
          await db.set(postingKey(role.url), { text }, { ex: 60 * 86400 });
      }),
    );
    await db.set(BOARD, { generated: date, roles });
  }
  // A MailerLite outage must not prevent the board update.
  const list = await campaigns("?limit=100");
  if (!Array.isArray(list)) throw Error("Cannot verify existing campaigns");
  const prior = list.find(
    (c) => c.name?.startsWith(date) && /job digest/i.test(c.name),
  );
  if (!monday) {
    if (fresh.length) draft(date, fresh);
    console.log("Jobs rehearsal", stats, "MailerLite readable", list.length);
    return Response.json({ ...stats, dryRun: true });
  }
  let campaign = prior?.id;
  if (!prior && fresh.length) {
    const content = draft(date, fresh);
    await db.set(
      week + ":pending",
      fresh.map((j) => identity(j.url)),
      { ex: 86400 },
    );
    const created = await campaigns("", content);
    if (!/^\d+$/.test(created.id) || created.status !== "draft")
      throw Error("Draft not confirmed");
    campaign = created.id;
  }
  if (campaign) {
    const saved = await campaigns("/" + campaign);
    if (!prior && (saved.status !== "draft" || !saved.emails?.[0]?.subject))
      throw Error("Draft verification failed");
    const included = await db.get<string[]>(week + ":pending");
    if (included?.length)
      await db.sadd("jobs:emailed", included[0], ...included.slice(1));
  }
  const summary = { ...stats, campaign: campaign || "No new matches" };
  await db.set(week, summary, { ex: 86400 * 90 });
  console.log("Monday jobs", summary);
  return Response.json(summary);
}
