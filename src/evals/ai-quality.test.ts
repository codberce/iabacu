import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import miModel from "@/data/exam-text/official-2027/informatica-2027-model-mi-c-cpp.json";
import mathContext from "@/data/exam-text/bac-2026-model-model-oficial.json";
import physicsContext from "@/data/exam-text/fizica/fizica-2026-simulation.json";
import physicsModel from "@/data/exam-text/fizica/fizica-2026-model.json";
import informaticsContext from "@/data/exam-text/informatica/informatica-2026-model-model-oficial.json";
import { baremChatRequestSchema, buildBaremChatPrompt, selectBaremChatContext } from "@/lib/barem-chat";
import { chatRequestMessages } from "@/lib/barem-chat-session";
import { buildGradePrompt, parseGradeFromText, reconcileGradeResult } from "@/lib/grading";
import { validateSubjectGrade } from "@/lib/grading-rules";
import { adjustLedgerRow, buildScoringLedger, clarifyLedgerRow } from "@/lib/scoring-ledger";
import {
  checkMathEquivalence,
  checkPhysicsAnswer,
  checkRomanianEssayConstraints,
  tracePseudocode,
} from "@/lib/subject-tools";
import { splitContextPages } from "@/lib/page-grounded-context";
import type { Exam, GradeResult } from "@/lib/schemas";

type ContextFixture = {
  examId: string;
  subjectText: string;
  baremText: string;
};

type RetrievalCase = {
  name: string;
  context: ContextFixture;
  question: string;
  expectedSubject: RegExp;
  expectedBarem: RegExp;
  rejectedText: RegExp;
  expectedTarget: string;
};

const retrievalCases: RetrievalCase[] = [
  {
    name: "matematică — Subiectul III, 2.b",
    context: mathContext,
    question: "Explică Subiectul III, exercițiul 2.b",
    // The source PDF uses private font glyphs for integral, minus and equals.
    expectedSubject:
      /2\. Se consideră funcția f : ℝ[\s\S]*5\s+x\s+5p\s+b\) Arătați că [∫\uf0f2]\s+dx [=\uf03d] 1/,
    expectedBarem: /b\)\s+5[\s\S]*[∫\uf0f2][\s\S]*3[−\uf02d] 2 [=\uf03d]1/,
    rejectedText: /tangent|paralelă cu axa Ox|ln\^2 x|[ac]\)/i,
    expectedTarget: "Subiectul III, itemul 2.b",
  },
  {
    name: "informatică — heading cu spații, Subiectul III, 3.b",
    context: informaticsContext,
    question: "Explică Subiectul III, exercițiul 3.b",
    expectedSubject: /bac\.txt|programul C\/C\+\+/i,
    expectedBarem: /operații cu fișiere|scriere în fișier/i,
    rejectedText: /20\/25\*20\/2/i,
    expectedTarget: "Subiectul III, itemul 3.b",
  },
  {
    name: "fizică — Optică, Subiectul I, itemul 1",
    context: physicsContext,
    question: "Explică la optică Subiectul I, exercițiul 1",
    expectedSubject: /lentil|optic|imagine/i,
    expectedBarem: /I\.1\.\s+d\s+3p/i,
    rejectedText: /resortul este comprimat/i,
    expectedTarget: "aria D, Subiectul I, itemul 1",
  },
];

const evaluationExam: Exam = {
  id: "evaluation-exam",
  subject: "matematica",
  year: 2026,
  order: 0,
  profile: "M_mate-info",
  language: "LRO",
  sessionType: "model",
  sessionLabel: "Evaluare",
  dateLabel: "2026",
  title: "Evaluare AI",
  examPdfPath: "/subject.pdf",
  baremPdfPath: "/barem.pdf",
  contextPath: "context.json",
  sourceKind: "ministry",
  sourceUrl: "https://example.com/subject.pdf",
  baremSourceUrl: "https://example.com/barem.pdf",
  sha256: { exam: "a".repeat(64), barem: "b".repeat(64) },
};

function evaluatedItem(section: string, item: string, maxPoints: number) {
  return {
    section,
    item,
    maxPoints,
    awardedPoints: maxPoints,
    feedback: "Corect.",
    confidence: 0.95,
    studentEvidence: "Poza 1: rezolvare vizibilă.",
    rubricEvidence: `Barem: ${maxPoints} puncte.`,
  };
}

