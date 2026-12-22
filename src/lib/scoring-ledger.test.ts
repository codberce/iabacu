import { describe, expect, it } from "vitest";
import exams from "@/data/exams.json";
import { itemGradeStageSchema, validateItemGrade } from "./grading-stages";
import { examSchema, type GradeResult } from "./schemas";
import { adjustLedgerRow, buildScoringLedger, clarifyLedgerRow } from "./scoring-ledger";

const exam = examSchema.parse(exams[0]);
const grade: GradeResult = {
  totalScore: 7.5,
  rawPoints: 75,
  confidence: 0.9,
  manualReviewNotes: [],
  unclearWorkWarnings: [],
  breakdown: [
    ["Subiectul I", "1", 30, 30],
    ["Subiectul II", "1", 30, 20],
    ["Subiectul III", "1.a", 15, 5],
    ["Subiectul III", "1.b", 15, 10],
    ["Oficiu", "10 puncte", 10, 10],
  ].map(([section, item, maxPoints, awardedPoints], index) => ({
    section: String(section),
    item: String(item),
    maxPoints: Number(maxPoints),
    awardedPoints: Number(awardedPoints),
    feedback: "Verifică substituția.",
    confidence: index === 2 || index === 3 ? 0.5 : 0.95,
    studentEvidence: "Poza nr. 2, poza 1 și Poza 2.",
    rubricEvidence: "Calculul limitei.",
  })),
};

