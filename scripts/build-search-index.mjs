import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import "tsx";

const { exams } = await import("../src/lib/exams.ts");
const { formatExamWorkspaceHeading, nationalEvaluationLevel, olympiadGradeNumber } =
  await import("../src/lib/exam-display.ts");
const { getExamVariants } = await import("../src/lib/exam-variants.ts");
const { normalizeExerciseText } = await import("../src/lib/cross-archive-search.ts");

const courses = [];
const courseIds = new Map();
const stages = { model: "locala", simulation: "judeteana", final: "nationala" };
const papers = exams.map((exam) => {
  const { primary, secondary } = formatExamWorkspaceHeading(exam);
  const archive = exam.olympiadSubject ? "olympiad" : exam.category === "evaluare-nationala" ? "en" : "bac";
  const course = {
    archive,
    subject: exam.olympiadSubject ?? exam.subject,
    title: primary,
    grade: archive === "en" ? (nationalEvaluationLevel(exam).includes("VIII") ? 8 : 7)
      : archive === "olympiad" ? Number(olympiadGradeNumber(exam)) : undefined,
    profile: archive === "bac" ? getExamVariants(exam).join(" ") : undefined,
    provider: exam.platform?.provider,
  };
  const key = JSON.stringify(course);
  if (!courseIds.has(key)) {
    courseIds.set(key, courses.length);
    courses.push(course);
  }
  const session = exam.olympiadSubject ? stages[exam.sessionType] : exam.sessionType;
  const label = secondary.slice(secondary.indexOf(" · ") + 3);
  return [exam.id, exam.year, courseIds.get(key), session, label];
});

const graph = JSON.parse(readFileSync("src/data/exercise-graph.json", "utf8"));
const exercises = {};
for (const node of graph) {
  const text = normalizeExerciseText([node.statementExcerpt, node.sharedStem, node.rubricExcerpt].join(" "));
  (exercises[node.examId] ??= []).push([node.itemKey, node.subjectPage, text]);
}
const json = JSON.stringify({ courses, papers, exercises }) + "\n";
mkdirSync("public/search", { recursive: true });
writeFileSync("public/search/archive-search-index.json", json);
console.log(`${papers.length} papers, ${graph.length} exercises, ${Buffer.byteLength(json)} bytes (${gzipSync(json).length} gzip)`);