function fullGrade(): GradeResult {
  return {
    totalScore: 10,
    rawPoints: 100,
    confidence: 0.95,
    breakdown: [
      evaluatedItem("Subiectul I", "1", 30),
      evaluatedItem("Subiectul II", "1", 30),
      evaluatedItem("Subiectul III", "1.a", 15),
      evaluatedItem("Subiectul III", "1.b", 15),
      evaluatedItem("Oficiu", "10 puncte", 10),
    ],
    unclearWorkWarnings: [],
    manualReviewNotes: [],
  };
}

describe("1 · Retrieval", () => {
  const files = readdirSync("src/data/exam-text", { recursive: true, encoding: "utf8" }).filter((name) =>
    name.endsWith(".json"),
  );
  const loadContext = (file: string): ContextFixture =>
    JSON.parse(readFileSync(`src/data/exam-text/${file}`, "utf8"));

  it("retains every local physical page without counting trailing delimiters", () => {
    for (const file of files) {
      const { subjectText, baremText } = loadContext(file);
      for (const text of [subjectText, baremText]) {
        const pages = splitContextPages(text);
        const expected = text
          .split("--- page ---")
          .map((page) => page.trim())
          .filter(Boolean);
        expect(
          pages.map((page) => page.text),
          file,
        ).toEqual(expected);
        expect(
          pages.map((page) => page.page),
          file,
        ).toEqual(expected.map((_, i) => i + 1));
      }
    }
  });

  it("distinguishes III.1.b and III.2.b in every local Bac mathematics paper and rubric", () => {
    const mathFiles = files.filter((file) => /^(?:bac-|official-\d+[/\\]matematica-)/.test(file));
    expect(mathFiles.length).toBeGreaterThanOrEqual(81);
    for (const file of mathFiles) {
      const context = loadContext(file);
      const select = (item: number) =>
        selectBaremChatContext(context, [{ role: "user", content: `III.${item}.b` }]);
      const first = select(1);
      const second = select(2);
      expect(first.subjectText, file).toMatch(/^(?:5p\s*)?1\./);
      expect(second.subjectText, file).toMatch(/^(?:5p\s*)?2\./);
      if (context.examId === mathContext.examId) {
        expect(second.grounding?.subjectPages).toEqual([2]);
        expect(second.grounding?.baremPages).toEqual([2]);
      }
      for (const field of ["subjectText", "baremText"] as const) {
        expect(first[field], file).toBeTruthy();
        expect(second[field], file).toBeTruthy();
        expect(first[field], file).not.toEqual(second[field]);
        // Pedagogic papers have six numbered items without subparts.
        if (!file.includes("pedagogic")) {
          for (const excerpt of [first[field], second[field]]) {
            expect(excerpt, file).toMatch(/\bb\)/);
            expect(excerpt, file).not.toMatch(/^\s*(?:5p\s*)?(?:[12]\.)?[ac]\)/m);
          }
        }
      }
    }
  });

  it.each(retrievalCases)("$name", (testCase) => {
    const selected = selectBaremChatContext(testCase.context, [{ role: "user", content: testCase.question }]);

    expect(selected.subjectText).toMatch(testCase.expectedSubject);
    expect(selected.baremText).toMatch(testCase.expectedBarem);
    expect(`${selected.subjectText}\n${selected.baremText}`).not.toMatch(testCase.rejectedText);
    expect(selected.grounding?.targetLabel).toBe(testCase.expectedTarget);
    expect(selected.grounding?.subjectPages.length).toBeGreaterThan(0);
    expect(selected.grounding?.baremPages.length).toBeGreaterThan(0);
  });

  it.each([
    ["mecanică", "A", 1, 1, /impulsului/, "a"],
    ["termodinamică", "B", 2, 3, /motorului Otto/, "c"],
    ["curent continuu", "C", 3, 4, /sarcina electrică/, "d"],
    ["optică", "D", 4, 5, /efectului fotoelectric/, "b"],
  ] as const)(
    "pairs the model's %s question and official key on the correct pages",
    (topic, area, page, keyPage, content, letter) => {
      const selected = selectBaremChatContext(physicsModel, [
        { role: "user", content: `Explică la ${topic} Subiectul I, exercițiul 1` },
      ]);
      expect(selected.grounding).toEqual({
        targetLabel: `aria ${area}, Subiectul I, itemul 1`,
        subjectPages: [page],
        baremPages: [keyPage],
      });
      expect(selected.subjectText).toMatch(content);
      expect(selected.baremText.trim().split(/\s+/)).toEqual(["I.1.", letter, "3p"]);
    },
  );

  it.each([
    ["mecanică", "A", 1, /resort/],
    ["termodinamică", "B", 2, /gaz ideal/],
    ["curent continuu", "C", 3, /tensiunea electromotoare/],
    ["optică", "D", 4, /lentil/],
  ] as const)("locates the physical subject page for %s", (topic, area, page, content) => {
    const selected = selectBaremChatContext(physicsContext, [
      { role: "user", content: `Explică la ${topic} Subiectul I, exercițiul 1` },
    ]);
    expect(selected.grounding).toMatchObject({
      targetLabel: `aria ${area}, Subiectul I, itemul 1`,
      subjectPages: [page],
    });
    expect(selected.subjectText).toMatch(content);
  });

  it("does not invent an item for an ambiguous subpart or substitute another item for a missing one", () => {
    const question = [{ role: "user" as const, content: "Explică punctul b" }];
    expect(selectBaremChatContext(mathContext, question).grounding?.targetLabel).toBe("punctul b");
    expect(buildBaremChatPrompt(evaluationExam, mathContext, question)).toContain(
      "cere elevului subiectul si itemul exact",
    );
    const missing = selectBaremChatContext(mathContext, [{ role: "user", content: "III.99.b" }]);
    expect(missing).toMatchObject({
      subjectText: "",
      baremText: "",
      grounding: { subjectPages: [], baremPages: [] },
    });
  });
});

