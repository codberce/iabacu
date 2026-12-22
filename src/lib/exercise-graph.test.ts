// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bacExams, nationalEvaluationExams } from "./exams";
import { splitContextPages } from "./page-grounded-context";
import {
  formatCanonicalExerciseUri,
  getExamExerciseGraph,
  getExerciseGraphStats,
  resolveExerciseAnchor,
  searchExerciseGraph,
} from "./exercise-graph";

function pages(text: string) {
  return new Map(splitContextPages(text).map(({ page, text }) =>
    [page, text.replace(/[\p{Cc}\s]+/gu, " ")]));
}

describe("canonical exercise graph", () => {
  it("grounds each unique exercise and its criterion on the printed source pages", () => {
    const papers = [
      ...bacExams.filter((exam) => exam.contextPath.includes("/official-202") ||
        /^(bac-2026-|romana-2026-final-)/.test(exam.id)),
      ...nationalEvaluationExams.filter(({ year }) => year >= 2024 && year <= 2026),
    ];
    expect(papers.filter((exam) => exam.year === 2027)).toHaveLength(26);
    const uris = new Set<string>();
    for (const exam of papers) {
      const pair = JSON.parse(readFileSync(exam.contextPath, "utf8"));
      const subject = pages(pair.subjectText);
      const barem = pages(pair.baremText);
      const nodes = getExamExerciseGraph(exam.id);
      expect(nodes.length, exam.id).toBeGreaterThan(2);
      for (const node of nodes) {
        expect(node.uri).toBe(formatCanonicalExerciseUri(exam.id, node.itemKey));
        expect(uris.has(node.uri)).toBe(false);
        uris.add(node.uri);
        expect(node.verificationState).toBe("extracted");
        expect(node.points, node.uri).toBeGreaterThan(0);
        if (node.sharedStem) expect([...subject.values()].join(" "), node.uri).toContain(node.sharedStem);
        expect(node.statementExcerpt.trim()).toBeTruthy();
        expect(node.rubricExcerpt.trim()).toBeTruthy();
        expect(subject.get(node.subjectPage), node.uri).toContain(node.statementExcerpt);
        expect(barem.get(node.baremPage), node.uri).toContain(node.rubricExcerpt);
      }
      // Physics publishes four 45-point options. Candidates choose two.
      expect(nodes.reduce((total, node) => total + (node.points ?? 0), 0), exam.id)
        .toBe(exam.subject === "fizica" ? 180 : 90);
    }
    expect(getExerciseGraphStats()).toEqual({ examCount: papers.length, exerciseCount: uris.size });
  });

  it.each(["matematica-2027-model-mate-info", "bac-2026-model-model-oficial"])(
    "distinguishes repeated subpart letters on different pages of %s", (examId) => {
      const first = resolveExerciseAnchor(examId, "#III.1.b");
      const second = resolveExerciseAnchor(examId, "III.2.b");
      expect(first).toMatchObject({
        subjectPage: 1, baremPage: 2, section: "III", itemNumber: 1, subpart: "b", points: 5,
      });
      expect(first?.statementExcerpt).toContain("tangent");
      expect(second).toMatchObject({
        subjectPage: 2, baremPage: 2, itemNumber: 2, subpart: "b",
        uri: `/exam/${examId}#III.2.b`, label: "Subiectul III, 2.b",
      });
      expect(first?.sharedStem).toContain("funcția");
      expect(second?.sharedStem).toContain("funcția");
      expect(first?.sharedStem).not.toBe(second?.sharedStem);
      expect(first?.rubricExcerpt).not.toBe(second?.rubricExcerpt);
      expect(resolveExerciseAnchor(examId, "#III.b")).toBeUndefined();
      expect(resolveExerciseAnchor(examId, "#page=2")).toBeUndefined();
    },
  );

  it("preserves Romanian sections and the EN cover sheet in physical page numbers", () => {
    const id = "romana-2027-model-real-tehnologic";
    expect(resolveExerciseAnchor(id, "#I.A.1")).toMatchObject({ points: 6, subjectPage: 1 });
    expect(resolveExerciseAnchor(id, "#I.B")).toMatchObject({ subjectPage: 2, baremPage: 1, points: 20 });
    expect(resolveExerciseAnchor(id, "#III")?.points).toBe(30);
    expect(resolveExerciseAnchor("en-matematica-2026-final-01", "#III.1.b"))
      .toMatchObject({ subjectPage: 5, baremPage: 1, points: 3 });
    expect(resolveExerciseAnchor("en-romana-2026-final-03", "#II"))
      .toMatchObject({ subjectPage: 9, baremPage: 3, points: 20 });
  });

  it("keeps centered chemistry table rows and the repeated Romanian rubric number aligned", () => {
    const chemistry = resolveExerciseAnchor("chimie-2027-model-anorganica", "II.C.3");
    expect(chemistry?.rubricExcerpt).toContain("molecula de clor");
    expect(chemistry?.rubricExcerpt).not.toContain("sodiu");
    const march = resolveExerciseAnchor("en-romana-2026-simulation-nationala-martie", "I.B.7");
    expect(march?.rubricExcerpt).toContain("propozițiilor subordonate");
  });

  it("matches words in statements, stems and marking guides without accents", () => {
    expect(searchExerciseGraph("matrice inversabila", 1)[0].itemKey).toBe("II.1.b");
    expect(searchExerciseGraph("functie tangenta", 2)).toHaveLength(2);
    expect(searchExerciseGraph("III.2.b", 1)[0].itemKey).toBe("III.2.b");
    expect(searchExerciseGraph("")).toEqual([]);
    expect(getExamExerciseGraph("missing")).toEqual([]);
  });
});
