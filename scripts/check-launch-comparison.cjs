// Offline test. Stub Stripe, quiz storage and Resend.
const assert = require("node:assert/strict"),
  ts = require("typescript"),
  fs = require("node:fs");
const keys = new Map(),
  sent = [];
const load = (file, modules = {}) => {
  const out = {};
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  new Function("exports", "require", js)(out, (id) => modules[id] || {});
  return out;
};
const stats = load("lib/launch-comparison.ts");
const { START, CUT, END, DAY } = stats;
const buyer = "fictional@example.org";
const quiz = [START, START + 1, CUT, CUT + DAY].map((ts) => ({
  email: buyer,
  ts: ts * 1000,
}));
const base = {
  email: buyer,
  product: "pivot_report",
  cents: 900,
  refunded: 0,
  created: START,
  paidAt: START + 1,
};
const report = stats.comparison(
  [
    base,
    {
      ...base,
      created: CUT,
      paidAt: CUT + 7 * DAY,
      cents: 2400,
      product: "suite",
      refunded: 400,
    },
    { ...base, created: END, paidAt: END },
  ],
  quiz,
);
assert.deepEqual(report.rows[2].slice(1), ["$9.00", "$20.00", "+$11.00"]);
assert.deepEqual(report.rows[5].slice(1, 3), ["1/1 (100.0%)", "0/1 (0.0%)"]);
assert.equal(stats.comparison([], []).rows[5][1], "—");
Object.assign(process.env, {
  RESEND_API_KEY: "test",
  STRIPE_SECRET_KEY: "sk_live_fixture",
  CRON_SECRET: "test",
  OPS_ALERT_EMAIL: "owner@example.org",
});
const email = load("lib/email.ts", {
  resend: {
    Resend: class {
      emails = {
        send: async (message, options) => {
          sent.push({ message, options });
          return { data: { id: "accepted" } };
        },
      };
    },
  },
});
const db = {
  get: async (k) => keys.get(k),
  set: async (k, v, o) => {
    if (!o.nx || !keys.has(k)) keys.set(k, v);
  },
};
const sale = {
  mode: "payment",
  currency: "usd",
  created: CUT,
  customer_email: buyer,
  livemode: true,
  payment_status: "paid",
  metadata: { product: "pivot_report" },
  amount_total: 900,
  payment_intent: {
    latest_charge: { paid: true, amount_refunded: 0, created: CUT + 1 },
  },
};
const ga = load("lib/launch-analytics.ts");
let blocked = false;
global.fetch = async (url, options) => {
  const body = JSON.parse(options.body);
  if (url.includes("sts.googleapis"))
    return Response.json({ access_token: "short" });
  if (url.includes("iamcredentials"))
    return Response.json({ accessToken: "analytics" });
  if (url.endsWith(":runFunnelReport"))
    return Response.json({
      funnelTable: {
        dimensionHeaders: [{ name: "funnelStepName" }],
        metricHeaders: [{ name: "activeUsers" }],
        rows: body.funnel.steps.map(({ name }, i) => ({
          dimensionValues: [{ value: i + 1 + ". " + name }],
          metricValues: [{ value: String(100 - i * 10) }],
        })),
      },
    });
  if (body.dimensions)
    return Response.json(
      blocked
        ? { metadata: { subjectToThresholding: true }, rows: [] }
        : {
            rows: [
              {
                dimensionValues: [{ value: "report_sample_open" }],
                metricValues: [{ value: "12" }, { value: "19" }],
              },
            ],
          },
    );
  return Response.json({
    rows: [
      { metricValues: [{ value: "250" }, { value: "300" }, { value: "500" }] },
    ],
  });
};
const { GET } = load("app/api/cron/launch-comparison/route.ts", {
  stripe: class {
    checkout = {
      sessions: {
        list: () => [
          sale,
          { ...sale, livemode: false },
          { ...sale, payment_status: "unpaid" },
        ],
      },
    };
  },
  "@/lib/jobs-store": { storage: () => db },
  "@/lib/quiz-log": { completionsBetween: async () => quiz },
  "@/lib/email": email,
  "@/lib/launch-comparison": stats,
  "@/lib/launch-analytics": ga,
});
const req = new Request("https://example.org/", {
  headers: { authorization: "Bearer test", "x-vercel-oidc-token": "fixture" },
});
(async () => {
  assert.equal((await GET(new Request(req.url))).status, 401);
  Date.now = () => CUT * 1000;
  assert.equal((await (await GET(req)).json()).dryRun, true);
  assert.equal(sent.length, 0);
  Date.now = () => (END + 3600) * 1000;
  await GET(req);
  Date.now = () => (END + DAY + 3600) * 1000;
  await GET(req);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message.to, "owner@example.org");
  assert.equal(sent[0].options.idempotencyKey, stats.KEY);
  assert.match(sent[0].message.text, /1\/2 \(50.0%\)/);
  assert.ok(!JSON.stringify(sent).includes(buyer));
  assert.match(sent[0].message.text, /Preview openers · users . — . 12/);
  assert.match(sent[0].message.html, /Preview opens incl. repeats.*19/);
  assert.match(
    sent[0].message.text,
    /Largest loss by count was Question 1 → First answer/,
  );
  blocked = true;
  assert.equal(
    (await ga.analytics(req)).rows.find((r) =>
      r[0].startsWith("Preview openers"),
    )[2],
    "Unavailable",
  );
  global.fetch = async () => {
    throw Error("offline");
  };
  assert.match((await ga.analytics(req)).notes[0], /unavailable/);
  keys.clear();
  Date.now = () => (END + 365 * DAY) * 1000;
  assert.equal((await (await GET(req)).json()).expired, true);
  assert.equal(sent.length, 1);
  console.log(
    "Comparison, time boundaries, attribution, refunds, owner delivery, deduplication and expiry passed.",
  );
})();
