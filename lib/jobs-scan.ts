import feeds from "./job-feeds.json";
import tenants from "../content/workday-feeds.json";
import excluded from "./jobs-excluded.json";
import type { Role } from "./open-roles";

export type Posting = Pick<Role, "company" | "title" | "location" | "url"> & {
  text: string;
};
export function identity(url: string) {
  const { hostname, pathname } = new URL(url);
  return (
    hostname +
    (hostname.endsWith(".myworkdayjobs.com")
      ? "/" + pathname.split("_").pop()
      : pathname.replace(/\/$/, ""))
  );
}

async function request(url: string, body?: object) {
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(6500),
    redirect: "error",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw Error(String(res.status));
  return res.json();
}

export async function pool<T>(
  items: T[],
  count: number,
  run: (item: T) => Promise<void>,
) {
  let i = 0;
  await Promise.all(
    Array.from({ length: count }, async () => {
      while (i < items.length) await run(items[i++]);
    }),
  );
}

const interesting =
  /client success|customer success|onboarding|implementation|care (navigator|coordinator)|patient (advocate|navigator)|clinical (educat|trainer|liaison|review|research|informatic)|utilization review|curriculum|trainer|instructional design|training specialist|education specialist|learning designer|content specialist|solutions consultant|customer (support|education)|product support|accessibility|family engagement|client support|program coordinator|research coordinator|school success|member support|speech.*content|AAC |customer advocate|project coordinator|clinical specialist|healthcare data analyst/i;
const reject =
  /\b(sr|senior|principal|lead|director|vp|chief|head|supervisor|staff engineer|nurse|rn|lcsw|physician|psychologist|therapist|developer|engineer|iii|iv)\b/i;
const boards = [
  ...tenants,
  {
    company: "Tobii Dynavox",
    tenant: "us",
    wd: "wd103",
    site: "tobii_dynavox",
  },
];
const clean = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|\s+/g, " ")
    .trim();

