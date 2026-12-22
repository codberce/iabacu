import { describe, expect, it, vi } from "vitest";
import rawIndex from "@/data/bac-index.json";
import {
  bacTextObjectKey,
  generatedExamAliases,
  indexedBacExams,
  type BacIndexExamTuple,
} from "@/lib/bac-index";
import { bacExams, examAliases, getExamByArchivePdfId } from "@/lib/exams";
import { ZERO_SHA256 } from "@/lib/document-integrity";
import { bacManifestSchema } from "@/lib/archive-schema";

const { default: rawManifest } = await import("@/data/bac-manifest.json");
const manifest = bacManifestSchema.parse(rawManifest);
const decisions = await import("@/data/bac-canonical-decisions.json");

describe("generated Bac migration data", () => {
  it("uses the current canonical catalog even when the migration snapshot is older", () => {
    expect(indexedBacExams.map((exam) => exam.id)).toEqual(bacExams.map((exam) => exam.id));
    expect(indexedBacExams.some((exam) => exam.year === 2027)).toBe(true);
    expect(indexedBacExams.some((exam) => exam.id === "archive-romana-275")).toBe(false);
    expect(generatedExamAliases).toEqual(examAliases);
  });

  it("keeps every metadata duplicate candidate in an explicit decision record", () => {
    expect(decisions.default.records).toHaveLength(101);
    expect(new Set(decisions.default.records.map((record) => record.localId)).size).toBe(100);
    expect(decisions.default.records.every((record) =>
      ["merge", "distinct", "manual-review"].includes(record.decision),
    )).toBe(true);
    expect(decisions.default.records.every((record) => record.reason)).toBe(true);
  });

  it("does not publish a zero hash as an immutable asset", () => {
    expect(manifest.assets.every((asset) => asset.sha256 !== ZERO_SHA256)).toBe(true);
    expect(manifest.exams.every((exam) =>
      (["subject", "rubric", "combined"] as const)
        .flatMap((key) => exam.documents[key]?.copies ?? [])
        .every((copy) =>
          copy.assetSha256 !== ZERO_SHA256 || copy.verificationStatus === "verification-pending",
        ),
    )).toBe(true);
  });

  it("uses generated archive IDs rather than scanning legacy proxy paths", () => {
    expect(getExamByArchivePdfId("41")?.id).toBe("archive-biologie-41");
    expect(bacTextObjectKey("archive-biologie-41", "subject")).toBeUndefined();
  });

  it("never infers uploaded text from a valid PDF checksum or a local context file", () => {
    const exam = "bac-2026-model-model-oficial";
    const tuple = (rawIndex.exams as unknown as BacIndexExamTuple[]).find(([id]) => id === exam)!;
    expect(tuple[13][1]).not.toBe(ZERO_SHA256);
    expect(tuple[13][6]).toBeNull();
    expect(bacTextObjectKey(exam, "subject")).toBeUndefined();
    expect(bacTextObjectKey(exam, "barem")).toBeUndefined();
    expect(bacTextObjectKey("matematica-2027-model-mate-info", "subject")).toBeUndefined();
  });

  it("accepts only a recorded text key matching the current document and role", async () => {
    const tuple = structuredClone(rawIndex.exams[0]) as unknown as BacIndexExamTuple;
    const key = `bac/text/${tuple[13][1]}.txt`;
    tuple[13][6] = key;
    tuple[14][6] = key;
    vi.resetModules();
    vi.doMock("@/data/bac-index.json", () => ({
      default: { ...rawIndex, exams: [tuple] },
    }));
    try {
      const { bacTextObjectKey: lookup } = await import("./bac-index");
      expect(lookup(tuple[0], "subject")).toBe(key);
      expect(lookup(tuple[0], "barem")).toBeUndefined();
      tuple[13][1] = "f".repeat(64);
      tuple[13][6] = `bac/text/${tuple[13][1]}.txt`;
      expect(lookup(tuple[0], "subject")).toBeUndefined();
    } finally {
      vi.doUnmock("@/data/bac-index.json");
      vi.resetModules();
    }
  });
});
