// @vitest-environment node
import { describe, expect, it } from "vitest";
import { olympiadExams } from "@/lib/competitions";
import { bacExams, nationalEvaluationExams } from "@/lib/exams";
import { absoluteUrl, baremPagePath, examPagePath, hasDistinctBaremPage, siteContentUpdatedAt } from "@/lib/seo";
import { GET as getSitemapIndex } from "@/app/sitemap.xml/route";
import { GET as getSectionSitemap } from "./route";

function extractLocs(xml: string) {
  return Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1]);
}

describe("XML sitemaps", () => {
  it("lists all four section sitemaps with the latest update timestamp", async () => {
    const response = getSitemapIndex();
    const xml = await response.text();
    expect(response.status).toBe(200);
    expect(extractLocs(xml)).toEqual([
      absoluteUrl("/sitemaps/core.xml"),
      absoluteUrl("/sitemaps/bac.xml"),
      absoluteUrl("/sitemaps/evaluare-nationala.xml"),
      absoluteUrl("/sitemaps/olimpiade.xml"),
    ]);
    expect(xml).toContain(`<lastmod>${siteContentUpdatedAt}</lastmod>`);
  });

  it("includes every Bac and Evaluarea Națională subject and distinct barem page", async () => {
    const bacXml = await (
      await getSectionSitemap(new Request("https://www.iabacu.ro/sitemaps/bac.xml"), {
        params: Promise.resolve({ section: "bac.xml" }),
      })
    ).text();
    expect(extractLocs(bacXml)).toHaveLength(bacExams.length * 2);

    const enXml = await (
      await getSectionSitemap(new Request("https://www.iabacu.ro/sitemaps/evaluare-nationala.xml"), {
        params: Promise.resolve({ section: "evaluare-nationala.xml" }),
      })
    ).text();
    expect(extractLocs(enXml)).toHaveLength(nationalEvaluationExams.length * 2);
  });

  it("prunes external platform stubs and duplicate combined-PDF barem URLs from olimpiade.xml", async () => {
    const xml = await (
      await getSectionSitemap(new Request("https://www.iabacu.ro/sitemaps/olimpiade.xml"), {
        params: Promise.resolve({ section: "olimpiade.xml" }),
      })
    ).text();
    const locs = new Set(extractLocs(xml));
    const hostedOlympiads = olympiadExams.filter((exam) => !exam.platform);
    const expectedCount = hostedOlympiads.reduce(
      (sum, exam) => sum + 1 + (hasDistinctBaremPage(exam) ? 1 : 0),
      0,
    );
    expect(locs.size).toBe(expectedCount);

    const platformSample = olympiadExams.find((exam) => exam.platform);
    expect(platformSample).toBeDefined();
    expect(locs.has(absoluteUrl(examPagePath(platformSample!)))).toBe(false);
    expect(locs.has(absoluteUrl(baremPagePath(platformSample!)))).toBe(false);

    const combinedSample = olympiadExams.find(
      (exam) => !exam.platform && exam.examPdfPath === exam.baremPdfPath,
    );
    expect(combinedSample).toBeDefined();
    expect(locs.has(absoluteUrl(examPagePath(combinedSample!)))).toBe(true);
    expect(locs.has(absoluteUrl(baremPagePath(combinedSample!)))).toBe(false);
  });
});