describe("2 · Handwriting and uncertainty", () => {
  it.each([
    [0.2, "Poza 1, prima linie"],
    [0.9, "Poza 1, ultimul semn este ilizibil"],
  ] as const)("preserves provisional credit for %s confidence and %s", (confidence, studentEvidence) => {
    const grade = fullGrade();
    Object.assign(grade.breakdown[2], { awardedPoints: 7, confidence, studentEvidence });
    grade.rawPoints = 92;
    grade.totalScore = 9.2;
    const ledger = buildScoringLedger(evaluationExam, grade, { imageCount: 1 });
    expect(ledger.rows[2]).toMatchObject({ effectivePoints: 7, needsReview: true, clarification: {} });
    expect(ledger).toMatchObject({ totalPoints: 92, reviewRequired: true });
  });

  it("flags out-of-range evidence and never turns it into a clickable reference", () => {
    const grade = fullGrade();
    grade.breakdown[0].studentEvidence = "Poza 1, Poza 99";
    const reconciled = reconcileGradeResult(grade, evaluationExam, 2);
    expect(reconciled.reviewReasons?.join()).toContain("Poza 99");
    const ledger = buildScoringLedger(evaluationExam, reconciled, { imageCount: 2 });
    expect(ledger.rows[0]).toMatchObject({ photoRefs: [1], needsReview: true });
  });
});

