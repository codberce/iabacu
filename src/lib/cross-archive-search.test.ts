// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exams, getExamById } from "./exams";
import { getExerciseGraphStats, resolveExerciseAnchor } from "./exercise-graph";
import { createArchiveSearch, parseArchiveQuery, type ArchiveSearchIndex } from "./cross-archive-search";

const index: ArchiveSearchIndex = JSON.parse(readFileSync("public/search/archive-search-index.json", "utf8"));
const search = createArchiveSearch(index);

describe("cross-archive index", () => {
  it("covers the active catalog, including platform tasks, and every canonical exercise", () => {
    expect(index.papers.map(([id]) => id).sort()).toEqual(exams.map((exam) => exam.id).sort());
    expect(Object.values(index.exercises).flat()).toHaveLength(getExerciseGraphStats().exerciseCount);
    for (const [examId, entries] of Object.entries(index.exercises)) {
      for (const [itemKey, page] of entries) expect(resolveExerciseAnchor(examId, itemKey)?.subjectPage).toBe(page);
    }
  });

  it.each([
    ["mate m1 model 2027", "matematica-2027-model-mate-info"],
    ["matematică mate-info 2026 iunie", "bac-2026-final-sesiunea-iunie-iulie"],
    ["m2 2027", "matematica-2027-model-stiintele-naturii"],
    ["mate științe 2026 iunie", "matematica-2026-final-stiintele-naturii"],
    ["mate tehnologic 2027", "matematica-2027-model-tehnologic"],
    ["română uman 2026 iunie", "romana-2026-final-uman-pedagogic"],
    ["romana real model 2027", "romana-2027-model-real-tehnologic"],
    ["fiz 2025 iunie", "fizica-2025-final"],
    ["info mate-info 2027 pascal", "informatica-2027-model-mi-pascal"],
    ["mate 2025 toamna", "bac-2025-autumn-sesiunea-august"],
    ["mate 2025 august", "bac-2025-autumn-sesiunea-august"],
    ["mate 2026 rezerva", "bac-2026-reserve-rezerva-iunie-iulie"],
    ["romana 2026 specială", "romana-2026-special-sesiunea-speciala"],
    ["en mate 2026 simulare martie", "en-matematica-2026-simulation-nationala-martie"],
    ["evaluarea națională română 2024", "en-romana-2024-final-03"],
  ])("ranks the matching paper first for %s", (query, id) => {
    expect(search(query)[0]?.href).toBe(`/exam/${id}`);
  });

  it("uses the exam year and never matches a model by publication date", () => {
    const hits = search("mate 2025 model", 50);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((hit) => getExamById(hit.examId)?.year === 2025)).toBe(true);
    expect(search("2028 mate")).toEqual([]);
  });

  it.each(["9", "clasa 9", "IX", "clasa a IX-a"])("recognizes %s and resolves olympiad stages", (grade) => {
    expect(search(`ONI 2026 ${grade}`)[0].examId).toMatch(/^olimpiada-informatica-nationala-2026-9-/);
    expect(search(`OJM ${grade} 2026`)[0].examId).toMatch(/^olimpiada-9-judeteana-2026-/);
    expect(search(`olimpiada mate locală Cluj ${grade} 2026`)[0].examId).toContain("locala-2026-cluj");
    expect(parseArchiveQuery(`olimpiadă județeană fizică ${grade}`))
      .toMatchObject({ stage: "judeteana", subject: "fizica", grade: 9 });
  });

  it("takes full-text and exact item searches straight to their anchors", () => {
    expect(search("matrice inversabilă 2026", 1)).toMatchObject([{
      href: "/exam/bac-2026-model-model-oficial#II.1.b", subjectPage: 1,
    }]);
    expect(search("mate-info 2027 III.2.b")[0].href).toBe("/exam/matematica-2027-model-mate-info#III.2.b");
    expect(search("romana real 2027 #II")[0].href).toBe("/exam/romana-2027-model-real-tehnologic#II");
    expect(search("  ")).toEqual([]);
    expect(search("mate", 0)).toEqual([]);
  });
});
