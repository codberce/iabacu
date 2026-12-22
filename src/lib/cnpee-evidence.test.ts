import { describe, expect, it } from "vitest";
import reports from "@/data/cnpee-evidence.json";
import { cnpeeEvidenceSchema, getCnpeeEvidenceForExam, listCnpeeEvidence } from "./cnpee-evidence";
import { getExamById } from "./exams";

describe("Ministry evidence", () => {
  it("validates the whole registry and resolves only canonical papers", () => {
    expect(listCnpeeEvidence()).toEqual(reports);
    const citations = new Set<string>();
    for (const entry of reports) {
      const exam = getExamById(entry.examId);
      expect(exam?.id).toBe(entry.examId);
      expect(exam?.year).toBe(entry.reportYear);
      expect(entry.pageRef).toMatch(/^PDF, pp?\. \d/);
      expect(entry.findings.join(" ")).not.toContain("%");
      citations.add([entry.examId, entry.sourceUrl, entry.pageRef].join("|"));
      expect(getCnpeeEvidenceForExam(entry.examId)).toContainEqual(entry);
    }
    expect(citations.size).toBe(reports.length);
  });

  it("keeps the March analyses separate from later simulations, reserves and final results", () => {
    for (const id of ["bac-2024-simulation-simulare-nationala", "romana-2024-simulation-simulare-nationala",
      "fizica-2024-simulation", "informatica-2024-simulation-simulare-nationala"]) {
      expect(getCnpeeEvidenceForExam(id)[0].sourceUrl).toContain("simulare_bacalaureat24_CNPEE.pdf");
    }
    for (const subject of ["romana", "matematica"]) {
      expect(getCnpeeEvidenceForExam(`en-${subject}-2026-simulation-nationala-martie`)[0].sourceUrl)
        .toContain("Analiza_itemi_Simulare_");
      expect(getCnpeeEvidenceForExam(`en-${subject}-2026-simulation-nationala-aprilie`)).toEqual([]);
      expect(getCnpeeEvidenceForExam(`en-${subject}-2026-reserve-05`)).toEqual([]);
    }
    for (const id of ["en-romana-2026-final-03", "en-matematica-2026-final-01"]) {
      const [entry] = getCnpeeEvidenceForExam(id);
      expect(entry.sourceUrl).toContain("rezultate_finale.pdf");
      expect(entry.scopeNote).toContain("fără defalcare pe variante sau itemi");
    }
    expect(getCnpeeEvidenceForExam("missing")).toEqual([]);
  });

  it.each([
    { sourceUrl: "https://edu.ro.example.org/sites/default/files/report.pdf" },
    { sourceUrl: "https://other.example@edu.ro/sites/default/files/report.pdf" },
    { sourceUrl: "http://www.edu.ro/sites/default/files/report.pdf" },
    { sourceUrl: "https://edu.ro/sites/default/files/report.pdf?student=abc" },
    { sourceUrl: "https://edu.ro/sites/default/files/report.pdf#student=abc" },
    { sourceUrl: "malformed" },
    { sourceUrl: "https://edu.ro/" },
    { pageRef: "PDF, p. 0" },
    { issuer: "Unknown" }, { pageRef: " " }, { scopeNote: "" }, { reportYear: 2024.5 },
    { findings: [] }, { findings: [" "] }, { studentId: "id" },
  ])("rejects incomplete or untrusted metadata %j", (change) => {
    expect(cnpeeEvidenceSchema.safeParse({ ...reports[0], ...change }).success).toBe(false);
  });
});
