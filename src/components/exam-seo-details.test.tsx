import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ExamSeoDetails } from "./exam-seo-details";
import { ExamWorkspaceShell } from "./exam-workspace-shell";
import type { Exam } from "@/lib/schemas";

afterEach(cleanup);

const bacExam: Exam = {
  id: "bac-2026-final-sesiunea-iunie-iulie",
  subject: "matematica",
  year: 2026,
  order: 0,
  profile: "M_mate-info",
  language: "LRO",
  sessionType: "final",
  sessionLabel: "Sesiunea iunie-iulie",
  dateLabel: "1 iulie 2026",
  title: "Bac Matematică 2026",
  examPdfPath: "https://cdn.iabacu.ro/exams/2026/subiect.pdf",
  baremPdfPath: "https://cdn.iabacu.ro/exams/2026/barem.pdf",
  contextPath: "context.json",
  sourceKind: "ministry",
  sourceUrl: "https://subiecte.edu.ro/subiect.pdf",
  baremSourceUrl: "https://subiecte.edu.ro/barem.pdf",
  sha256: { exam: "a".repeat(64), barem: "b".repeat(64) },
};

const combinedOlympiadExam: Exam = {
  ...bacExam,
  id: "olimpiada-9-judeteana-2025-combined",
  category: "olympiad",
  olympiadSubject: "matematica",
  profile: "Olimpiada de Matematică, clasa a 9-a",
  sessionLabel: "Județeană",
  dateLabel: "2025",
  year: 2025,
  examPdfPath: "https://cdn.iabacu.ro/olympiad/combined.pdf",
  baremPdfPath: "https://cdn.iabacu.ro/olympiad/combined.pdf",
};

const platformExam: Exam = {
  ...bacExam,
  id: "olimpiada-informatica-judeteana-2026-12-4231",
  subject: "informatica",
  category: "olympiad",
  olympiadSubject: "informatica",
  profile: "Olimpiada de Informatică, clasa a 12-a",
  sessionLabel: "Județeană · Problema 1",
  dateLabel: "2026",
  year: 2026,
  examPdfPath: "",
  baremPdfPath: "",
  platform: {
    provider: "kilonova",
    url: "https://kilonova.ro/problems/4231",
  },
};

describe("SSR exam SEO structure", () => {
  it("renders H1, breadcrumbs, and paired barem link in ExamWorkspaceShell without nested main", () => {
    const { container } = render(
      <ExamWorkspaceShell exam={bacExam} kind="subject" collectionPath="/matematica" />,
    );

    expect(container.querySelector("main")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Matematică · Mate-Info" })).toBeVisible();
    const breadcrumbs = screen.getByRole("navigation", { name: "Navigare ierarhică" });
    expect(within(breadcrumbs).getByRole("link", { name: "Matematică" })).toHaveAttribute("href", "/matematica");
    expect(screen.getByRole("link", { name: "Barem" })).toHaveAttribute(
      "href",
      "/exam/bac-2026-final-sesiunea-iunie-iulie/barem",
    );
  });

  it("renders descriptive title, paired link, and canonical archive links in ExamSeoDetails", () => {
    render(
      <ExamSeoDetails exam={bacExam} documentKind="subject" yearHubPath="/matematica?year=2026" />,
    );

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Subiect bac Matematică 2026 – sesiunea de vară (M1)",
      }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Vezi baremul" })).toHaveAttribute(
      "href",
      "/exam/bac-2026-final-sesiunea-iunie-iulie/barem",
    );
    expect(screen.getByRole("link", { name: "Matematică" })).toHaveAttribute("href", "/matematica");
    expect(screen.getByRole("link", { name: "Toate probele din 2026" })).toHaveAttribute(
      "href",
      "/bacalaureat/2026",
    );
  });

  it("omits paired barem link for combined PDFs on the subject page", () => {
    render(
      <ExamSeoDetails
        exam={combinedOlympiadExam}
        documentKind="subject"
        yearHubPath="/olimpiade/olimpiada-de-matematica?clasa=9&year=2025"
      />,
    );

    expect(screen.queryByRole("link", { name: "Vezi baremul" })).toBeNull();
    expect(screen.getByRole("link", { name: "Descarcă" })).toHaveAttribute(
      "href",
      combinedOlympiadExam.examPdfPath,
    );
  });

  it("renders non-empty details and external platform link for platform olympiad exams", () => {
    render(
      <ExamSeoDetails
        exam={platformExam}
        documentKind="subject"
        yearHubPath="/olimpiade/olimpiada-de-informatica?clasa=12&an=2026"
      />,
    );

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /Olimpiada de Informatică 2026/,
      }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Deschide proba" })).toHaveAttribute(
      "href",
      platformExam.platform!.url,
    );
    expect(screen.queryByRole("link", { name: "Vezi baremul" })).toBeNull();
  });
});