describe("scoring ledger", () => {
  it("preserves uncertain credit, excludes it and automatic points from diagnostics, and resolves only one row", () => {
    const ledger = buildScoringLedger(exam, grade, { imageCount: 2 });
    expect(ledger).toMatchObject({
      totalPoints: 75,
      confirmedMinPoints: 60,
      confirmedMaxPoints: 90,
      grade10: 7.5,
    });
    expect(ledger.strengths).toEqual([ledger.rows[0]]);
    expect(ledger.weaknesses).toEqual([ledger.rows[1]]);
    expect(ledger.rows[0].photoRefs).toEqual([1, 2]);
    expect(adjustLedgerRow(ledger, ledger.rows[4].id, 0)).toBe(ledger);
    expect(clarifyLedgerRow(ledger, ledger.rows[0].id, "incorrect")).toBe(ledger);
    const first = clarifyLedgerRow(ledger, ledger.rows[2].id, "correct");
    expect(first).toMatchObject({
      totalPoints: 85,
      confirmedMinPoints: 75,
      confirmedMaxPoints: 90,
      reviewRequired: true,
    });
    expect(first.rows[2]).toMatchObject({
      provenance: "student-confirmed",
      aiAwardedPoints: 5,
      studentOverridePoints: 15,
      needsReview: false,
    });
    expect(first.rows[3]).toBe(ledger.rows[3]);
    const second = clarifyLedgerRow(first, first.rows[3].id, "incorrect");
    expect(second).toMatchObject({
      totalPoints: 75,
      confirmedMinPoints: 75,
      confirmedMaxPoints: 75,
      reviewRequired: false,
    });
    expect(second.original.breakdown).toEqual(grade.breakdown);
    expect(second.rows[3].effectivePoints).toBe(0);
  });

  it("clamps finite edits like the server without verifying evidence or clearing manual notes", () => {
    const ledger = buildScoringLedger(
      exam,
      { ...grade, manualReviewNotes: ["Lipsește o pagină."] },
      { imageCount: 1 },
    );
    const id = ledger.rows[2].id;
    expect(adjustLedgerRow(ledger, id, NaN)).toBe(ledger);
    expect(adjustLedgerRow(ledger, id, -1).rows[2].effectivePoints).toBe(0);
    expect(adjustLedgerRow(ledger, id, 100).rows[2].effectivePoints).toBe(15);
    const edited = adjustLedgerRow(ledger, id, 6.257);
    expect(edited).toMatchObject({ totalPoints: 76.26, grade10: 7.63 });
    expect(edited.rows[2]).toMatchObject({
      effectivePoints: 6.26,
      provenance: "student-adjusted",
      aiAwardedPoints: 5,
      needsReview: true,
      photoRefs: [1],
    });
    const confirmed = clarifyLedgerRow(edited, id, "correct");
    expect(confirmed.rows[2].needsReview).toBe(true);
    expect(confirmed.rows[2].reviewReasons.join()).toContain("Poza 2");
    expect(confirmed.reviewReasons).toContain("Lipsește o pagină.");
  });

  it("joins stage evidence by criterion and checks upload order separately from physical page numbers", () => {
    const item = { ...grade.breakdown[1], studentEvidence: undefined, rubricEvidence: undefined };
    const stage = itemGradeStageSchema.parse({
      ...item,
      studentEvidenceRef: { workPageId: "p", order: 1, page: 7, quotation: "x = 3" },
      rubricEvidenceRef: { documentId: "rubric", page: 2, item: "1", quotation: "x = 3" },
    });
    const input = { ...grade, breakdown: grade.breakdown.with(1, item) };
    const sources = {
      itemGrades: [stage],
      transcriptions: [
        { workPageId: "p", order: 1, text: "x = 3", unclearRegions: ["semn"], probableExerciseLabels: ["1"] },
      ],
      identifications: [
        { ...item, workPageIds: ["p"], reviewRequired: true, reviewReasons: ["Verifică asocierea."] },
      ],
    };
    const ledger = buildScoringLedger(exam, input, sources);
    expect(ledger.rows[1]).toMatchObject({
      photoRefs: [1],
      workEvidence: "x = 3",
      baremEvidence: "x = 3",
      studentEvidenceRef: stage.studentEvidenceRef,
      rubricEvidenceRef: stage.rubricEvidenceRef,
      needsReview: true,
      clarification: {},
      reviewReasons: ["Verifică asocierea."],
    });
    expect(clarifyLedgerRow(ledger, ledger.rows[1].id, "correct").rows[1].needsReview).toBe(true);
    const inline = buildScoringLedger(exam, {
      ...grade,
      breakdown: grade.breakdown.with(1, validateItemGrade(stage)),
    });
    expect(inline.rows[1]).toMatchObject({
      photoRefs: [1],
      workEvidence: "x = 3",
      rubricEvidenceRef: stage.rubricEvidenceRef,
    });
    const invalid = buildScoringLedger(exam, input, {
      ...sources,
      itemGrades: [{ ...stage, studentEvidenceRef: { ...stage.studentEvidenceRef, order: 2 } }],
    });
    expect(invalid.rows[1].photoRefs).toEqual([1]);
    expect(invalid.rows[1].reviewReasons.join()).toContain("Referința");
  });

  it("keeps automatic points fixed and preserves a separate warning when the student clarifies a row", () => {
    const input = {
      ...grade,
      unclearWorkWarnings: ["Subiectul I 1: lipsește finalul."],
      breakdown: grade.breakdown.with(4, {
        ...grade.breakdown[4],
        confidence: undefined,
        studentEvidence: undefined,
      }),
    };
    const ledger = buildScoringLedger(exam, input, { imageCount: 2 });
    expect(ledger.rows[0].clarification).toBeDefined();
    expect(ledger.confirmedMinPoints).toBe(30);
    const confirmed = clarifyLedgerRow(ledger, ledger.rows[0].id, "correct");
    expect(confirmed.confirmedMinPoints).toBe(60);
    expect(confirmed.reviewReasons).toContain(input.unclearWorkWarnings[0]);
  });

  it("keeps olympiad points on their original scale and bypasses Bac coverage rules", () => {
    const item = { ...grade.breakdown[0], maxPoints: 7, awardedPoints: 7 };
    const ledger = buildScoringLedger(
      { ...exam, category: "olympiad" },
      {
        ...grade,
        totalScore: 10,
        rawPoints: 100,
        breakdown: [item],
      },
    );
    expect(ledger).toMatchObject({ totalPoints: 7, maxPoints: 7, reviewRequired: false });
    expect(ledger.grade10).toBeUndefined();
    expect(adjustLedgerRow(ledger, ledger.rows[0].id, 3.5).totalPoints).toBe(3.5);
  });
});
