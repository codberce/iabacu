import olympiadIndex from "@/data/olympiad-subject-index.json";
import {
  getOlympiadArchiveAvailability,
  olympiadCounties,
  olympiadDocuments,
  olympiadExams,
  olympiadGrades,
  olympiadYears,
} from "@/lib/competitions";
import { capabilitiesForExam, isPlaceholderSha256, KNOWN_RUBRIC_MISMATCHES } from "@/lib/document-integrity";
import {
  bacExams,
  examsBySubject,
  nationalEvaluationExams,
  nationalEvaluationExamsBySubject,
  nationalEvaluationYears,
} from "@/lib/exams";
import type { Exam } from "@/lib/schemas";
import { absoluteUrl, currentBacYear, subjectSeo } from "@/lib/seo";

function pendingMirror(exam: Exam) {
  return exam.sourceKind === "vetted-mirror" &&
    (isPlaceholderSha256(exam.sha256.exam) || isPlaceholderSha256(exam.sha256.barem));
}

function paperCounts(exams: Exam[]) {
  return {
    total: exams.length,
    verifiedPairs: exams.filter((exam) => capabilitiesForExam(exam).canCompare).length,
    pendingHashes: exams.filter(pendingMirror).length,
    quarantined: exams.filter((exam) => KNOWN_RUBRIC_MISMATCHES.has(exam.id)).length,
  };
}

// A shared local paper can cover several counties without being a county-specific source.
function localMathCoverage(year: number) {
  let specific = 0;
  let shared = 0;
  let missing = 0;
  for (const grade of olympiadGrades) {
    for (const county of olympiadCounties) {
      const cell = getOlympiadArchiveAvailability("locala", grade, year, county);
      if (!cell.hasWorkspace) missing++;
      else if (cell.shared) shared++;
      else specific++;
    }
  }
  return { year, specific, shared, missing };
}

export function getVerificationBacklog() {
  const subjects = Object.values(examsBySubject).map((papers) => ({
    subject: papers[0].subject,
    ...paperCounts(papers),
    example: papers.find(pendingMirror),
  })).sort((a, b) => subjectSeo[a.subject].shortName.localeCompare(subjectSeo[b.subject].shortName, "ro"));

  const quarantined = [...bacExams, ...nationalEvaluationExams].flatMap((exam) => {
    const reason = KNOWN_RUBRIC_MISMATCHES.get(exam.id);
    return reason ? [{ exam, reason }] : [];
  });

  return {
    bac: { ...paperCounts(bacExams), subjects },
    nationalEvaluation: {
      total: nationalEvaluationExams.length,
      firstYear: nationalEvaluationYears.at(-1),
      lastYear: nationalEvaluationYears[0],
      subjects: Object.values(nationalEvaluationExamsBySubject).map((papers) => ({
        subject: papers[0].subject,
        total: papers.length,
        needsModel: !papers.some((paper) => paper.year === currentBacYear && paper.sessionType === "model"),
      })),
    },
    quarantined,
    olympiads: {
      documents: olympiadDocuments.length,
      platformExams: olympiadExams.filter((exam) => exam.platform).length,
      cataloguedStages: olympiadIndex.coverage.filter(({ status }) => status === "catalogued").length,
      totalStages: olympiadIndex.coverage.length,
      gaps: olympiadIndex.gaps,
      counties: olympiadCounties.length,
      grades: olympiadGrades.length,
      countyCoverage: olympiadYears.map(localMathCoverage),
    },
  };
}

type ArchivalContribution = {
  category: "Bacalaureat" | "Evaluarea Națională" | "Olimpiade";
  subject: string;
  issue: string;
  year?: number;
  session?: string;
  profile?: string;
  examId?: string;
};

export function buildArchivalContributionUrl({
  category, subject, issue, year, session, profile, examId,
}: ArchivalContribution) {
  const url = new URL("https://github.com/codberce/iabacu/issues/new");
  url.searchParams.set("title", [`[Arhivă] ${category}`, subject, year, session, issue].filter(Boolean).join(" · "));
  url.searchParams.set("body", [
    `- Examen: ${category}`,
    `- Materie: ${subject}`,
    `- An: ${year ?? ""}`,
    `- Sesiune / etapă: ${session ?? ""}`,
    `- Profil / clasă: ${profile ?? ""}`,
    ...(category === "Olimpiade" ? ["- Județ: "] : []),
    ...(examId ? [`- ID: ${examId}`, `- Pagină: ${absoluteUrl(`/exam/${examId}`)}`] : []),
    `- De verificat: ${issue}`,
    "- Sursa publică a subiectului: ",
    "- Sursa publică a baremului: ",
    "- Observații: ",
    "",
    "Include doar documente publice, fără date personale sau lucrări ale elevilor.",
  ].join("\n"));
  return url.toString();
}
