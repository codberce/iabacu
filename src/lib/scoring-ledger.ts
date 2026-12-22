import type { z } from "zod";
import { isOlympiadExam } from "@/lib/barem-chat";
import { isOficiuItem, reconcileGradeResult, recomputeGradeWithOverrides } from "@/lib/grading";
import { validateSubjectGrade } from "@/lib/grading-rules";
import {
  itemGradeStageSchema,
  type ExerciseIdentification,
  type WorkPageTranscription,
} from "@/lib/grading-stages";
import type { Exam, GradeResult } from "@/lib/schemas";

type Criterion = GradeResult["breakdown"][number];
type ItemGrade = z.infer<typeof itemGradeStageSchema>;
type Clarification = "correct" | "incorrect";

export type LedgerSources = {
  imageCount?: number;
  transcriptions?: WorkPageTranscription[];
  identifications?: ExerciseIdentification[];
  itemGrades?: readonly (Criterion | ItemGrade)[];
};

export type ScoringLedgerRow = {
  id: string;
  label: string;
  maxPoints: number;
  aiAwardedPoints: number;
  studentOverridePoints?: number;
  effectivePoints: number;
  provenance: "ai" | "student-confirmed" | "student-adjusted" | "official-automatic";
  confidence?: number;
  needsReview: boolean;
  reviewReasons: string[];
  clarification?: { answer?: Clarification };
  /** One-based, in upload order (not the page number written on the sheet). */
  photoRefs: number[];
  baremEvidence?: string;
  workEvidence?: string;
  feedback: string;
  studentEvidenceRef?: ItemGrade["studentEvidenceRef"];
  rubricEvidenceRef?: ItemGrade["rubricEvidenceRef"];
};

export type ScoringLedger = {
  original: GradeResult;
  isOlympiad: boolean;
  rows: ScoringLedgerRow[];
  totalPoints: number;
  maxPoints: number;
  confirmedMinPoints: number;
  confirmedMaxPoints: number;
  grade10?: number;
  reviewRequired: boolean;
  reviewReasons: string[];
  strengths: ScoringLedgerRow[];
  weaknesses: ScoringLedgerRow[];
};

