// Start the production build locally and pass its base URL as the first argument.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const board = require("../lib/open-roles.json");
const bodies = require("../content/jobs-initial-descriptions.json");
const base = process.argv[2] || "http://127.0.0.1:3000";
async function page(path) {
  const response = await fetch(base + path);
  assert.equal(response.status, 200, path);
  return (await response.text()).split("<script>self.__next_f.push")[0];
}
(async () => {
  const hub = await page("/jobs");
  const paths = new Map();
  for (const job of board.roles) {
    const id = createHash("sha256").update(job.url).digest("hex").slice(0, 24);
    const href = "/jobs/fit/" + id;
    if (!paths.has(job.path))
      paths.set(job.path, await page("/jobs/" + job.path));
    for (const listing of [hub, paths.get(job.path)]) {
      assert.ok(listing.includes('href="' + href + '"'), job.title);
      assert.ok(listing.includes('href="' + job.url + '"'), job.company);
    }
    const fit = await page(href);
    const text = fit.match(
      /<textarea[^>]*id="fit-description"[^>]*>([\s\S]*?)<\/textarea>/,
    )?.[1];
    assert.ok(text, job.title);
    const decoded = text
      .replaceAll("&#x27;", "'")
      .replaceAll("&quot;", '"')
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&");
    assert.equal(decoded === bodies[job.url], true, job.title);
    assert.ok(fit.includes(job.title) && fit.includes(job.company));
  }
  assert.ok(
    (await page("/jobs/fit/removed")).includes("no longer on the board"),
  );
  assert.ok((await page("/")).includes("Does your SLP"));
  console.log(
    "Verified both card links and exact Suite text for " +
      board.roles.length +
      " roles across " +
      paths.size +
      " paths, expired link and standalone Suite.",
  );
})();