describe("3 · Grading and ledger rules", () => {
  it("accepts only a traceable full-exam breakdown", () => {
    const result = reconcileGradeResult(parseGradeFromText(JSON.stringify(fullGrade())), evaluationExam);

    expect(result.reviewRequired).toBe(false);
  });

  it("reconciles 70 + 20 + 10 for Romanian national evaluation and rejects swapped weights", () => {
    const exam: Exam = { ...evaluationExam, category: "evaluare-nationala", subject: "romana" };
    const grade = {
      totalScore: 10,
      rawPoints: 100,
      confidence: 0.95,
      breakdown: [
        evaluatedItem("Subiectul I", "A", 40),
        evaluatedItem("Subiectul I", "B", 30),
        evaluatedItem("Subiectul al II-lea", "Compunere", 20),
        evaluatedItem("Oficiu", "10 puncte", 10),
      ],
      unclearWorkWarnings: [],
      manualReviewNotes: [],
    };
    expect(reconcileGradeResult(grade, exam, 1).reviewRequired).toBe(false);
    expect(buildScoringLedger(exam, grade).reviewRequired).toBe(false);
    expect(reconcileGradeResult(grade, { ...exam, subject: "matematica" }, 1).reviewRequired).toBe(true);
    grade.breakdown[1] = evaluatedItem("Subiectul I", "B", 20);
    grade.breakdown[2] = evaluatedItem("Subiectul II", "Compunere", 30);
    expect(reconcileGradeResult(grade, exam, 1).reviewRequired).toBe(true);
  });

  it("rejects a plausible total collapsed into one opaque row", () => {
    const result = reconcileGradeResult(
      parseGradeFromText(
        JSON.stringify({
          totalScore: 10,
          rawPoints: 100,
          confidence: 0.95,
          breakdown: [evaluatedItem("Examen complet", "toate", 100)],
          unclearWorkWarnings: [],
          manualReviewNotes: [],
        }),
      ),
      evaluationExam,
    );

    expect(result.reviewRequired).toBe(true);
    expect(result.reviewReasons).toEqual(
      expect.arrayContaining([
        expect.stringContaining("puncte din oficiu"),
        expect.stringContaining("defalcare verificabilă"),
        expect.stringContaining("Subiectele I, II și III"),
      ]),
    );
  });

  it("reconciles an incorrect declared Bac total from the 100-point breakdown", () => {
    const grade = fullGrade();
    grade.breakdown[1].awardedPoints = 23.5;
    expect(reconcileGradeResult(grade, evaluationExam, 1)).toMatchObject({
      rawPoints: 93.5,
      totalScore: 9.35,
      reviewRequired: true,
    });
  });

  it("keeps the actual non-math Olympiad discipline and scoring instructions", () => {
    const olympiad: Exam = {
      ...evaluationExam,
      category: "olympiad",
      subject: "fizica",
      profile: "Clasa a X-a",
      olympiadSubject: "astronomie-si-astrofizica",
    };
    const prompt = buildGradePrompt(olympiad, { examId: olympiad.id, subjectText: "", baremText: "" });
    expect(prompt).toContain("Astronomie");
    expect(prompt).toContain("proportional");
    expect(prompt).not.toMatch(/Matematic[ăa]|Bacalaureat|arii tematice/i);
  });

  it("applies the subject validator separately from point reconciliation", () => {
    const exam: Exam = { ...evaluationExam, subject: "informatica" };
    const result = fullGrade();
    const addReview = vi.fn();
    const input = { exam, result, assessedItems: result.breakdown.slice(0, -1), addReview };
    validateSubjectGrade(input);
    expect(addReview).toHaveBeenCalledWith(expect.stringContaining("algoritm"));
    expect(buildScoringLedger(exam, result).reviewReasons.join()).toContain("algoritm");
    addReview.mockClear();
    result.breakdown[0].feedback = "Ieșirea algoritmului este corectă.";
    validateSubjectGrade(input);
    expect(addReview).not.toHaveBeenCalled();
  });

  it("narrows only the confirmed criterion and preserves AI provenance, remaining uncertainty and notes", () => {
    const grade = fullGrade();
    grade.breakdown[2].confidence = grade.breakdown[3].confidence = 0.3;
    grade.manualReviewNotes = ["Verifică ordinea paginilor."];
    const ledger = buildScoringLedger(evaluationExam, grade, { imageCount: 1 });
    expect(ledger).toMatchObject({ confirmedMinPoints: 70, confirmedMaxPoints: 100 });
    const first = clarifyLedgerRow(ledger, ledger.rows[2].id, "incorrect");
    expect(first).toMatchObject({ confirmedMinPoints: 70, confirmedMaxPoints: 85, totalPoints: 85 });
    const edited = adjustLedgerRow(first, first.rows[2].id, 6);
    expect(edited.rows[2]).toMatchObject({
      aiAwardedPoints: 15,
      effectivePoints: 6,
      provenance: "student-adjusted",
    });
    expect(edited.rows[3]).toBe(ledger.rows[3]);
    expect(edited.reviewReasons).toContain(grade.manualReviewNotes[0]);
    expect(edited.strengths.some((row) => row.provenance === "official-automatic")).toBe(false);
  });
});