function rounded(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function summarize(
  base: Pick<ScoringLedger, "original" | "isOlympiad" | "reviewReasons">,
  rows: ScoringLedgerRow[],
): ScoringLedger {
  const overrides: Record<number, number> = {};
  rows.forEach((row, index) => {
    if (row.studentOverridePoints != null) overrides[index] = row.studentOverridePoints;
  });
  const result = recomputeGradeWithOverrides(base.original, overrides, base.isOlympiad);
  const maxPoints = rounded(rows.reduce((sum, row) => sum + row.maxPoints, 0));
  const assessed = rows.filter(
    (row) => row.provenance !== "official-automatic" && !row.needsReview && row.maxPoints > 0,
  );
  // Keep the olympiad's actual points. The server stores its normalized percentage.
  const totalPoints = base.isOlympiad
    ? rounded(rows.reduce((sum, row) => sum + row.effectivePoints, 0))
    : result.rawPoints;
  let minimum = 0;
  let uncertain = 0;
  for (const row of rows) {
    if (row.needsReview && row.provenance !== "official-automatic") uncertain += row.maxPoints;
    else minimum += row.effectivePoints;
  }
  const missing = base.isOlympiad ? 0 : Math.max(0, 100 - maxPoints);
  return {
    ...base,
    rows,
    totalPoints,
    maxPoints,
    confirmedMinPoints: rounded(minimum),
    confirmedMaxPoints: rounded(minimum + uncertain + missing),
    grade10: base.isOlympiad ? undefined : result.totalScore,
    reviewRequired: Boolean(base.reviewReasons.length || rows.some((row) => row.needsReview)),
    strengths: assessed.filter((row) => row.effectivePoints === row.maxPoints),
    weaknesses: assessed.filter((row) => row.effectivePoints < row.maxPoints),
  };
}

function key(item: Pick<Criterion, "section" | "item">) {
  return `${item.section.trim()}:${item.item.trim()}`.toLocaleLowerCase("ro");
}

export function buildScoringLedger(
  exam: Exam,
  grade: GradeResult,
  sources: LedgerSources = {},
): ScoringLedger {
  const isOlympiad = isOlympiadExam(exam);
  const imageCount = Math.min(8, sources.imageCount ?? sources.transcriptions?.length ?? 8);
  // validateItemGrade currently returns a Criterion type even when its
  // runtime value still carries both structured evidence references.
  const items = new Map<string, ItemGrade>();
  for (const candidate of sources.itemGrades ?? grade.breakdown) {
    if ("studentEvidenceRef" in candidate || "rubricEvidenceRef" in candidate) {
      const stage = itemGradeStageSchema.parse(candidate);
      items.set(key(stage), stage);
    }
  }
  const pages = new Map(sources.transcriptions?.map((page) => [page.workPageId, page]));
  const identified = new Map(sources.identifications?.map((item) => [key(item), item]));
  // The legacy GradeResult schema strips structured evidence. Join validated
  // stage records by criterion, never by position, before reconciliation.
  const breakdown = grade.breakdown.map((item) => {
    const stage = items.get(key(item));
    if (!stage) return item;
    return {
      ...item,
      confidence: Math.min(item.confidence ?? 1, stage.confidence),
      studentEvidence: item.studentEvidence ?? stage.studentEvidenceRef.quotation,
      rubricEvidence: item.rubricEvidence ?? stage.rubricEvidenceRef.quotation,
    };
  });
  const original = reconcileGradeResult({ ...grade, breakdown }, exam, imageCount);
  const reasons = new Set([...(original.reviewReasons ?? []), ...grade.unclearWorkWarnings]);
  if (grade.reviewRequired && !grade.reviewReasons?.length)
    reasons.add("Lucrarea necesită verificare manuală.");
  // The subject rules describe the three Bac sections. EN and olympiads
  // have different structures already checked by reconcileGradeResult.
  if (!isOlympiad && exam.category !== "evaluare-nationala") {
    validateSubjectGrade({
      exam,
      result: original,
      assessedItems: breakdown.filter((item) => !isOficiuItem(item)),
      addReview: (reason) => reasons.add(reason),
    });
  }
  const rows = breakdown.map((item, index): ScoringLedgerRow => {
    const automatic = isOficiuItem(item);
    const label = `${item.section} ${item.item}`;
    const stage = items.get(key(item));
    const ref = stage?.studentEvidenceRef;
    const identification = identified.get(key(item));
    const rowReasons = new Set(identification?.reviewReasons);
    if (identification?.reviewRequired && !rowReasons.size)
      rowReasons.add("Verifică identificarea cerinței.");
    const photos = new Set<number>();
    for (const match of item.studentEvidence?.matchAll(/\bpoza\s*(?:nr\.?\s*)?(-?\d+)\b/gi) ?? []) {
      const photo = Number(match[1]);
      if (photo >= 1 && photo <= imageCount) photos.add(photo);
    }
    const pageIds = new Set(identification?.workPageIds);
    if (ref) {
      const page = pages.get(ref.workPageId);
      if (
        ref.order > imageCount ||
        ref.order < 1 ||
        (sources.transcriptions && page?.order !== ref.order) ||
        (identification && !pageIds.has(ref.workPageId))
      ) {
        rowReasons.add("Referința la fotografie nu corespunde paginilor lucrării.");
      } else {
        photos.add(ref.order);
        pageIds.add(ref.workPageId);
      }
    }
    let unclear =
      (item.confidence ?? 0) < 0.65 ||
      grade.unclearWorkWarnings.some((warning) => warning.includes(`${label}:`)) ||
      /ilizibil|neclar|indescifrabil|nu se (?:poate )?(?:citi|distinge)/iu.test(
        `${item.studentEvidence ?? ""} ${item.feedback}`,
      );
    for (const id of pageIds) {
      const page = pages.get(id);
      if (page && page.order <= imageCount) {
        photos.add(page.order);
        if (page.unclearRegions.length) unclear = true;
      } else if (sources.transcriptions) rowReasons.add("Verifică pagina asociată cerinței.");
    }
    // Only the two item-specific reading flags can be settled by a
    // clarification. Keep missing evidence, invalid references and all notes.
    for (const reason of original.reviewReasons ?? []) {
      if (!reason.startsWith(`Itemul ${label} `) || grade.manualReviewNotes.includes(reason)) continue;
      if (
        !automatic &&
        (reason === `Itemul ${label} nu a putut fi citit cu suficientă încredere.` ||
          reason === `Itemul ${label} nu are un nivel de încredere verificabil.`)
      ) {
        unclear = true;
      } else {
        rowReasons.add(reason);
      }
      reasons.delete(reason);
    }
    const clarification = !automatic && unclear ? {} : undefined;
    return {
      id: `${index}:${key(item)}`,
      label,
      maxPoints: item.maxPoints,
      aiAwardedPoints: item.awardedPoints,
      effectivePoints: item.awardedPoints,
      provenance: automatic ? "official-automatic" : "ai",
      confidence: item.confidence,
      needsReview: Boolean(clarification || rowReasons.size),
      reviewReasons: [...rowReasons],
      clarification,
      photoRefs: [...photos].sort((a, b) => a - b),
      workEvidence: ref?.quotation ?? item.studentEvidence,
      baremEvidence: stage?.rubricEvidenceRef.quotation ?? item.rubricEvidence,
      feedback: item.feedback,
      studentEvidenceRef: ref,
      rubricEvidenceRef: stage?.rubricEvidenceRef,
    };
  });
  return summarize({ original, isOlympiad, reviewReasons: [...reasons] }, rows);
}

function changeRow(ledger: ScoringLedger, id: string, value: number | Clarification): ScoringLedger {
  const row = ledger.rows.find((row) => row.id === id);
  if (!row || row.provenance === "official-automatic") return ledger;
  const manual = typeof value === "number";
  if (manual ? !Number.isFinite(value) : !row.clarification) return ledger;
  const points = manual
    ? Math.max(0, Math.min(row.maxPoints, rounded(value)))
    : value === "correct"
      ? row.maxPoints
      : 0;
  const clarification = manual ? row.clarification : { answer: value };
  const changed: ScoringLedgerRow = {
    ...row,
    effectivePoints: points,
    studentOverridePoints: points,
    clarification,
    provenance: manual ? "student-adjusted" : "student-confirmed",
    needsReview: Boolean(row.reviewReasons.length || (clarification && !clarification.answer)),
  };
  return summarize(
    ledger,
    ledger.rows.map((item) => (item === row ? changed : item)),
  );
}

export function adjustLedgerRow(ledger: ScoringLedger, id: string, points: number) {
  return changeRow(ledger, id, points);
}

export function clarifyLedgerRow(ledger: ScoringLedger, id: string, answer: Clarification) {
  return changeRow(ledger, id, answer);
}
