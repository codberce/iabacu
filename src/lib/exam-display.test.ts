import { describe, expect, it } from "vitest";
import { bacExams, exams, nationalEvaluationExams } from "@/lib/exams";
import { formatExamWorkspaceHeading } from "./exam-display";

describe("workspace headings", () => {
  it("distinguishes all 26 Bac 2027 models by subject and variant", () => {
    const models = bacExams.filter((exam) => exam.year === 2027 && exam.sessionType === "model");
    const headings = models.map(formatExamWorkspaceHeading);
    expect(models).toHaveLength(26);
    expect(new Set(headings.map(({ primary }) => primary)).size).toBe(26);
    expect(headings.every(({ secondary }) => secondary === "Bac 2027 · Model oficial")).toBe(true);
    expect(headings).toContainEqual({ primary: "Matematică · Mate-Info", secondary: "Bac 2027 · Model oficial" });
    expect(JSON.stringify(headings)).not.toMatch(/_|noiembrie/);
  });

  it("keeps all catalog records distinguishable, including overlapping legacy sessions", () => {
    const groups = Object.groupBy(exams, (exam) => {
      const { primary, secondary } = formatExamWorkspaceHeading(exam);
      return `${primary} · ${secondary}`.toLocaleLowerCase("ro");
    });
    const collisions = Object.values(groups).filter((group) => group!.length > 1);
    expect(collisions.map((group) => group!.map((exam) => exam.id))).toEqual([]);
  });

  it("names the EN subject and distinguishes simulations by month", () => {
    const exam = nationalEvaluationExams.find((item) => item.id === "en-matematica-2026-simulation-nationala-martie")!;
    expect(formatExamWorkspaceHeading(exam)).toEqual({
      primary: "Evaluarea Națională · Matematică",
      secondary: "EN 2026 · Simulare · martie",
    });
  });

  it("uses the competition name and Roman grade alongside the stage", () => {
    const exam = exams.find((item) => item.olympiadSubject === "fizica" && item.profile.endsWith("10-a"))!;
    expect(formatExamWorkspaceHeading(exam)).toEqual({
      primary: "Olimpiada de Fizică · Clasa a X-a",
      secondary: `${exam.year} · ${exam.sessionLabel}`,
    });
  });
});