describe("4 · Tutoring and grounding", () => {
  it("includes a single explanation-focused pedagogical approach", () => {
    const prompt = buildBaremChatPrompt(evaluationExam, mathContext, [
      { role: "user", content: "Explică Subiectul III, 2.b" },
    ]);

    expect(prompt).toContain("Explica rationamentul gradual");
    expect(prompt).toContain("fara salturi importante");
    expect(prompt).toContain("verificarea rezultatului fata de baremul oficial");
    expect(prompt).toContain("Adapteaza nivelul la intrebarea elevului");
  });

  it("does not expose tutoring mode controls in the prompt", () => {
    const prompt = buildBaremChatPrompt(evaluationExam, mathContext, [
      { role: "user", content: "Ajută-mă cu Subiectul III, 2.b" },
    ]);

    expect(prompt).not.toContain("ADAPTARE AUTOMATA");
    expect(prompt).not.toContain("INDICIU");
    expect(prompt).not.toContain("Mod pedagogic activ:");
  });

  it("includes section marker instructions for structured output", () => {
    const prompt = buildBaremChatPrompt(evaluationExam, mathContext, [
      { role: "user", content: "Explică Subiectul III, 2.b" },
    ]);

    expect(prompt).toContain("[IDEA]");
    expect(prompt).toContain("[PASI]");
    expect(prompt).toContain("[VERIFICARE]");
    expect(prompt).toContain("[DEFINITIE]");
    expect(prompt).toContain("[ATENTIE]");
    expect(prompt).toContain("[PUNCTAJ]");
  });

  it("keeps complete alternating turns and the seventh user question", () => {
    const history = Array.from({ length: 13 }, (_, index) => ({
      role: index % 2 === 0 ? ("user" as const) : ("assistant" as const),
      content: String(index),
    }));
    const messages = chatRequestMessages(history);
    expect(messages).toEqual(history.slice(2));
    expect(baremChatRequestSchema.safeParse({ examId: evaluationExam.id, messages }).success).toBe(true);
  });
});

describe("5 · Deterministic tools and operations", () => {
  it("executes the right-hand pseudocode column of 2027 MI Model II.1.a against the official answer", () => {
    const column = miModel.subjectText.split("SUBIECTUL al II-lea")[1].split("2.   Un graf")[0];
    const instructions = column
      .split("\n")
      .flatMap((line) => line.match(/(?:citeşte x,y|nß1|[┌│└].*|scrie n)\s*$/)?.[0] ?? []);
    const result = tracePseudocode(instructions.join("\n"), [11, 2]);
    expect(result).toMatchObject({ output: "2048", haltedReason: "completed" });
    expect(miModel.baremText).toContain(`1. a. Răspuns corect: ${result.output}`);
    expect(
      result.traceTable.filter((row) => row.instruction === "n←n*y").map((row) => row.variables.n),
    ).toEqual([2, 8, 2048]);
  });

  it("checks algebraic alternatives and supplies a witness for an invalid identity", () => {
    expect(checkMathEquivalence("(x+1)^2", "x^2+2*x+1").equivalent).toBe(true);
    expect(checkMathEquivalence("sqrt(x^2)", "x", "x > 0").equivalent).toBe(true);
    expect(checkMathEquivalence("sqrt(x^2)", "x").counterexample).toEqual({
      x: -1,
      student: 1,
      expected: -1,
    });
  });

  it("checks the 400-word boundary and the Bac essay rubric weights", () => {
    expect(checkRomanianEssayConstraints("cuvânt ".repeat(399)).meetsMinimum).toBe(false);
    const essay = checkRomanianEssayConstraints("cuvânt ".repeat(400));
    expect(essay.meetsMinimum).toBe(true);
    expect(essay.checklist.map((group) => group.points)).toEqual([18, 12]);
  });

  it("checks SI conversion and tolerance only for compatible dimensions", () => {
    const options = { relativeTolerance: 0.01 };
    expect(checkPhysicsAnswer("1.005 kN", "1000 kg*m/s^2", options).correct).toBe(true);
    expect(checkPhysicsAnswer("1.02 kN", "1000 N", options).correct).toBe(false);
    expect(checkPhysicsAnswer("1 kJ", "1000 N", options).correct).toBe(false);
  });

  it("acquires a grading slot, enforces capacity, and releases it exactly once", async () => {
    vi.stubEnv("AI_MAX_CONCURRENT_GRADING", "1");
    vi.stubGlobal("iabacuAiCapacity", undefined);
    try {
      const { acquireAiSlot, getAiCapacitySnapshot } = await import("@/lib/ai-capacity");
      const slot = acquireAiSlot("grading");
      if (!slot.ok) throw new Error("Missing first slot");
      try {
        expect(getAiCapacitySnapshot()).toMatchObject({ active: 1, grading: 1 });
        expect(acquireAiSlot("grading")).toMatchObject({ ok: false, response: { status: 503 } });
      } finally {
        slot.release();
      }
      slot.release();
      expect(getAiCapacitySnapshot()).toMatchObject({ active: 0, grading: 0 });
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});