export async function scan(prior: Role[], today: string) {
  const active = new Set<string>(),
    closed = new Set<string>(),
    healthy = new Set<string>();
  const descriptions = new Map<string, string>();
  const candidates = new Map<string, Posting>();
  const ignored = new Set(excluded.map(identity));
  let failures = 0;
  function add(j: Posting) {
    if (!j.url?.startsWith("https://") || !j.title) return;
    const u = new URL(j.url);
    if (
      !/^(jobs\.ashbyhq\.com|jobs\.lever\.co|(?:job-)?boards\.greenhouse\.io|[\w.-]+\.myworkdayjobs\.com|[\w.-]+\.recruitee\.com|apply\.workable\.com)$/.test(
        u.hostname,
      )
    )
      return;
    const k = identity(j.url);
    active.add(k);
    if (j.text.length >= 300) descriptions.set(k, j.text);
    if (ignored.has(k) || !interesting.test(j.title) || reject.test(j.title))
      return;
    // Reject hard experience gates independently of the model's decision.
    if (
      /\b(?:[5-9]|\d{2})\+? years?\b|\b\d(?:[-–]\d)?\+? years? (?:of )?(?:experience )?(?:in |with )?[^.]{0,80}\b(?:saas|software implementation|quota|b2b sales|account management|customer success management)\b/i.test(
        j.text,
      )
    )
      return;
    if (j.text.length >= 300) candidates.set(k, j);
  }
  await pool(Object.entries(feeds), 10, async ([company, api]) => {
    try {
      const data = await request(
        api + (api.includes("greenhouse.io") ? "?content=true" : ""),
      );
      const rows = Array.isArray(data)
        ? data
        : (data.jobs ?? data.offers ?? data.content);
      if (!Array.isArray(rows) || !rows.length) throw Error("Empty feed");
      for (const j of rows) {
        if (j.isListed === false) continue;
        const location =
          j.location?.name ??
          j.location ??
          j.categories?.location ??
          j.city ??
          "";
        const text = clean(
          [
            j.descriptionPlain ||
              j.descriptionPlaintext ||
              j.description ||
              j.content,
            j.requirements,
            j.additionalPlain,
            ...(j.lists || []).map((l: { text?: string; content?: string }) =>
              [l.text, l.content].join(" "),
            ),
            j.salaryRange?.text,
            j.workplaceType,
          ]
            .filter(Boolean)
            .join(" "),
        );
        add({
          company,
          title: j.title || j.text || j.name,
          location: String(location),
          url:
            j.jobUrl || j.absolute_url || j.hostedUrl || j.careers_url || j.url,
          text,
        });
      }
      if (rows.length > 1) healthy.add(company);
    } catch {
      failures++;
    }
  });

  // Check individual Workday requisitions even when search is unavailable.
  const queue = new Map<
    string,
    { company: string; url: string; api: string }
  >();
  const searches = boards.map(async (b) => {
    const origin = "https://" + b.tenant + "." + b.wd + ".myworkdayjobs.com";
    const base = origin + "/wday/cxs/" + b.tenant + "/" + b.site;
    for (const role of prior) {
      if (role.company !== b.company) continue;
      const path = new URL(role.url).pathname.split("/job/")[1];
      if (path)
        queue.set(identity(role.url), {
          company: b.company,
          url: role.url,
          api: base + "/job/" + path,
        });
    }
    const queries =
      b.tenant === "us"
        ? ["Solutions Consultant", "AAC Content"]
        : [
            "customer success",
            "implementation",
            "clinical education",
            "instructional design",
            "utilization review",
            "clinical research",
            "clinical informatics",
            "program coordinator",
            "learning",
          ];
    const until = Date.now() + 30000;
    for (const searchText of queries) {
      if (Date.now() > until) break;
      try {
        const data = await request(base + "/jobs", {
          appliedFacets: {},
          limit: 20,
          offset: 0,
          searchText,
        });
        for (const row of data.jobPostings) {
          if (
            !row.externalPath?.startsWith("/job/") ||
            !interesting.test(row.title) ||
            reject.test(row.title)
          )
            continue;
          const url =
            origin +
            (b.tenant === "us" ? "/Tobii_Dynavox" : "/en-US/" + b.site) +
            row.externalPath;
          if (!ignored.has(identity(url)))
            queue.set(identity(url), {
              company: b.company,
              url,
              api: base + row.externalPath,
            });
        }
      } catch {
        failures++;
        break;
      }
    }
  });
  await Promise.all(searches);
  const old = new Set(prior.map((r) => identity(r.url)));
  const entries = [...queue.entries()].sort(
    ([a], [b]) => Number(old.has(b)) - Number(old.has(a)),
  );
  await pool(entries.slice(0, old.size + 50), 12, async ([k, j]) => {
    try {
      const row = (await request(j.api)).jobPostingInfo;
      if (row?.endDate && row.endDate.slice(0, 10) < today) {
        closed.add(k);
        return;
      }
      if (!row?.title || !row.jobDescription) throw Error("Incomplete");
      add({
        company: j.company,
        url: j.url,
        title: row.title,
        location: [row.location, ...(row.additionalLocations || [])].join(", "),
        text: clean(row.jobDescription),
      });
    } catch (e) {
      if (e instanceof Error && ["404", "410"].includes(e.message))
        closed.add(k);
      else failures++;
    }
  });
  const missing: string[] = [];
  await pool(prior, 8, async (j) => {
    const k = identity(j.url);
    if (active.has(k) || !healthy.has(j.company)) return;
    try {
      const r = await fetch(j.url, {
        signal: AbortSignal.timeout(6000),
        redirect: "manual",
        cache: "no-store",
      });
      if ([404, 410].includes(r.status)) closed.add(k);
      else if (
        r.ok &&
        /job is no longer available|position has been filled|no longer accepting applications|job has expired/i.test(
          clean(await r.text()),
        )
      )
        closed.add(k);
      else missing.push(k);
    } catch {
      failures++;
    }
  });
  if (healthy.size < 10 || active.size < 100)
    throw Error("Insufficient employer coverage");
  return {
    active,
    closed,
    missing,
    failures,
    healthy: healthy.size,
    descriptions,
    candidates: [...candidates.values()],
  };
}
