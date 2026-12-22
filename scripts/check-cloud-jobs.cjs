// Offline rehearsal. No credentials, network access or external writes.
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  ts = require("typescript"),
  path = require("node:path");
const root = path.resolve(__dirname, "../lib");
const cache = {};
const keys = new Map();
const db = {
  get: async (k) => keys.get(k),
  set: async (k, v, o) => {
    if (o?.nx && keys.has(k)) return null;
    keys.set(k, v);
    return "OK";
  },
  smembers: async (k) => keys.get(k) || [],
  sadd: async (k, ...v) => keys.set(k, v),
};
const job = {
  url: "https://jobs.ashbyhq.com/example/1",
  title: "Trainer",
  company: "Example",
  path: "clinical-educator",
  remote: true,
  location: "Remote US",
  fit: "Teach staff",
  pay: "Pay not listed",
  caveat: "Some travel",
};
const original = JSON.parse(
  fs.readFileSync(path.join(root, "open-roles.json")),
);
const drafts = [];
const ownerMail = [];
function load(id) {
  if (id === "node:crypto") return require(id);
  if (id === "resend")
    return {
      Resend: class {
        emails = {
          send: async (message, opts) => {
            ownerMail.push({ message, opts });
            return { data: { id: "receipt" } };
          },
        };
      },
    };
  if (id.startsWith("@/lib/")) return {};
  if (id.endsWith(".json")) return require(path.resolve(root, id));
  if (id === "@upstash/redis")
    return {
      Redis: class {
        constructor() {
          return db;
        }
      },
    };
  if (id === "./open-roles")
    return {
      ROLES: original.roles,
      GENERATED: original.generated,
      PREFER_ON_SAME_DATE: original.preferOnSameDate,
      PATH_LIST: original.paths,
    };
  if (id === "./jobs-review") return { review: async () => [job] };
  if (cache[id]) return cache[id];
  const file = path.resolve(root, id + ".ts");
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const out = (cache[id] = {});
  new Function("exports", "require", js)(out, load);
  return out;
}
const scanner = load("./jobs-scan");
scanner.scan = async () => ({
  active: new Set([job.url]),
  closed: new Set([scanner.identity(original.roles[0].url)]),
  failures: 1,
  missing: [],
  descriptions: new Map([
    [scanner.identity(job.url), "Test employer description"],
  ]),
  candidates: [job],
});
const { jobs } = load("./jobs-run");
const DateClass = Date;
let stamp = "2026-12-21T16:30:00Z";
global.Date = class extends DateClass {
  constructor(...args) {
    super(...(args.length ? args : [stamp]));
  }
};
Object.assign(process.env, {
  CRON_SECRET: "example",
  KV_REST_API_URL: "example",
  KV_REST_API_TOKEN: "example",
});
global.fetch = async (url, init) => {
  const base = "https://connect.mailerlite.com/api/campaigns";
  assert.ok([base, base + "?limit=100", base + "/123"].includes(url));
  if (init.method === "POST") {
    assert.equal(url, base);
    const d = JSON.parse(init.body);
    assert.equal(d.groups.length, 11);
    assert.ok(d.emails[0].content.includes("{$unsubscribe}"));
    drafts.push({ ...d, id: "123", status: "draft" });
  }
  return Response.json({ data: url.includes("?") ? drafts : drafts[0] });
};
const req = new Request("https://example.org", {
  headers: { authorization: "Bearer example" },
});
(async () => {
  assert.equal((await jobs(new Request("https://example.org"))).status, 401);
  await Promise.all([jobs(req), jobs(req)]);
  assert.equal(drafts.length, 1);
  assert.equal(keys.get("jobs:public:v1").roles.length, original.roles.length);
  const { currentBoard } = load("./jobs-store");
  assert.deepEqual(
    (await currentBoard()).roles.map(({ url }) => url),
    (original.preferOnSameDate ? original : keys.get("jobs:public:v1")).roles.map(({ url }) => url),
  );
  assert.ok((await currentBoard(true)).roles.some(({ url }) => url === job.url));
  assert.equal(
    keys.get(load("./jobs-store").postingKey(job.url)).text,
    "Test employer description",
  );
  assert.equal(
    keys.get("jobs:public:v1").roles.find((r) => r.url === job.url).fit,
    job.fit,
  );
  assert.ok(keys.get("jobs:public:v1").roles.some((j) => j.url === job.url));
  assert.ok(
    !keys
      .get("jobs:public:v1")
      .roles.some((j) => j.url === original.roles[0].url),
  );
  keys.delete("jobs:run:2026-12-21");
  keys.delete("jobs:run:2026-12-21:lock");
  keys.delete("jobs:emailed");
  await jobs(req, true);
  assert.equal(drafts.length, 1);
  stamp = "2027-06-07T15:30:00Z";
  await jobs(req);
  assert.equal(drafts.length, 1);
  assert.ok(keys.has("jobs:run:2027-06-07"));
  stamp = "2027-06-08T15:30:00Z";
  assert.equal((await (await jobs(req)).json()).dryRun, true);
  assert.equal(drafts.length, 1);
  const { verifyJobs, inspectJobs } = load("./jobs-report");
  process.env.RESEND_API_KEY = "example";
  process.env.OPS_ALERT_EMAIL = "owner@example.org";
  const api = global.fetch;
  const board = keys.get("jobs:public:v1");
  const html = board.roles
    .map((j) => '<a href="' + j.url + '">Apply</a>')
    .join("");
  global.fetch = async (url, init) =>
    url.startsWith("https://app.slptransitions.com/jobs")
      ? new Response("December 21, 2026 we found " + board.roles.length + " listings " + html)
      : api(url, init);
  assert.equal(
    (await verifyJobs(new Request("https://example.org"))).status,
    401,
  );
  assert.equal((await (await verifyJobs(req)).json()).dryRun, true);
  assert.equal(ownerMail.length, 0);
  stamp = "2026-12-21T20:15:00Z";
  board.generated = "2026-12-21";
  const d = drafts[0];
  d.filter = [[{ operator: "in_any", args: ["groups", d.groups] }]];
  delete d.groups;
  await verifyJobs(req);
  await verifyJobs(req);
  assert.equal(ownerMail.length, 1);
  assert.equal(ownerMail[0].message.to, "owner@example.org");
  assert.match(ownerMail[0].message.subject, /Draft ready/);
  assert.match(ownerMail[0].message.html, /campaign=123&amp;step=details/);
  assert.match(ownerMail[0].opts.idempotencyKey, /2026-12-21/);
  d.filter[0][0].args[1].pop();
  assert.ok(
    (await inspectJobs(board.generated)).issues.some((s) =>
      s.includes("audience"),
    ),
  );
  drafts.pop();
  assert.ok(
    (await inspectJobs(board.generated)).issues.some((s) =>
      s.includes("MailerLite"),
    ),
  );
  keys.set("jobs:run:" + board.generated, {
    ...keys.get("jobs:run:2027-06-07"),
    total: board.roles.length,
  });
  const empty = await inspectJobs(board.generated);
  assert.deepEqual(empty.issues, []);
  assert.ok(empty.results.some((s) => s.includes("No new matches")));
  keys.delete("jobs:run:" + board.generated);
  global.fetch = async () => {
    throw Error("Unavailable");
  };
  assert.ok((await inspectJobs(board.generated)).issues.length >= 3);
  console.log("Cloud jobs and owner verification rehearsal passed");
})();
