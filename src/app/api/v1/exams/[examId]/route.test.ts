// @vitest-environment node
import { describe, expect, it } from "vitest";
import { exams, getExamById } from "@/lib/exams";
import { getExamExerciseGraph } from "@/lib/exercise-graph";
import { GET as archive } from "../../archive/route";
import { GET } from "./route";

function detail(examId: string) {
  return GET(new Request(`https://www.iabacu.ro/api/v1/exams/${examId}`), {
    params: Promise.resolve({ examId }),
  });
}

describe("GET /api/v1/exams/[examId]", () => {
  it("matches the archive and returns the complete, permanently linked graph and both sources", async () => {
    const { schemaVersion, rights, items } = await archive(new Request("https://www.iabacu.ro/api/v1/archive")).json();
    const item = items.find((entry: { exerciseCount: number }) => entry.exerciseCount > 0);
    const exam = getExamById(item.id)!;
    const response = await detail(exam.id);
    expect(response.headers.get("cache-control")).toBe("public, s-maxage=3600, stale-while-revalidate=86400");
    const data = await response.json();
    expect(data).toMatchObject({
      schemaVersion, rights, ...item,
      sourceKind: exam.sourceKind, sourceUrl: exam.sourceUrl, baremSourceUrl: exam.baremSourceUrl,
      examPdfPath: exam.examPdfPath, baremPdfPath: exam.baremPdfPath,
    });
    expect(data).not.toHaveProperty("contextPath");
    expect(data.exercises).toEqual(getExamExerciseGraph(exam.id));
    for (const node of data.exercises) expect(node.uri).toBe(`${data.uri}#${node.itemKey}`);
  });

  it("resolves legacy aliases to the verified papers with their corrected rubrics", async () => {
    expect(await (await detail("archive-logica-872")).json()).toMatchObject({
      id: "archive-logica-143", uri: "/exam/archive-logica-143",
    });
    for (const [requestId, id] of [
      ["archive-matematica-149", "bac-2022-special-sesiunea-speciala"],
      ["archive-matematica-153", "bac-2022-autumn-sesiunea-august"],
      ["archive-informatica-1242", "informatica-2025-final-sesiunea-iunie-iulie"],
      ["archive-informatica-1244", "informatica-2025-reserve-rezerva-iunie-iulie"],
      ["en-matematica-2018-model-1175", "en-matematica-2018-model-1175"],
    ]) {
      const data = await (await detail(requestId)).json();
      expect(data).toMatchObject({ id, capabilities: { rubricMismatch: false, canGrade: true, canCompare: true } });
      expect(data).not.toHaveProperty("rubricMismatchReason");
    }
  });

  it("describes third-party tasks as links only", async () => {
    const exam = exams.find((entry) => entry.platform)!;
    const data = await (await detail(exam.id)).json();
    expect(data).toMatchObject({
      platform: exam.platform, exercises: [],
      verification: { subject: "verification-pending", barem: "verification-pending" },
    });
    expect(data).not.toHaveProperty("examPdfPath");
    expect(data).not.toHaveProperty("baremPdfPath");
  });

  it("returns JSON and 404 for an unknown ID", async () => {
    const response = await detail("unknown");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: expect.any(String) });
  });
});
