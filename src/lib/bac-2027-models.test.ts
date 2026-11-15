import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import resources from "@/data/bac-2027-resources.json";
import { bacExams, bacYears } from "./exams";
import { getExamVariants } from "./exam-variants";
import { currentBacYear } from "./seo";

const models = bacExams.filter((exam) => exam.year === 2027);

describe("official 2027 Bac models", () => {
  it("covers every supported subject and profile without duplicate IDs", () => {
    const expected = { romana: 5, matematica: 4, istorie: 1, biologie: 2, chimie: 2, fizica: 2, geografie: 1, informatica: 4, economie: 1, filosofie: 1, logica: 1, psihologie: 1, sociologie: 1 };
    expect(models).toHaveLength(26);
    expect(new Set(models.map((exam) => exam.id)).size).toBe(26);
    for (const [subject, count] of Object.entries(expected)) {
      expect(models.filter((exam) => exam.subject === subject), subject).toHaveLength(count);
    }
    expect(bacYears[0]).toBe(2027);
    expect(currentBacYear).toBe(2027);
  });

  it("provides official papers, rubrics and study context for every model", () => {
    for (const exam of models) {
      expect(exam.sessionType).toBe("model");
      expect(exam.sourceKind).toBe("ministry");
      expect(exam.sourceUrl).toMatch(/^https:\/\/subiecte.edu.ro\/2027\//);
      expect(exam.baremSourceUrl).toContain("bar_model");
      const context = JSON.parse(readFileSync(exam.contextPath, "utf8"));
      expect(context.examId).toBe(exam.id);
      expect(context.subjectText).toContain("2027");
      expect(context.baremText).toContain("2027");
      if (exam.profile !== "General") expect(getExamVariants(exam).length, exam.profile).toBeGreaterThan(0);
    }
  });

  it("includes all nine mother-tongue models and fourteen competency packages", () => {
    expect(resources.motherTongue).toHaveLength(9);
    expect(resources.competencies).toHaveLength(14);
    expect(new Set(resources.competencies.map((item) => item.url)).size).toBe(14);
    for (const item of resources.motherTongue) {
      expect(item.examPdfPath).toMatch(/^\/exams\/2027\/.+-subiect.pdf$/);
      expect(item.baremPdfPath).toMatch(/^\/exams\/2027\/.+-barem.pdf$/);
      expect(item.sha256.exam).toMatch(/^[a-f0-9]{64}$/);
      expect(item.sha256.barem).toMatch(/^[a-f0-9]{64}$/);
    }
    expect(resources.competencies.every((item) => item.url.startsWith("https://subiecte.edu.ro/2027/") && item.url.endsWith(".zip"))).toBe(true);
  });
});
