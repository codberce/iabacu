import { describe, expect, it } from "vitest";
import { groupExamsByYear } from "./exam-grouping";

describe("standalone exam grouping", () => {
  it("orders years and exams without mutating the input or breaking ties", () => {
    const exams = Object.freeze([
      { id: "older", year: 2025, order: 0 },
      { id: "last", year: 2026, order: 2 },
      { id: "first", year: 2026, order: 1 },
      { id: "tie", year: 2026, order: 1 },
    ]);
    expect(groupExamsByYear(exams)).toEqual([
      { year: 2026, exams: [exams[2], exams[3], exams[1]] },
      { year: 2025, exams: [exams[0]] },
    ]);
    expect(groupExamsByYear([])).toEqual([]);
  });
});
