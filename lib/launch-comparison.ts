// Noon Pacific, immediately after the December rollout. All dates are PST.
export const DAY = 86400;
export const CUT = Date.parse("2026-12-19T12:00:00-08:00") / 1000;
export const START = CUT - 14 * DAY;
export const END = CUT + 14 * DAY;
export const KEY = "launch-comparison-2027-01-02";

export type Order = {
  product: "pivot_report" | "ground" | "suite";
  created: number;
  paidAt?: number;
  cents: number;
  refunded: number;
  email: string;
};
type Quiz = { email: string; ts: number };
const money = (cents: number) => "$" + (cents / 100).toFixed(2);
const signed = (n: number, format = (v: number) => String(v)) =>
  (n < 0 ? "−" : n > 0 ? "+" : "") + format(Math.abs(n));
const pct = (n: number) => n.toFixed(1) + "%";
const ratio = (n: number, d: number) => (d ? (100 * n) / d : null);
const rate = (n: number, d: number) =>
  d ? n + "/" + d + " (" + pct((100 * n) / d) + ")" : "—";

export function summarize(start: number, orders: Order[], quiz: Quiz[]) {
  const until = start + 14 * DAY;
  const checkouts = orders.filter(
    (o) => o.created >= start && o.created < until,
  );
  const paid = orders.filter(
    (o) => o.paidAt !== undefined && o.paidAt >= start && o.paidAt < until,
  );
  const people = new Map<string, number>();
  for (const q of quiz) {
    const at = q.ts / 1000;
    if (at >= start && at < until)
      people.set(q.email, Math.min(people.get(q.email) ?? Infinity, at));
  }
  // Only the first week of each cohort has a full seven days of follow-up.
  const cohort = [...people].filter(([, at]) => at < start + 7 * DAY);
  const buyers = (reportOnly: boolean) =>
    cohort.filter(([email, at]) =>
      paid.some(
        (o) =>
          o.email === email &&
          o.paidAt! >= at &&
          o.paidAt! < at + 7 * DAY &&
          (!reportOnly || o.product === "pivot_report"),
      ),
    ).length;
  const gross = paid.reduce((sum, o) => sum + o.cents, 0);
  const refunds = paid.reduce((sum, o) => sum + o.refunded, 0);
  const products = (["pivot_report", "suite", "ground"] as const).map(
    (product) => {
      const sales = paid.filter((o) => o.product === product);
      const starts = checkouts.filter((o) => o.product === product);
      return {
        count: sales.length,
        gross: sales.reduce((sum, o) => sum + o.cents, 0),
        starts: starts.length,
        converted: starts.filter(
          (o) => o.paidAt !== undefined && o.paidAt < until,
        ).length,
      };
    },
  );
  return {
    gross,
    refunds,
    net: gross - refunds,
    count: paid.length,
    products,
    people: people.size,
    cohort: cohort.length,
    reportBuyers: buyers(true),
    buyers: buyers(false),
    starts: checkouts.length,
    converted: checkouts.filter(
      (o) => o.paidAt !== undefined && o.paidAt < until,
    ).length,
  };
}

export function comparison(orders: Order[], quiz: Quiz[]) {
  const a = summarize(START, orders, quiz),
    b = summarize(CUT, orders, quiz);
  const rows: string[][] = [];
  function add(
    label: string,
    x: number,
    y: number,
    fmt = (v: number) => String(v),
  ) {
    rows.push([label, fmt(x), fmt(y), signed(y - x, fmt)]);
  }
  function conversion(
    label: string,
    x: number,
    dx: number,
    y: number,
    dy: number,
  ) {
    const p = ratio(x, dx),
      q = ratio(y, dy);
    rows.push([
      label,
      rate(x, dx),
      rate(y, dy),
      p === null || q === null
        ? "—"
        : signed(q - p, (v) => v.toFixed(1)) + " pp",
    ]);
  }
  add("Gross sales", a.gross, b.gross, money);
  add("Refunds on these orders", a.refunds, b.refunds, money);
  add("After refunds, before fees", a.net, b.net, money);
  add("Paid orders", a.count, b.count);
  add("Quiz takers", a.people, b.people);
  conversion(
    "Quiz to Pivot Report in 7 days",
    a.reportBuyers,
    a.cohort,
    b.reportBuyers,
    b.cohort,
  );
  conversion(
    "Quiz to any purchase in 7 days",
    a.buyers,
    a.cohort,
    b.buyers,
    b.cohort,
  );
  add("Checkout sessions", a.starts, b.starts);
  conversion("Checkout to paid", a.converted, a.starts, b.converted, b.starts);
  for (const [i, name] of [
    "Pivot Report",
    "Career Pivot Suite",
    "Ground kit",
  ].entries()) {
    const x = a.products[i],
      y = b.products[i];
    add(name + " orders", x.count, y.count);
    add(name + " gross", x.gross, y.gross, money);
    conversion(
      name + " checkout to paid",
      x.converted,
      x.starts,
      y.converted,
      y.starts,
    );
  }
  const delta = b.net - a.net;
  const summary =
    delta === 0
      ? "Revenue after refunds was unchanged at " + money(b.net) + "."
      : "Revenue after refunds " +
        (delta > 0 ? "rose" : "fell") +
        " by " +
        money(Math.abs(delta)) +
        ", from " +
        money(a.net) +
        " to " +
        money(b.net) +
        ".";
  const caution =
    Math.min(a.products[0].count, b.products[0].count) < 10
      ? "Pivot Report volume is low. Keep the $9 price steady and collect more orders before judging the previews."
      : "Compare report offer views, sample opens and checkout redirects in GA4 before changing price.";
  return { summary, rows, caution, analyticsNotes: [] as string[] };
}
