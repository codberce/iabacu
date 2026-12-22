import rawBacIndex from "@/data/bac-index.json";
import { documentAssetObjectKey } from "@/lib/document-assets";
import { isPlaceholderSha256, type ExamDocumentKind } from "@/lib/document-integrity";
import { bacExams, getCanonicalExamId } from "@/lib/exams";
import type { Exam } from "@/lib/schemas";

export type BacIndexDocumentTuple = [
  id: string,
  assetSha256: string,
  sourceKind: Exam["sourceKind"],
  sourceUrl: string,
  legacyPdfPath: string,
  verificationStatus: NonNullable<Exam["verification"]>["subject"],
  textObjectKey: string | null,
];

export type BacIndexExamTuple = [
  id: string,
  subject: Exam["subject"],
  year: number,
  order: number,
  profile: string,
  language: Exam["language"],
  sessionType: Exam["sessionType"],
  sessionLabel: string,
  dateLabel: string,
  title: string,
  contextPath: Exam["contextPath"],
  durationMinutes: number,
  format: NonNullable<Exam["format"]>,
  subjectDocument: BacIndexDocumentTuple,
  rubricDocument: BacIndexDocumentTuple,
];

type BacIndex = {
  version: 2;
  generatedAt: string;
  assetStorage: "legacy" | "r2";
  assetBaseUrl: string | null;
  aliases: Array<{
    fromId: string;
    canonicalId: string;
    reason: string;
    decidedAt: string;
  }>;
  exams: BacIndexExamTuple[];
};

const index = rawBacIndex as unknown as BacIndex;

// The generated migration snapshot predates the 2027 models and includes
// retired IDs. Keep this compatibility export on the active catalog, using
// the snapshot only for migration provenance and explicit upload metadata.
export { bacExams as indexedBacExams };

const copiesById = new Map(index.exams.map((tuple) => [tuple[0], tuple]));

export const bacArchiveGeneratedAt = index.generatedAt;

export const generatedExamAliases: Readonly<Record<string, string>> =
  Object.fromEntries(
    index.aliases.map((alias) => [alias.fromId, alias.canonicalId]),
  );

/** A PDF checksum alone says nothing about whether extracted text was uploaded. */
export function bacTextObjectKey(
  examId: string,
  role: ExamDocumentKind,
): string | undefined {
  const id = getCanonicalExamId(examId);
  const tuple = copiesById.get(id);
  if (!tuple) return undefined;
  const copy = role === "subject" ? tuple[13] : tuple[14];
  const [, sha256, , , , verification, key] = copy;
  if (!key || verification === "verification-pending" || isPlaceholderSha256(sha256)) {
    return undefined;
  }
  const current = bacExams.find((exam) => exam.id === id);
  const activeHash = role === "subject" ? current?.sha256.exam : current?.sha256.barem;
  if (activeHash !== sha256 || key !== documentAssetObjectKey("bac", sha256, "text")) {
    return undefined;
  }
  return key;
}
