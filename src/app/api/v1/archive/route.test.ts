// @vitest-environment node
import { describe, expect, it } from "vitest";
import { exams, getExamById } from "@/lib/exams";
import { capabilitiesForExam } from "@/lib/document-integrity";
import { getExamExerciseGraph } from "@/lib/exercise-graph";
import { GET } from "./route";

function archive(query = "") {
  return GET(new Request(`https://www.iabacu.ro/api/v1/archive?${query}`));
}

describe("GET /api/v1/archive", () => {
  it("publishes only canonical IDs, with a stable page order and explicit rights", async () => {
    const response = archive();
    expect(response.headers.get("cache-control")).toBe("public, s-maxage=3600, stale-while-revalidate=86400");
    const page = await response.json();
    expect(page).toMatchObject({
      schemaVersion: "1.0.0",
      rights: {
        codeLicense: "MIT",
        educationalDocuments: "Public official educational documents; not relicensed under MIT (see THIRD_PARTY_CONTENT.md)",
      },
      total: exams.length, offset: 0, limit: 50,
    });
    expect(page.items).toHaveLength(50);
    const next = await archive("offset=50&limit=1000").json();
    expect(next.limit).toBe(250);
    expect(next.items).toHaveLength(250);
    expect(next.items[0].id).toBe(exams[50].id);
    expect((await archive(`offset=${exams.length}`).json()).items).toEqual([]);
  });

  it("applies every filter before counting and paging", async () => {
    const filters = "category=bac&subject=matematica&year=2026&sessionType=final&verifiedOnly=true";
    const { items, total } = await archive(filters).json();
    expect(total).toBeGreaterThan(1);
    expect(items).toHaveLength(total);
    for (const item of items) {
      const exam = getExamById(item.id)!;
      expect(item).toMatchObject({
        category: "bac", subject: "matematica", year: 2026, sessionType: "final",
        uri: `/exam/${exam.id}`, profile: exam.profile, sourceUrl: exam.sourceUrl,
        sha256: exam.sha256, capabilities: capabilitiesForExam(exam),
        exerciseCount: getExamExerciseGraph(exam.id).length,
      });
    }
    expect(await archive(`${filters}&limit=1&offset=1`).json()).toMatchObject({ total, items: [items[1]] });
  });

  it("uses the actual competition subject and omits pending or quarantined pairs when requested", async () => {
    const competition = await archive("category=olympiad&subject=limba-franceza").json();
    expect(competition.items[0]).toMatchObject({ category: "olympiad", subject: "limba-franceza" });
    const national = await archive("category=evaluare-nationala&verifiedOnly=true&limit=250").json();
    expect(national.total).toBeGreaterThan(0);
    expect(national.items).toContainEqual(expect.objectContaining({ id: "en-matematica-2018-model-1175" }));
    const bac = await archive("category=bac&verifiedOnly=true&limit=250").json();
    for (const item of bac.items) {
      expect(item.verification.subject).not.toBe("verification-pending");
      expect(item.verification.barem).not.toBe("verification-pending");
      expect(item.capabilities.rubricMismatch).toBe(false);
    }
  });

  it.each(["limit=-1", "offset=1.5", "category=all", "year=202x", "verifiedOnly=yes", "sessionType=nope"])(
    "rejects invalid %s", (query) => expect(archive(query).status).toBe(400),
  );
});
