import { describe, expect, it } from "vitest";
import {
  absoluteUrl,
  bacExamTitle,
  createPageMetadata,
  currentBacYear,
  hasDistinctBaremPage,
  siteUrl,
  subjectSeo,
} from "@/lib/seo";
import type { Exam } from "@/lib/schemas";

describe("SEO URL generation", () => {
  it("uses the production www host selected by the permanent redirect", () => {
    expect(siteUrl).toBe("https://www.iabacu.ro");
    expect(absoluteUrl("/istorie")).toBe("https://www.iabacu.ro/istorie");
  });

  it("gives each page its own canonical URL", () => {
    const metadata = createPageMetadata({
      title: "Subiecte Bac Istorie",
      description: "Arhivă de subiecte și bareme.",
      path: "/istorie",
    });

    expect(metadata.alternates?.canonical).toBe("/istorie");
    expect(metadata.openGraph?.url).toBe("https://www.iabacu.ro/istorie");
  });

  it("uses one concise title and subtitle pattern for every subject page", () => {
    const subjects = Object.values(subjectSeo);

    expect(subjects.every((subject) => subject.title.startsWith("Bac "))).toBe(true);
    expect(subjects.every((subject) => subject.title.endsWith(": subiecte și bareme"))).toBe(true);
    expect(subjects.every((subject) => !subject.title.includes(String(currentBacYear)))).toBe(true);
    expect(new Set(subjects.map((subject) => subject.description)).size).toBe(subjects.length);
    expect(subjects.every((subject) => subject.description.includes(subject.name))).toBe(true);
    expect(subjects.every((subject) => subject.description.length <= 160)).toBe(true);
    expect(subjectSeo.logica.shortName).toBe("Logică");
  });

  it("identifies exams that have a distinct barem document", () => {
    expect(
      hasDistinctBaremPage({
        examPdfPath: "/subiect.pdf",
        baremPdfPath: "/barem.pdf",
      }),
    ).toBe(true);
    expect(
      hasDistinctBaremPage({
        examPdfPath: "/combined.pdf",
        baremPdfPath: "/combined.pdf",
      }),
    ).toBe(false);
    expect(
      hasDistinctBaremPage({
        examPdfPath: "/subiect.pdf",
        baremPdfPath: "/barem.pdf",
        platform: { provider: "kilonova", url: "https://kilonova.ro/problems/1" },
      }),
    ).toBe(false);
  });

  it("keeps Bac result titles concise and translates internal profile names", () => {
    const exam = {
      subject: "matematica",
      year: 2026,
      sessionType: "model",
      profile: "M_mate-info",
    } as Exam;

    expect(bacExamTitle(exam, "subject")).toBe(
      "Subiect bac Matematică 2026 – model oficial (M1)",
    );
    expect(bacExamTitle(exam, "subject").length).toBeLessThanOrEqual(60);
  });
});
