import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const origin = process.argv[2] ?? "http://localhost:3000";
const request = (path, options) =>
  fetch(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(10_000), ...options });

const exam = "/exam/archive-logica-143";
for (const suffix of ["", "/barem"]) {
  const missing = await request(`/exam/not-a-real-exam${suffix}`);
  assert.equal(missing.status, 404, `Unknown exam${suffix} must return HTTP 404 before rendering`);
  await missing.body?.cancel();

  const document = await request(exam + suffix);
  assert.equal(document.status, 200, `Published exam${suffix} must remain accessible`);
  assert.match(document.headers.get("cache-control") ?? "", /\bs-maxage=/);
  assert.equal(document.headers.has("x-clerk-auth-status"), false);
  await document.body?.cancel();
}

// Distinct documents remain independently indexable. A combined PDF or
// platform task has two usable workspaces but only one preferred search URL.
const canonicalHost = "https://www.iabacu.ro";
const combined = "/exam/olimpiada-12-locala-2013-vaslui-clasa-12-clasa-a-xii-a-6b0890fc";
const platform = "/exam/olimpiada-informatica-judeteana-2004-11-54";
for (const [path, canonical] of [
  [exam, exam],
  [exam + "/barem", exam + "/barem"],
  [combined, combined],
  [combined + "/barem", combined],
  [platform + "/barem", platform],
]) {
  const page = await request(path, { headers: { "User-Agent": "Googlebot" } });
  assert.equal(page.status, 200, path);
  assert.doesNotMatch(page.headers.get("x-robots-tag") ?? "", /\bnoindex\b/i, path);
  const html = await page.text();
  const robots = [...html.matchAll(/<meta\b[^>]*name="(?:robots|googlebot)"[^>]*>/gi)].map(([tag]) => tag);
  assert.ok(robots.some((tag) => /content="index, follow/.test(tag)), path);
  assert.ok(robots.every((tag) => !/\bnoindex\b/i.test(tag)), path);
  const canonicals = [...html.matchAll(/<link\b[^>]*rel="canonical"[^>]*href="([^"]*)"[^>]*>/gi)].map((match) => match[1]);
  assert.deepEqual(canonicals, [canonicalHost + canonical], path);
}

const oldPath = `${exam}/barem?from=%2Flogica&learningWorkspace=private-id`;
const legacy = await request(oldPath);
assert.equal(legacy.status, 307);
assert.equal(legacy.headers.get("cache-control"), "private, no-store");
const destination = new URL(legacy.headers.get("location"));
assert.equal(destination.pathname, `${exam}/barem`);
assert.equal(destination.search, "");
assert.equal(new URLSearchParams(destination.hash.slice(1)).get("learningWorkspace"), "private-id");

// Browser fetches carry Fetch Metadata. A plain Flight request without
// a router-state tree uses Next's empty cache-busting query value.
const flight = await request(`${oldPath}&_rsc`, {
  headers: { RSC: "1", "Sec-Fetch-Dest": "empty" },
});
assert.equal(flight.status, 200);
assert.equal(flight.headers.get("cache-control"), "private, no-store");
assert.match(flight.headers.get("content-type") ?? "", /^text\/html/);
assert.equal(flight.headers.get("location"), null);
assert.equal(await flight.text(), "");

const { routes } = JSON.parse(await readFile(".next/prerender-manifest.json", "utf8"));
for (const path of [
  "/sitemap.xml",
  "/sitemaps/core.xml",
  "/sitemaps/bac.xml",
  "/sitemaps/evaluare-nationala.xml",
  "/sitemaps/olimpiade.xml",
]) {
  assert.equal(routes[path]?.initialRevalidateSeconds, false, `${path} must be prerendered`);
}
console.log("Public exam routes, private legacy navigation and static sitemaps passed.");
