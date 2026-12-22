import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { bacExams } from "@/lib/exams";
import { subjectSeo } from "@/lib/seo";
import BacYearPage from "./page";

afterEach(cleanup);

describe("Bacalaureat year archive", () => {
  it.each([2026, 2027])("shows the subject grid directly for %i", async (year) => {
    render(await BacYearPage({ params: Promise.resolve({ year: String(year) }) }));

    expect(screen.getByRole("heading", { level: 1, name: String(year) })).toBeVisible();
    expect(screen.queryByRole("combobox")).toBeNull();
    const grid = screen.getByRole("region", { name: "Materii" });
    const bySubject = Object.groupBy(bacExams.filter((exam) => exam.year === year), (exam) => exam.subject);
    expect(within(grid).getAllByRole("link")).toHaveLength(Object.keys(bySubject).length);
    for (const papers of Object.values(bySubject)) {
      const { subject } = papers[0];
      const count = papers.length === 1 ? "O variantă" : `${papers.length} variante`;
      const link = within(grid).getByText(subjectSeo[subject].shortName).closest("a");
      expect(link).toBeVisible();
      expect(link).toHaveTextContent(count);
      expect(link).toHaveAttribute("href", `/${subject}?year=${year}`);
    }
  });
});
