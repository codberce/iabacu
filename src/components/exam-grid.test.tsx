import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExamGrid } from "./exam-grid";
import { recordManualAttempt, saveAttemptRecord } from "@/lib/attempts";
import type { Exam } from "@/lib/schemas";

// Fail even if a future helper pulls a server catalog into the grid transitively.
vi.mock("@/lib/exams", () => { throw new Error("ExamGrid imported the exam catalog"); });
vi.mock("@/lib/competitions", () => { throw new Error("ExamGrid imported the Olympiad catalog"); });

const exams: Exam[] = [
  {
    id: "bio-anatomie", subject: "biologie", year: 2026, order: 1,
    profile: "Anatomie și Fiziologie", language: "LRO", sessionType: "final",
    sessionLabel: "Sesiunea iunie-iulie", dateLabel: "2 iulie 2026",
    title: "Sesiunea iunie-iulie 2026 · Anatomie și Fiziologie",
    examPdfPath: "/exams/bio-anatomie.pdf", baremPdfPath: "/exams/bio-anatomie-barem.pdf",
    contextPath: "src/data/exam-text/bio-anatomie.json", sourceKind: "ministry",
    sourceUrl: "https://example.com/bio-anatomie.pdf", baremSourceUrl: "https://example.com/bio-anatomie-barem.pdf",
    sha256: { exam: "a".repeat(64), barem: "b".repeat(64) },
  },
  {
    id: "bio-vegetala", subject: "biologie", year: 2026, order: 2,
    profile: "Vegetală și Animală", language: "LRO", sessionType: "final",
    sessionLabel: "Sesiunea iunie-iulie", dateLabel: "2 iulie 2026",
    title: "Sesiunea iunie-iulie 2026 · Vegetală și Animală",
    examPdfPath: "/exams/bio-vegetala.pdf", baremPdfPath: "/exams/bio-vegetala-barem.pdf",
    contextPath: "src/data/exam-text/bio-vegetala.json", sourceKind: "ministry",
    sourceUrl: "https://example.com/bio-vegetala.pdf", baremSourceUrl: "https://example.com/bio-vegetala-barem.pdf",
    sha256: { exam: "c".repeat(64), barem: "d".repeat(64) },
  },
  {
    id: "bio-legacy", subject: "biologie", year: 2025, order: 3,
    profile: "General", language: "LRO", sessionType: "final",
    sessionLabel: "Sesiunea iunie-iulie", dateLabel: "2025",
    title: "Sesiunea iunie-iulie 2025", examPdfPath: "/exams/bio-legacy.pdf",
    baremPdfPath: "/exams/bio-legacy-barem.pdf", contextPath: "src/data/exam-text/bio-legacy.json",
    sourceKind: "vetted-mirror", sourceUrl: "https://example.com/bio-legacy.pdf",
    baremSourceUrl: "https://example.com/bio-legacy-barem.pdf",
    sha256: { exam: "e".repeat(64), barem: "f".repeat(64) },
  },
];

class TestStorage implements Storage {
  private values = new Map<string, string>();

  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return Array.from(this.values.keys())[index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

beforeEach(() => {
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: new TestStorage(),
  });
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.history.replaceState({}, "", "/");
});

