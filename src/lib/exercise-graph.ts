import graph from "@/data/exercise-graph.json";
import { extractExerciseKey, normalizeExerciseText } from "./cross-archive-search";

export type ExerciseNode = {
  examId: string;
  itemKey: string;
  uri: string;
  section: string;
  itemNumber?: number;
  subpart?: string;
  label: string;
  subjectPage: number;
  baremPage: number;
  sharedStem?: string;
  statementExcerpt: string;
  rubricExcerpt: string;
  points?: number;
  verificationState: "extracted" | "source-matched";
};

const nodes = graph as ExerciseNode[];
const byExam = Map.groupBy(nodes, (node) => node.examId);

export function getExamExerciseGraph(examId: string): readonly ExerciseNode[] {
  return byExam.get(examId) ?? [];
}

export function resolveExerciseAnchor(examId: string, hash: string): ExerciseNode | undefined {
  const key = hash.trim().replace(/^#/, "").split("&", 1)[0].replace(/=$/, "").toLowerCase();
  return getExamExerciseGraph(examId).find((node) => node.itemKey.toLowerCase() === key);
}

export function formatCanonicalExerciseUri(examId: string, itemKey: string) {
  const key = resolveExerciseAnchor(examId, itemKey)?.itemKey ?? itemKey.replace(/^#/, "");
  return `/exam/${encodeURIComponent(examId)}#${encodeURIComponent(key)}`;
}

export function searchExerciseGraph(query: string, limit = 10) {
  const { itemKey, rest } = extractExerciseKey(query);
  const terms = normalizeExerciseText(rest).split(" ").filter(Boolean);
  if ((!itemKey && !terms.length) || limit <= 0) return [];
  const matches: ExerciseNode[] = [];
  for (const node of nodes) {
    if (itemKey && node.itemKey.toLowerCase() !== itemKey) continue;
    const text = normalizeExerciseText([node.examId, node.itemKey, node.label,
      node.sharedStem, node.statementExcerpt, node.rubricExcerpt].join(" "));
    if (terms.every((term) => text.includes(term))) matches.push(node);
    if (matches.length >= limit) break;
  }
  return matches;
}

export function getExerciseGraphStats() {
  return { examCount: byExam.size, exerciseCount: nodes.length };
}
