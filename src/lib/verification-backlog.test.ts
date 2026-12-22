import { quarantineForTest } from "@/test/quarantine";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import VerificationPage from "@/app/arhiva/verificare/page";
import index from "@/data/olympiad-subject-index.json";
import {
  getOlympiadArchiveAvailability,
  olympiadCounties,
  olympiadDocuments,
  olympiadExams,
  olympiadGrades,
  olympiadYears,
} from "./competitions";
import { KNOWN_RUBRIC_MISMATCHES, ZERO_SHA256 } from "./document-integrity";
import { bacExams, nationalEvaluationExams } from "./exams";
import { currentBacYear, subjectSeo } from "./seo";
import { buildArchivalContributionUrl, getVerificationBacklog } from "./verification-backlog";

afterEach(cleanup);

const { bac, nationalEvaluation, quarantined, olympiads } = getVerificationBacklog();

describe("archive verification", () => {
  it("counts canonical papers once, grouping missing checksums by paper rather than by file", () => {
    expect(bac.total).toBe(bacExams.length);
    expect(bac.subjects.map((row) => row.subject).sort()).toEqual([...new Set(bacExams.map((exam) => exam.subject))].sort());
    for (const row of bac.subjects) {
      const papers = bacExams.filter((exam) => exam.subject === row.subject);
      const pending = papers.filter((exam) => exam.sourceKind === "vetted-mirror" &&
        Object.values(exam.sha256).includes(ZERO_SHA256));
      const verified = papers.filter((exam) =>
        !KNOWN_RUBRIC_MISMATCHES.has(exam.id) && exam.examPdfPath !== exam.baremPdfPath &&
        exam.sha256.exam !== exam.sha256.barem && !Object.values(exam.sha256).includes(ZERO_SHA256) &&
        !Object.values(exam.verification ?? {}).includes("verification-pending"));
      expect(row.total).toBe(papers.length);
      expect(row.pendingHashes).toBe(pending.length);
      expect(row.verifiedPairs).toBe(verified.length);
      expect(row.quarantined).toBe(papers.filter((exam) => KNOWN_RUBRIC_MISMATCHES.has(exam.id)).length);
      if (pending.length) expect(pending).toContain(row.example);
      else expect(row.example).toBeUndefined();
    }
    for (const key of ["total", "verifiedPairs", "pendingHashes", "quarantined"] as const) {
      expect(bac[key]).toBe(bac.subjects.reduce((sum, row) => sum + row[key], 0));
    }
  });

  it("surfaces every quarantined pair and reason even with valid hashes", () => {
    expect(new Map(quarantined.map(({ exam, reason }) => [exam.id, reason]))).toEqual(KNOWN_RUBRIC_MISMATCHES);
    quarantineForTest(bacExams[0].id, "Varianta greșită.");
    quarantineForTest(nationalEvaluationExams[0].id, "Sesiunea greșită.");
    const backlog = getVerificationBacklog();
    expect(new Map(backlog.quarantined.map(({ exam, reason }) => [exam.id, reason]))).toEqual(KNOWN_RUBRIC_MISMATCHES);
    render(VerificationPage());
    expect(screen.getByText("Varianta greșită.")).toBeVisible();
    expect(screen.getByText("Sesiunea greșită.")).toBeVisible();
  });

  it("derives EN coverage and outstanding model requests per subject", () => {
    const years = nationalEvaluationExams.map((exam) => exam.year);
    expect(nationalEvaluation.firstYear).toBe(Math.min(...years));
    expect(nationalEvaluation.lastYear).toBe(Math.max(...years));
    expect(nationalEvaluation.total).toBe(years.length);
    for (const row of nationalEvaluation.subjects) {
      const papers = nationalEvaluationExams.filter((exam) => exam.subject === row.subject);
      expect(row.total).toBe(papers.length);
      expect(row.needsModel).toBe(!papers.some((exam) => exam.year === currentBacYear && exam.sessionType === "model"));
    }
  });

  it("keeps olympiad source gaps separate from document and platform counts", () => {
    expect(olympiads.documents).toBe(olympiadDocuments.length);
    expect(olympiads.platformExams).toBe(olympiadExams.filter((exam) => exam.platform).length);
    expect(olympiads.totalStages).toBe(index.coverage.length);
    expect(olympiads.cataloguedStages).toBe(index.coverage.filter((item) => item.status === "catalogued").length);
    expect(olympiads.gaps).toEqual(index.gaps);
    expect(olympiads.gaps.some((item) => item.status === "failed")).toBe(true);
  });

  it("counts county-specific, shared and unavailable mathematics pairs separately for each year", () => {
    expect(olympiads.countyCoverage.map((row) => row.year)).toEqual(olympiadYears);
    for (const row of olympiads.countyCoverage) {
      const cells = olympiadGrades.flatMap((grade) => olympiadCounties.map((county) =>
        getOlympiadArchiveAvailability("locala", grade, row.year, county)));
      expect(row.specific).toBe(cells.filter((cell) => cell.hasWorkspace && !cell.shared).length);
      expect(row.shared).toBe(cells.filter((cell) => cell.shared).length);
      expect(row.missing).toBe(cells.filter((cell) => !cell.hasWorkspace).length);
      expect(row.specific + row.shared + row.missing).toBe(olympiads.counties * olympiads.grades);
    }
    expect(olympiads.countyCoverage.some((row) => row.shared > 0 && row.specific === 0)).toBe(true);
  });

  it("encodes the issue fields without leaking query separators or adding tracking", () => {
    const url = new URL(buildArchivalContributionUrl({
      category: "Bacalaureat", year: 2025, subject: "Informatică", session: "Rezervă",
      profile: "Mate-Info (MI), C/C++", examId: "informatica-2025-reserve-rezerva-iunie-iulie",
      issue: "Barem & subiect #1",
    }));
    expect(url.origin + url.pathname).toBe("https://github.com/codberce/iabacu/issues/new");
    expect([...url.searchParams.keys()]).toEqual(["title", "body"]);
    expect(url.searchParams.get("title")).toContain("Informatică · 2025 · Rezervă · Barem & subiect #1");
    const body = url.searchParams.get("body");
    expect(body).toContain("Mate-Info (MI), C/C++");
    expect(body).toContain("https://www.iabacu.ro/exam/informatica-2025-reserve-rezerva-iunie-iulie");
    expect(body).toContain("fără date personale");
    expect(body).not.toMatch(/credit|recompens|undefined|utm_/i);
  });

  it("renders the live counts, quarantines and actionable contributions on the server page", () => {
    render(VerificationPage());
    expect(screen.getByRole("heading", { name: "Registru de verificare a arhivei" })).toBeVisible();
    const table = screen.getByRole("table", { name: /Bacalaureat pe materii/ });
    for (const row of bac.subjects) {
      const heading = within(table).getByRole("rowheader", { name: subjectSeo[row.subject].shortName });
      const cells = within(heading.closest("tr")!).getAllByRole("cell");
      expect(cells.map((cell) => Number(cell.textContent))).toEqual([
        row.total, row.verifiedPairs, row.pendingHashes, ...(bac.quarantined ? [row.quarantined] : []),
      ]);
    }
    expect(screen.getByText(/Arhiva acoperă anii/)).toHaveTextContent(`${nationalEvaluation.firstYear}–${nationalEvaluation.lastYear}`);
    const issues = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="/issues/new"]'),
      (link) => new URL(link.href).searchParams.get("body"));
    for (const { exam, reason } of quarantined) {
      expect(screen.getByText(reason)).toBeVisible();
      expect(issues.some((body) => body?.includes(exam.id) && body.includes(reason))).toBe(true);
    }
    for (const { subject, needsModel } of nationalEvaluation.subjects) {
      expect(issues.some((body) => body?.includes(`An: ${currentBacYear}`) &&
        body.includes(subjectSeo[subject].shortName) && body.includes("Import subiect"))).toBe(needsModel);
    }
    expect(issues.some((body) => body?.includes("Matematică") &&
      body.includes("Sesiune / etapă: Locală") && body.includes("Județ:"))).toBe(true);
    expect(issues.some((body) => body?.includes("Memoria Holocaustului"))).toBe(false);
    expect(screen.getByText(/Concursul se desfășoară doar/)).toBeInTheDocument();
  });
});
