// @vitest-environment node
import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { exams } from "@/lib/exams";
import { getOlympiadSubject } from "@/lib/olympiad-subjects";
import { absoluteUrl, hasDistinctBaremPage } from "@/lib/seo";
import { resolveExamCollectionMeta } from "./exam-collection-meta";

describe("exam collection parity", () => {
  it("uses the correct subject, grade and year in both views of every catalog record", () => {
    const totals = { bac: 0, "evaluare-nationala": 0, "olympiad-document": 0, "olympiad-platform": 0 };
    for (const exam of exams) {
      const subject = resolveExamCollectionMeta(exam, "subject");
      const barem = resolveExamCollectionMeta(exam, "barem");
      const competition = getOlympiadSubject(exam.olympiadSubject ?? "");
      const grade = exam.profile.match(/(\d+)-a$/)?.[1];
      const category = exam.platform ? "olympiad-platform"
        : exam.category === "olympiad" ? "olympiad-document"
        : exam.category ?? "bac";
      const archive = competition ? `${competition.path}?clasa=${grade}`
        : category === "evaluare-nationala" ? `/evaluare-nationala/${exam.subject}`
        : `/${exam.subject}`;
      const year = competition
        ? `${archive}&${exam.platform ? "an" : "year"}=${exam.year}`
        : `${archive}?year=${exam.year}`;

      totals[category]++;
      assert.deepEqual(barem.breadcrumbs.slice(0, -1), subject.breadcrumbs, exam.id);
      for (const meta of [subject, barem]) {
        const path = `/exam/${exam.id}${meta === barem ? "/barem" : ""}`;
        assert.equal(meta.category, category, exam.id);
        assert.equal(meta.collectionPath, archive, exam.id);
        assert.equal(meta.yearHubPath, year, exam.id);
        assert.equal(meta.breadcrumbs[1].href, archive, exam.id);
        assert.equal(meta.breadcrumbs.at(-1)?.href, path, exam.id);
        const canonical = meta === barem && !hasDistinctBaremPage(exam)
          ? `/exam/${exam.id}`
          : path;
        assert.equal(meta.metadata.alternates?.canonical, canonical, exam.id);
        assert.equal(meta.jsonLd["@graph"][0].url, absoluteUrl(path), exam.id);
        if (competition) assert.equal(meta.collectionName, competition.olympiadName, exam.id);
        if (category !== "bac") {
          assert.doesNotMatch(JSON.stringify(meta.metadata.keywords), /(?<!\p{L})bac(alaureat)?(?!\p{L})/iu, exam.id);
        }
        // Every public exam workspace inherits the layout's index/follow.
        // Combined documents use the main exam canonical, not noindex.
        assert.equal(meta.metadata.robots, undefined, exam.id);
        if (competition?.mode === "platform") {
          assert.ok(meta.metadata.description?.includes(competition.platformName), exam.id);
          assert.doesNotMatch(JSON.stringify(meta.jsonLd), /DigitalDocument|application\/pdf/, exam.id);
        } else {
          assert.ok(JSON.stringify(meta.jsonLd).includes(absoluteUrl(exam.baremPdfPath)), exam.id);
        }
      }
    }
    expect(totals).toEqual({ bac: 1436, "evaluare-nationala": 129, "olympiad-document": 5580, "olympiad-platform": 1412 });
  });
});
