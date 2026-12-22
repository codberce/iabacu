import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { require as requireTs } from "tsx/cjs/api";

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: {
    out: { type: "string", default: ".cache/open-dataset" },
    deterministic: { type: "boolean", default: true },
  },
  allowNegative: true,
});
const { GET } = requireTs("../src/app/api/v1/archive/route.ts", import.meta.url);
const { siteUrl, siteContentUpdatedAt } = requireTs("../src/lib/seo.ts", import.meta.url);
const { examCategorySchema, sessionTypeSchema } = requireTs("../src/lib/schemas.ts", import.meta.url);

// Use the public projection directly in-process. No HTTP, credentials or PDF downloads.
const archiveUrl = `${siteUrl}/api/v1/archive`;
const detailUrl = `${siteUrl}/api/v1/exams/{id}`;
const exams = [];
let page;
do {
  const request = new Request(`${archiveUrl}?limit=250&offset=${exams.length}`);
  const response = GET(request);
  if (!response.ok) throw new Error(`Archive export failed (${response.status})`);
  page = await response.json();
  exams.push(...page.items);
} while (exams.length < page.total);

const exercises = JSON.parse(readFileSync(new URL("../src/data/exercise-graph.json", import.meta.url), "utf8"));
const ids = new Set(exams.map((exam) => exam.id));
if (ids.size !== page.total) throw new Error("Duplicate or missing canonical exam ID");
for (const node of exercises) {
  if (!ids.has(node.examId)) throw new Error(`Unknown exam for ${node.uri}`);
}

const rights = {
  ...page.rights,
  platforms: "Link-only references to external platforms. No platform content is copied or relicensed.",
};
const catalog = {
  schemaVersion: page.schemaVersion,
  rights,
  resourceTemplates: [
    { name: "exam", uriTemplate: "iabacu://exam/{id}", mimeType: "application/json", endpoint: detailUrl },
    {
      name: "exercise", uriTemplate: "iabacu://exam/{id}#{itemKey}", mimeType: "application/json",
      endpoint: detailUrl, description: "Select the exercise with this itemKey from the exam's exercises array.",
    },
  ],
  tools: [
    {
      name: "search_archive", description: "Filter and page through canonical exam metadata.",
      method: "GET", endpoint: archiveUrl, annotations: { readOnlyHint: true },
      inputSchema: {
        type: "object", additionalProperties: false,
        properties: {
          category: { type: "string", enum: examCategorySchema.options },
          subject: { type: "string", minLength: 1 },
          year: { type: "integer", minimum: 1000, maximum: 9999 },
          sessionType: { type: "string", enum: sessionTypeSchema.options },
          verifiedOnly: { type: "boolean", default: false },
          limit: { type: "integer", minimum: 1, maximum: 250, default: 50 },
          offset: { type: "integer", minimum: 0, default: 0 },
        },
      },
    },
    {
      name: "get_exam", description: "Read a canonical exam, its sources and exercises.",
      method: "GET", endpoint: detailUrl, annotations: { readOnlyHint: true },
      inputSchema: {
        type: "object", additionalProperties: false, required: ["id"],
        properties: { id: { type: "string", minLength: 1 } },
      },
    },
  ],
};

function json(value) {
  return JSON.stringify(value, null, 2) + "\n";
}

function ndjson(rows) {
  return rows.map((row) => JSON.stringify(row) + "\n").join("");
}

// Use a reproducible build timestamp by default. --no-deterministic opts into wall time.
const epoch = process.env.SOURCE_DATE_EPOCH;
const generatedAt = values.deterministic
  ? new Date(epoch === undefined ? siteContentUpdatedAt : Number(epoch) * 1000)
  : new Date();
const manifest = {
  schemaVersion: page.schemaVersion,
  generatedAt: generatedAt.toISOString(),
  rights,
  counts: { exams: exams.length, exercises: exercises.length, platformLinks: exams.filter((e) => e.platform).length },
  checksumAlgorithm: "SHA-256",
  checksums: {},
};

mkdirSync(values.out, { recursive: true });
for (const [file, content] of [
  ["exams.ndjson", ndjson(exams)],
  ["exercises.ndjson", ndjson(exercises)],
  ["mcp-catalog.json", json(catalog)],
]) {
  writeFileSync(join(values.out, file), content);
  manifest.checksums[file] = createHash("sha256").update(content).digest("hex");
}
writeFileSync(join(values.out, "manifest.json"), json(manifest));
console.log(`Exported ${exams.length} exams and ${exercises.length} exercises to ${values.out}`);
