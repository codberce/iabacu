// @vitest-environment node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

test("exports a reproducible, checksummed snapshot with link-only platform references", () => {
  const dir = mkdtempSync(join(tmpdir(), "iabacu-open-"));
  const run = () => execFileSync(process.execPath, ["scripts/export-open-dataset.mjs", "--deterministic", `--out=${dir}`], {
    env: { ...process.env, SOURCE_DATE_EPOCH: "1783468800" },
  });
  const read = (file) => readFileSync(join(dir, file), "utf8");
  const rows = (file) => read(file).trimEnd().split("\n").map((line) => JSON.parse(line));
  try {
    run();
    const manifest = JSON.parse(read("manifest.json"));
    const files = ["exams.ndjson", "exercises.ndjson", "mcp-catalog.json"];
    expect(readdirSync(dir).sort()).toEqual([...files, "manifest.json"].sort());
    expect(manifest).toMatchObject({
      schemaVersion: "1.0.0", generatedAt: new Date(1783468800000).toISOString(),
      checksumAlgorithm: "SHA-256",
      rights: {
        codeLicense: "MIT", educationalDocuments: expect.stringContaining("not relicensed under MIT"),
        platforms: expect.stringMatching(/link-only/i),
      },
    });
    for (const file of files) {
      expect(manifest.checksums[file]).toBe(createHash("sha256").update(read(file)).digest("hex"));
    }

    const exams = rows("exams.ndjson");
    const exercises = rows("exercises.ndjson");
    const ids = new Set(exams.map((exam) => exam.id));
    expect(ids.size).toBeGreaterThanOrEqual(8557);
    expect(ids.has("archive-matematica-149")).toBe(false);
    expect(ids.has("archive-matematica-153")).toBe(false);
    expect(ids.has("bac-2022-special-sesiunea-speciala")).toBe(true);
    expect(ids.has("bac-2022-autumn-sesiunea-august")).toBe(true);
    expect(ids.has("archive-informatica-1242")).toBe(false);
    expect(ids.has("archive-informatica-1244")).toBe(false);
    expect(ids.has("informatica-2025-final-sesiunea-iunie-iulie")).toBe(true);
    expect(ids.has("informatica-2025-reserve-rezerva-iunie-iulie")).toBe(true);
    expect(ids.size).toBe(exams.length);
    expect(ids.has("archive-logica-872")).toBe(false);
    expect(exercises).toEqual(JSON.parse(readFileSync("src/data/exercise-graph.json", "utf8")));
    expect(exercises.every((node) => ids.has(node.examId) && node.uri.endsWith(`#${node.itemKey}`))).toBe(true);
    const links = exams.filter((exam) => exam.platform);
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((exam) => exam.platform.url === exam.sourceUrl && !exam.examPdfPath && !exam.exerciseCount)).toBe(true);
    expect(manifest.counts).toEqual({ exams: exams.length, exercises: exercises.length, platformLinks: links.length });

    const catalog = JSON.parse(read("mcp-catalog.json"));
    expect(catalog.rights).toEqual(manifest.rights);
    expect(catalog.resourceTemplates.map((entry) => entry.uriTemplate)).toEqual([
      "iabacu://exam/{id}", "iabacu://exam/{id}#{itemKey}",
    ]);
    expect(catalog.tools.map((tool) => new URL(tool.endpoint).pathname)).toEqual([
      "/api/v1/archive", "/api/v1/exams/%7Bid%7D",
    ]);
    expect(catalog.tools.every((t) => t.method === "GET" && t.annotations.readOnlyHint)).toBe(true);
    run();
    expect(JSON.parse(read("manifest.json"))).toEqual(manifest);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 20_000);