describe("ExamGrid profile selection", () => {
  it("restores shared filters on a static archive and retains them in exam return links", () => {
    window.history.replaceState({}, "", "/biologie?year=2025&q=2025");
    render(<ExamGrid exams={exams} subject="biologie" readFiltersFromUrl />);

    expect(screen.getByRole("option", { name: "2025" })).toHaveProperty("selected", true);
    expect(document.querySelector('a[href*="bio-anatomie"]')).not.toBeInTheDocument();
    const card = document.querySelector('a[href*="bio-legacy"]');
    expect(card).toBeInTheDocument();
    const href = card!.getAttribute("href")!;
    expect(new URLSearchParams(new URL(href, "https://iabacu.ro").hash.slice(1)).get("from"))
      .toBe("/biologie?q=2025&year=2025");

    window.history.replaceState({}, "", "/biologie?year=2026");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(screen.getByRole("option", { name: "2026" })).toHaveProperty("selected", true);
    expect(document.querySelector('a[href*="bio-legacy"]')).not.toBeInTheDocument();
    expect(document.querySelector('a[href*="bio-anatomie"]')).toBeInTheDocument();
  });

  it("shows the highest saved score and includes it in progress filters", async () => {
    const result = {
      totalScore: 5.75,
      rawPoints: 57.5,
      confidence: 0.9,
      breakdown: [{
        section: "Subiectul I",
        item: "1",
        maxPoints: 6,
        awardedPoints: 0,
        feedback: "De revăzut.",
      }],
      unclearWorkWarnings: [],
      manualReviewNotes: [],
    };
    saveAttemptRecord({
      id: "lower-attempt",
      examId: "bio-anatomie",
      score: 1,
      createdAt: "2026-07-18T10:00:00.000Z",
      source: "ai",
      gradeResult: { ...result, totalScore: 1, rawPoints: 10 },
    }, window.localStorage);
    saveAttemptRecord({
      id: "highest-attempt",
      examId: "bio-anatomie",
      score: 5.75,
      createdAt: "2026-07-19T10:00:00.000Z",
      source: "ai",
      gradeResult: result,
    }, window.localStorage);
    recordManualAttempt({ examId: "bio-anatomie", score: 45 });

    render(<ExamGrid exams={exams} subject="biologie" initialSearchParams={{ sort: "unstarted" }} />);

    await waitFor(() =>
      expect(document.querySelector('a[href*="bio-anatomie"]')).toHaveTextContent("Nota 5,75"),
    );
    const attemptedCard = document.querySelector('a[href*="bio-anatomie"]');
    expect(attemptedCard).toHaveClass("bg-white", "text-zinc-950");
    expect(document.querySelector('a[href^="/exam/"]')).toHaveAttribute(
      "href", expect.stringContaining("bio-vegetala"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Filtre" }));
    fireEvent.change(screen.getByLabelText("Progres"), {
      target: { value: "needs-work" },
    });

    expect(document.querySelector('a[href*="bio-anatomie"]')).toBeInTheDocument();
    expect(document.querySelector('a[href*="bio-vegetala"]')).not.toBeInTheDocument();
    expect(screen.getByText("1 rezultat")).toBeInTheDocument();
  });

  it("counts zero as scored, compares manual points by maximum and preserves status in return links", () => {
    recordManualAttempt({ examId: "bio-anatomie", score: 0 });
    recordManualAttempt({ examId: "bio-vegetala", score: 26, maxScore: 28 });
    render(<ExamGrid exams={exams} subject="biologie" initialSearchParams={{ status: "done" }} />);
    expect(screen.getByText("2 rezultate")).toBeVisible();
    expect(screen.getByText("0/100")).toBeVisible();
    expect(screen.getByText("26/28").closest("a")).toHaveClass("bg-white");
    fireEvent.click(screen.getByRole("button", { name: "Filtre" }));
    const progress = screen.getByLabelText("Progres");
    expect(screen.getByRole("option", { name: "Cu punctaj" })).toHaveProperty("selected", true);
    expect(screen.getByRole("option", { name: "Fără punctaj" })).toHaveValue("not-started");
    expect(screen.getByRole("option", { name: "Fără punctaj întâi" })).toHaveValue("unstarted");
    expect(progress).toHaveValue("started");
    fireEvent.change(progress, { target: { value: "high" } });
    expect(screen.getByText("1 rezultat")).toBeVisible();
    expect(screen.getByText("26/28")).toBeVisible();
    fireEvent.change(progress, { target: { value: "not-started" } });
    expect(window.location.search).toBe("?status=todo");
    expect(screen.getByText("1 rezultat")).toBeVisible();
    const card = document.querySelector('a[href*="bio-legacy"]')!;
    expect(new URLSearchParams(new URL(card.getAttribute("href")!, window.location.href).hash.slice(1)).get("from"))
      .toBe("/biologie?status=todo");
    fireEvent.change(progress, { target: { value: "started" } });
    expect(window.location.search).toBe("?status=done");
    window.history.replaceState({}, "", "/biologie?progress=not-started");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(progress).toHaveValue("not-started");
    window.history.replaceState({}, "", "/biologie?status=done");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(progress).toHaveValue("started");
  });

  it("keeps exam variants in the consolidated filter panel and on cards", () => {
    render(<ExamGrid exams={exams} subject="biologie" />);

    fireEvent.click(screen.getByRole("button", { name: "Filtre" }));
    expect(screen.getByRole("option", { name: "Anatomie și Fiziologie" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "General" })).not.toBeInTheDocument();
    expect(screen.queryByText("General")).toBeNull();
    expect(screen.getAllByText("Vegetală și Animală").length).toBeGreaterThan(1);
    const legacyCard = document.querySelector('a[href*="bio-legacy"]');
    expect(legacyCard).toHaveTextContent("Sesiunea iunie-iulie");
    expect(legacyCard).not.toHaveTextContent("General");
  });

  it("opens on a useful default year without hiding the complete archive", () => {
    render(
      <ExamGrid
        exams={exams}
        subject="biologie"
        defaultYearFilter={2026}
      />,
    );

    expect(screen.getByRole("option", { name: "2026" })).toHaveProperty("selected", true);
    expect(screen.queryByRole("heading", { name: "2025" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Toți anii" })).toBeInTheDocument();
  });
});
