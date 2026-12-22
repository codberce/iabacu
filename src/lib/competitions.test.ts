import { describe, expect, it } from "vitest";
import {
  getOlympiadArchiveAvailability,
  getOlympiadStage,
  getOlympiadDocumentGrades,
  getOlympiadDocuments,
  getOlympiadWorkspace,
  getOlympiadWorkspaces,
  olympiadCounties,
  olympiadDocuments,
  olympiadExams,
  olympiadGrades,
  olympiadWorkspaces,
  olympiadYears,
} from "@/lib/competitions";
import { olympiadSubjects } from "@/lib/olympiad-subjects";

describe("competition archive", () => {
  it("uses descending years from the mathematics archive", () => {
    expect(olympiadYears).toEqual([...olympiadYears].sort((a, b) => b - a));
    expect(olympiadYears[0]).toBe(2026);
    expect(olympiadYears.at(-1)).toBe(2013);
  });

  it("lists every county and Bucharest alphabetically", () => {
    expect(olympiadCounties).toHaveLength(42);
    expect(olympiadCounties).toEqual(
      [...olympiadCounties].sort(new Intl.Collator("ro").compare),
    );
  });

  it("only resolves supported stages", () => {
    expect(getOlympiadStage("judeteana")?.name).toBe("Județeană");
    expect(getOlympiadStage("necunoscuta")).toBeUndefined();
  });

  it("contains validated documents for every competition stage", () => {
    expect(olympiadDocuments.length).toBeGreaterThan(5_000);
    expect(new Set(olympiadDocuments.map((document) => document.stage))).toEqual(
      new Set(["locala", "judeteana", "nationala"]),
    );
    expect(
      olympiadDocuments.every(
        (document) =>
          document.pdfPath.endsWith(".pdf") && document.sha256.length === 64,
      ),
    ).toBe(true);
  });

  it("integrates every configured olympiad subject", () => {
    const documentSubjects = olympiadSubjects.filter((subject) => subject.mode === "documents");
    const platformSubjects = olympiadSubjects.filter((subject) => subject.mode === "platform");

    expect(documentSubjects.every((subject) =>
      olympiadDocuments.some((document) => document.olympiadSubject === subject.id) &&
      olympiadExams.some((exam) => exam.olympiadSubject === subject.id),
    )).toBe(true);
    expect(platformSubjects.every((subject) =>
      olympiadExams.some((exam) => exam.olympiadSubject === subject.id && exam.platform),
    )).toBe(true);
  });

  it("includes the imported local olympiad history", () => {
    const localYears = new Set(
      olympiadDocuments
        .filter((document) => document.stage === "locala" && document.olympiadSubject === "matematica")
        .map((document) => document.year),
    );
    expect(localYears).toEqual(
      new Set([2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]),
    );
  });

  it("uses common local papers when a county has no specific workspace", () => {
    expect(getOlympiadWorkspaces({
      stage: "locala",
      year: 2021,
      county: "Alba",
      grade: 9,
    })[0]).toMatchObject({
      county: "Alba",
      exam: { title: expect.stringContaining("material comun pentru Alba") },
    });
  });

  // The old all-counties assertion rewarded returning the first other county.
  it("does not substitute named counties or unlabeled Bucharest papers", () => {
    for (const year of [2025, 2026]) {
      expect(getOlympiadWorkspaces({ stage: "locala", year, county: "Alba", grade: 9 })).toEqual([]);
      expect(getOlympiadArchiveAvailability("locala", 9, year, "Alba").hasWorkspace).toBe(false);
    }
    const [common] = getOlympiadWorkspaces({ stage: "locala", year: 2021, county: "Alba", grade: 9 });
    expect(common.subjectDocument.county).toBeUndefined();
    expect(common.solutionDocument.county).toBeUndefined();
    expect(common.subjectDocument.title).toContain("etapa_ii_cls_09_subiecte");
    expect(getOlympiadArchiveAvailability("locala", 9, 2021, "Alba").shared).toBe(true);
  });

  it("agrees with the source documents and route provenance across the county matrix", () => {
    for (const grade of olympiadGrades) {
      for (const year of olympiadYears) {
        const documents = getOlympiadDocuments({ stage: "locala", year, grade });
        const byCounty = Object.groupBy(documents, (document) => document.county ?? "");
        const available = getOlympiadWorkspaces({ stage: "locala", year, grade });
        for (const county of olympiadCounties) {
          const cell = getOlympiadArchiveAvailability("locala", grade, year, county);
          const exact = available.some((workspace) => workspace.county === county);
          const shared = !exact && [2021, 2022].includes(year) && available.some((item) => !item.county);
          const [paper] = getOlympiadWorkspaces({ stage: "locala", year, grade, county });
          expect(cell).toEqual({
            documentCount: byCounty[county]?.length ?? 0,
            hasWorkspace: exact || shared,
            shared,
          });
          expect(Boolean(paper)).toBe(cell.hasWorkspace);
          if (paper) {
            expect(paper.subjectDocument.county).toBe(shared ? undefined : county);
            expect(paper.solutionDocument.county).toBe(shared ? undefined : county);
          }
        }
      }
    }
  });

  it("pairs the Ministry's 2026 papers within each package and excludes TIC resources", () => {
    const ministry = olympiadDocuments.filter((document) =>
      document.sourceUrl.startsWith("https://subiecte.edu.ro/2026/olimpiade/"),
    );
    const used = new Set<string>();
    for (const { subjectDocument, solutionDocument, grade, exam } of olympiadWorkspaces) {
      if (!subjectDocument.sourceUrl.startsWith("https://subiecte.edu.ro/2026/olimpiade/")) continue;
      expect(exam.sourceKind).toBe("ministry");
      expect(subjectDocument.kind).toBe("subject");
      expect(solutionDocument.kind).toBe("solution");
      expect(subjectDocument.sourceUrl).toBe(solutionDocument.sourceUrl);
      expect(subjectDocument.pairKey).toBe(solutionDocument.pairKey);
      expect(subjectDocument.sha256).not.toBe(solutionDocument.sha256);
      expect(getOlympiadDocumentGrades(subjectDocument)).toContain(grade);
      expect(getOlympiadDocumentGrades(solutionDocument)).toContain(grade);
      used.add(subjectDocument.id);
      used.add(solutionDocument.id);
    }
    expect(ministry.length).toBeGreaterThanOrEqual(280);
    expect(ministry.filter((item) => !used.has(item.id)).map((item) => item.title).sort())
      .toEqual(["concentric numbers", "modelCulegere"]);
  });

  it.each([
    ["10 subiect OJG 2026 LRO", "10 barem OJG 2026", [10]],
    ["12 subiect OJG 2026 LMA", "12 barem OJG 2026", [12]],
    ["Franceza 10B var", "Franceza 10B bar", [10]],
    ["SP 11IB var judet", "SP 11IB bar judet", [11]],
    ["OJChimie clasa 7 2026 Subiecte LRO", "OJChimie clasa 7 2026 Barem", [7]],
    ["SUBIECTE 9 OJB 2026", "BAREM 9 OJB 2026", [9]],
    ["OJL2026 Subiecte Ex2", "OJL2026 Bareme", [7, 8]],
    ["OJ 10 B engleza 2026 oral", "ASSESSMENT FORM FOR ORAL", [10]],
    ["OJAA 2026 Juniori Subiect", "OJAA 2026 Juniori Barem", [5, 6, 7, 8]],
  ] as const)("keeps %s in the matching grades and track", (title, rubric, grades) => {
    const papers = olympiadWorkspaces.filter((item) => item.subjectDocument.title === title);
    expect(papers.map((item) => item.grade)).toEqual(grades);
    for (const paper of papers) {
      expect(paper.solutionDocument.title).toBe(rubric);
      expect(getOlympiadWorkspace(paper.subjectDocument.id, paper.grade)?.exam.id).toBe(paper.exam.id);
    }
  });

  it("filters archives to the selected high-school grade", () => {
    const documents = getOlympiadDocuments({
      stage: "nationala",
      year: 2026,
      grade: 9,
    });
    expect(documents).toHaveLength(1);
    expect(documents.every((document) => document.grade === 9)).toBe(true);
    expect(
      getOlympiadDocumentGrades(
        olympiadDocuments.find((document) => document.grade === 5)!,
      ),
    ).toEqual([5]);

    const workspace = getOlympiadWorkspace(documents[0].id, 9);
    expect(workspace?.exam.title).toBe("Națională 2026");
    expect(workspace?.exam.id).toMatch(/^olimpiada-9-/);
    expect(workspace?.exam.examPdfPath).toMatch(/\.pdf$/);
    expect(workspace?.exam.baremPdfPath).toMatch(/\.pdf$/);
  });

  it("includes every olympiad class from V through XII", () => {
    expect(olympiadGrades).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
    expect(new Set(olympiadWorkspaces.map((workspace) => workspace.grade))).toEqual(
      new Set(olympiadGrades),
    );
  });

  it("infers grades from numeric, Roman numeral, and grouped filenames", () => {
    const document = (title: string) => ({
      ...olympiadDocuments[0],
      grade: undefined,
      title,
    });

    expect(getOlympiadDocumentGrades(document("10-OLM-Barem-V2"))).toEqual([10]);
    expect(getOlympiadDocumentGrades(document("9sb_onm_locala"))).toEqual([9]);
    expect(getOlympiadDocumentGrades(document("12barem_onm"))).toEqual([12]);
    expect(getOlympiadDocumentGrades(document("Clasa a VII-a barem"))).toEqual([7]);
    expect(getOlympiadDocumentGrades(document("Subiecte gimnaziu"))).toEqual([
      5, 6, 7, 8,
    ]);
    expect(getOlympiadDocumentGrades(document("Subiecte 5-12"))).toEqual(
      olympiadGrades,
    );
    expect(getOlympiadDocumentGrades(document("Clasele VII-X"))).toEqual([
      7, 8, 9, 10,
    ]);
  });

  it("pairs local subject and barem abbreviations as separate documents", () => {
    const workspace = olympiadWorkspaces.find(
      (item) =>
        item.grade === 5 &&
        item.year === 2025 &&
        item.county === "Covasna",
    );

    expect(workspace?.subjectDocument.title).toContain("sub RO");
    expect(workspace?.solutionDocument.title).toContain("sol RO");
    expect(workspace?.exam.examPdfPath).not.toBe(workspace?.exam.baremPdfPath);
  });

  it("keeps olympiad names concise and never exposes import paths", () => {
    expect(
      olympiadWorkspaces.every(
        (workspace) =>
          !workspace.exam.title.includes(workspace.exam.profile.split(",")[0]) &&
          !/contents-|clasa-\d|pdf-|source-/i.test(workspace.exam.sessionLabel),
      ),
    ).toBe(true);
  });

  it("does not present an unpaired subject as its own barem", () => {
    const unpairedReuse = olympiadWorkspaces
      .filter(
        (workspace) =>
          workspace.subjectDocument.id === workspace.solutionDocument.id &&
          workspace.subjectDocument.kind !== "combined",
      )
      .map((workspace) => ({
        subject: workspace.olympiadSubject,
        title: workspace.subjectDocument.title,
        barem: workspace.solutionDocument.title,
      }));

    expect(unpairedReuse).toEqual([]);
  });

  it("uses the published German subject-and-barem files, not student papers", () => {
    const germanDocuments = olympiadDocuments.filter(
      (document) => document.olympiadSubject === "limba-germana-moderna",
    );

    expect(germanDocuments).toHaveLength(6);
    expect(germanDocuments.every((document) => document.kind === "combined")).toBe(true);
    expect(germanDocuments.every((document) => /Barem-(?:gimnaziu|liceu)/.test(document.sourceUrl))).toBe(true);
    expect(germanDocuments.every((document) => !/-site\.pdf$/.test(document.sourceUrl))).toBe(true);
  });

  it("only publishes direct CyberEDU competition links", () => {
    const cyberExams = olympiadExams.filter(
      (exam) => exam.olympiadSubject === "securitate-cibernetica",
    );

    expect(cyberExams).toHaveLength(4);
    expect(cyberExams.every((exam) => exam.platform?.url.includes("/competition/"))).toBe(true);
    expect(cyberExams.every((exam) => !exam.platform?.url.endsWith("/trainings"))).toBe(true);
  });
});
