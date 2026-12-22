import { getExamVariants } from "@/lib/exam-variants";
import { getOlympiadSubject } from "@/lib/olympiad-subjects";
import type { Exam } from "@/lib/schemas";
import { subjectSeo } from "@/lib/seo";

const romanGrades = ["V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

export function gradeLabel(grade: string | number) {
  return `Clasa a ${romanGrades[Number(grade) - 5] ?? grade}-a`;
}

export function olympiadGradeNumber(exam: Exam) {
  return exam.profile?.match(/clasa a (\d+)-a/i)?.[1];
}

// These pairs have identical catalog labels and no published variant number.
// Keep the mirror's record number instead of inventing an official variant.
const repeatedArchiveRecords = new Set([
  "archive-matematica-218", "archive-matematica-219",
  "archive-matematica-1045", "archive-matematica-1049",
  "en-matematica-2021-model-1121", "en-matematica-2021-model-1122",
]);

export function nationalEvaluationLevel(exam: Exam) {
  // The 2019 archive includes a seventh-grade practice paper.
  return exam.id === "en-matematica-2019-simulation-1169" ? "Clasa a VII-a" : "Clasa a VIII-a";
}

export function sessionName(exam: Exam) {
  if (repeatedArchiveRecords.has(exam.id)) {
    return `${exam.sessionLabel} · Arhiva nr. ${exam.id.split("-").at(-1)}`;
  }
  if (exam.category === "evaluare-nationala") {
    if (exam.sessionType === "simulation") {
      const month = exam.dateLabel.match(/^\d+ (\S+) \d{4}$/)?.[1];
      if (month) return `Simulare · ${month}`;
      if (exam.year === 2019 && exam.subject === "matematica") {
        return `Simulare · ${nationalEvaluationLevel(exam)}`;
      }
    }
    const variant = exam.id.match(/-reserve-(\d{2})$/)?.[1];
    if (variant) return `Rezervă · Varianta ${variant}`;
  }
  // Older imported copies overlap the mirror's special sessions.
  if (exam.sessionLabel === "Sesiunea speciala") {
    const variant = exam.sourceUrl.match(/var_(\d+)/i)?.[1];
    const record = exam.sourceUrl.match(/\/(\d+)-/)?.[1];
    if (variant) return `Sesiunea specială · Varianta ${variant}`;
    if (record) return `Sesiunea specială · Arhiva nr. ${record}`;
    return "Sesiunea specială";
  }
  return (exam.sessionLabel ?? "").replace("nationala", "națională").replace(/^Rezerva/, "Rezervă");
}

export function formatExamWorkspaceHeading(exam: Exam) {
  const subject = subjectSeo[exam.subject].shortName;
  if (exam.olympiadSubject || exam.category === "olympiad" || exam.platform) {
    const competition = getOlympiadSubject(exam.olympiadSubject ?? "");
    const grade = olympiadGradeNumber(exam);
    const level = grade ? ` · ${gradeLabel(grade)}` : "";
    return {
      primary: `${competition?.olympiadName ?? `Olimpiada de ${subject}`}${level}`,
      secondary: `${exam.year} · ${exam.sessionLabel}`,
    };
  }
  if (exam.category === "evaluare-nationala") {
    return {
      primary: `Evaluarea Națională · ${subject}`,
      secondary: `EN ${exam.year} · ${sessionName(exam)}`,
    };
  }
  const variants = getExamVariants(exam);
  const profile = variants.length === 1 ? variants[0] : exam.profile;
  return {
    primary: profile === "General" ? subject : `${subject} · ${profile}`,
    secondary: `Bac ${exam.year} · ${sessionName(exam)}`,
  };
}
