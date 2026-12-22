import { describe, expect, it } from "vitest";
import { olympiadExams, getOlympiadWorkspaces } from "@/lib/competitions";
import BaremPage, { generateMetadata as generateBaremMetadata } from "./barem/page";
import ExamPage, { generateMetadata } from "./page";

describe("platform exam page metadata", () => {
  it("uses Probă (not Subiect) in the title, description, and keywords for platform exams", async () => {
    const platformExam = olympiadExams.find(
      (exam) => exam.olympiadSubject === "informatica" && exam.platform,
    );
    expect(platformExam?.platform).toBeDefined();

    const metadata = await generateMetadata({
      params: Promise.resolve({ examId: platformExam!.id }),
    });

    const title = String(metadata.title ?? "");
    const description = String(metadata.description ?? "");
    const keywords = [
      ...(metadata.keywords as Array<string> | undefined ?? []),
    ];

    expect(title).toMatch(/^Probă Olimpiada de Informatică/);
    expect(title).not.toMatch(/^Subiect Olimpiada de Informatică/);
    expect(description).toMatch(/probă pe Kilonova/);
    expect(description).not.toMatch(/subiect/i);
    expect(keywords.some((keyword) => keyword.startsWith("probă "))).toBe(true);
    expect(keywords.some((keyword) => keyword.startsWith("subiect "))).toBe(false);
  });

  it("keeps Subiect terminology for document olympiad exams", async () => {
    const [documentExam] = getOlympiadWorkspaces({
      olympiadSubject: "fizica",
      grade: 6,
      stage: "nationala",
      year: 2025,
    }).map((workspace) => workspace.exam);
    expect(documentExam?.platform).toBeUndefined();

    const metadata = await generateMetadata({
      params: Promise.resolve({ examId: documentExam!.id }),
    });

    const keywords = [
      ...(metadata.keywords as Array<string> | undefined ?? []),
    ];
    const title = String(metadata.title ?? "");
    expect(title).toMatch(/Subiect/);
    expect(keywords.some((keyword) => keyword.startsWith("subiect "))).toBe(true);
    expect(keywords.some((keyword) => keyword.startsWith("probă "))).toBe(false);
  });

  it("renders the platform description using the platform name", async () => {
    const platformExam = olympiadExams.find(
      (exam) => exam.olympiadSubject === "informatica" && exam.platform,
    );
    const element = await ExamPage({
      params: Promise.resolve({ examId: platformExam!.id }),
    });
    const html = JSON.stringify(element).replace(/\\u003c/g, "<");
    expect(html).toContain("Kilonova");
    expect(html).not.toContain("platforma sursă");
  });
});

describe("result routes", () => {
  it.each(["informatica", "inteligenta-artificiala", "securitate-cibernetica"])(
    "describes the external result for %s without promising a PDF", async (subject) => {
      const exam = olympiadExams.find((item) => item.olympiadSubject === subject)!;
      const params = Promise.resolve({ examId: exam.id });
      const metadata = await generateBaremMetadata({ params });
      expect(metadata.title).toMatch(/^Rezultat Olimpiada/);
      expect(JSON.stringify(metadata)).not.toMatch(/\bbac\b|application\/pdf|barem bac/i);
      const html = JSON.stringify(await BaremPage({ params }));
      expect(html).toContain(`&an=${exam.year}`);
      expect(html).not.toContain("DigitalDocument");
    },
  );

  it("uses the same physics archive and grade on both pages", async () => {
    const exam = olympiadExams.find((item) => item.olympiadSubject === "fizica" && item.profile.endsWith("6-a"))!;
    const params = Promise.resolve({ examId: exam.id });
    for (const page of [ExamPage, BaremPage]) {
      const html = JSON.stringify(await page({ params }));
      expect(html).toContain('"collectionPath":"/olimpiade/olimpiada-de-fizica?clasa=6"');
      expect(html).toContain(`"yearHubPath":"/olimpiade/olimpiada-de-fizica?clasa=6&year=${exam.year}"`);
    }
    expect((await generateBaremMetadata({ params })).title).toMatch(/^Barem Olimpiada de Fizică/);
  });
});
