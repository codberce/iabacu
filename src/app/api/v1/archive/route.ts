import { z } from "zod";
import { examViewModel } from "@/lib/document-integrity";
import { exams } from "@/lib/exams";
import { getExamExerciseGraph } from "@/lib/exercise-graph";
import { examCategorySchema, sessionTypeSchema } from "@/lib/schemas";
import { examPagePath } from "@/lib/seo";

const integer = z.string().regex(/^\d+$/).transform(Number).pipe(z.int());
const query = z.object({
  category: examCategorySchema.optional(),
  subject: z.string().min(1).optional(),
  year: z.string().regex(/^\d{4}$/).transform(Number).optional(),
  sessionType: sessionTypeSchema.optional(),
  verifiedOnly: z.enum(["true", "false"]).optional(),
  limit: integer.pipe(z.number().positive()).default(50),
  offset: integer.default(0),
});

// Build the public projection once, from the same canonical IDs and integrity
// rules as the workspace. Platform tasks have links, never downloadable PDFs.
const archive = exams.map((exam) => {
  const { documents, capabilities } = examViewModel(exam);
  return {
    id: exam.id,
    uri: examPagePath(exam),
    category: exam.category ?? "bac",
    subject: exam.olympiadSubject ?? exam.subject,
    title: exam.title,
    year: exam.year,
    sessionType: exam.sessionType,
    profile: exam.profile,
    verification: {
      subject: documents.subject?.verificationStatus,
      barem: documents.rubric?.verificationStatus,
    },
    sha256: exam.sha256,
    capabilities,
    exerciseCount: getExamExerciseGraph(exam.id).length,
    sourceKind: exam.sourceKind,
    sourceUrl: exam.sourceUrl,
    baremSourceUrl: exam.baremSourceUrl,
    platform: exam.platform,
  };
});

export function GET(request: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) {
    return Response.json({ error: "Parametri invalizi.", fields: parsed.error.issues.map((i) => i.path[0]) }, { status: 400 });
  }
  const { category, subject, year, sessionType, verifiedOnly, offset } = parsed.data;
  const limit = Math.min(250, parsed.data.limit);
  const matches = archive.filter((item) =>
    (!category || item.category === category) &&
    (!subject || item.subject === subject) &&
    (year === undefined || item.year === year) &&
    (!sessionType || item.sessionType === sessionType) &&
    (verifiedOnly !== "true" || (
      item.verification.subject && item.verification.subject !== "verification-pending" &&
      item.verification.barem && item.verification.barem !== "verification-pending" &&
      !item.capabilities.rubricMismatch
    )),
  );

  return Response.json({
    schemaVersion: "1.0.0",
    rights: {
      codeLicense: "MIT",
      educationalDocuments: "Public official educational documents; not relicensed under MIT (see THIRD_PARTY_CONTENT.md)",
    },
    total: matches.length,
    limit,
    offset,
    items: matches.slice(offset, offset + limit),
  }, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
}
