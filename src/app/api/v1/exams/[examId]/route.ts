import { getCnpeeEvidenceForExam } from "@/lib/cnpee-evidence";
import { examViewModel, getRubricMismatchReason } from "@/lib/document-integrity";
import { getExamById } from "@/lib/exams";
import { getExamExerciseGraph } from "@/lib/exercise-graph";
import { examPagePath } from "@/lib/seo";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ examId: string }> },
) {
  const { examId } = await params;
  const exam = getExamById(examId);
  if (!exam) return Response.json({ error: "Examen inexistent." }, { status: 404 });

  const { documents, capabilities } = examViewModel(exam);
  const exercises = getExamExerciseGraph(exam.id);
  const cnpeeEvidence = getCnpeeEvidenceForExam(exam.id);
  return Response.json({
    schemaVersion: "1.0.0",
    rights: {
      codeLicense: "MIT",
      educationalDocuments: "Public official educational documents; not relicensed under MIT (see THIRD_PARTY_CONTENT.md)",
    },
    id: exam.id,
    uri: examPagePath(exam),
    category: exam.category ?? "bac",
    subject: exam.olympiadSubject ?? exam.subject,
    title: exam.title,
    year: exam.year,
    sessionType: exam.sessionType,
    sessionLabel: exam.sessionLabel,
    dateLabel: exam.dateLabel,
    profile: exam.profile,
    language: exam.language,
    order: exam.order,
    durationMinutes: exam.durationMinutes,
    maxScore: exam.maxScore,
    format: exam.format,
    olympiadSubject: exam.olympiadSubject,
    verification: {
      subject: documents.subject?.verificationStatus,
      barem: documents.rubric?.verificationStatus,
    },
    sha256: exam.sha256,
    capabilities,
    rubricMismatchReason: getRubricMismatchReason(exam.id),
    sourceKind: exam.sourceKind,
    sourceUrl: exam.sourceUrl,
    baremSourceUrl: exam.baremSourceUrl,
    ...(exam.platform
      ? { platform: exam.platform }
      : { examPdfPath: exam.examPdfPath, baremPdfPath: exam.baremPdfPath }),
    exerciseCount: exercises.length,
    exercises,
    cnpeeEvidence,
  }, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
}
