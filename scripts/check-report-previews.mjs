// Run with Node 24 and the URL of a running build. No form submissions.
import assert from "node:assert/strict";
import samples from "../lib/report-excerpts.json" with { type: "json" };
import { PATHS } from "../lib/quiz.ts";
const base = process.argv[2] || "http://127.0.0.1:3000";
const slugs = Object.keys(PATHS);
assert.deepEqual(Object.keys(samples).sort(), [...slugs].sort());
assert.equal(
  new Set(Object.values(samples).map((s) => s.action)).size,
  slugs.length,
);
assert.equal(
  new Set(Object.values(samples).map((s) => s.message)).size,
  slugs.length,
);
async function read(route) {
  const res = await fetch(base + route);
  assert.equal(res.status, 200, route);
  return (await res.text())
    .split("<script>self.__next_f.push")[0]
    .replace(/<!--.*?-->|<[^>]+>/g, "")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
}
for (const slug of slugs) {
  const { action, message } = samples[slug];
  for (const route of ["/quiz?path=", "/quiz/embed?path="]) {
    const page = await read(route + slug);
    assert.ok(page.includes(PATHS[slug].label), slug);
    assert.ok(page.includes(action) && page.includes(message), route + slug);
    assert.ok(page.includes("Get my 30-day plan · $9"), route + slug);
    assert.equal(
      Object.values(samples).filter((s) => page.includes(s.message)).length,
      1,
    );
  }
}
assert.ok(!(await read("/quiz")).includes("Week 1 example"));
assert.ok(!(await read("/")).includes("About 3 minutes"));
assert.ok((await read("/products")).includes("Career tools"));
console.log(
  "Verified all " +
    slugs.length +
    " matches, standalone and embedded previews, offer prices and landing pages.",
);
