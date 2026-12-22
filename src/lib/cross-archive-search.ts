import { normalizeArchiveSearch } from "./archive-search";

type Archive = "bac" | "en" | "olympiad";
type Session = "final" | "model" | "simulation" | "autumn" | "reserve" | "special";
type Stage = "locala" | "judeteana" | "nationala";

// Shared headings and filters are stored once per course, not per paper.
// Each exercise inherits its exam's course, date and route.
export type ArchiveSearchIndex = {
  courses: {
    archive: Archive;
    subject: string;
    title: string;
    grade?: number;
    profile?: string;
    provider?: string;
  }[];
  papers: [examId: string, year: number, course: number, session: Session | Stage, label: string][];
  exercises: Record<string, [key: string, page: number, text: string][]>;
};

export type ArchiveSearchResult = {
  examId: string;
  href: string;
  year: number;
  title: string;
  detail: string;
  itemKey?: string;
  subjectPage?: number;
};

const grades = ["v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
const sessions = new Map<string, Session>([
  ["iunie", "final"], ["iulie", "final"], ["simulare", "simulation"],
  ["model", "model"], ["toamna", "autumn"], ["august", "autumn"],
  ["rezerva", "reserve"], ["speciala", "special"],
]);
const subjects = new Map([
  ["mate", "matematica"], ["matematica", "matematica"], ["romana", "romana"],
  ["info", "informatica"], ["informatica", "informatica"], ["fiz", "fizica"], ["fizica", "fizica"],
]);
const profiles = new Map([
  ["m1", "mate info"], ["m2", "stiintele naturii"], ["stiinte", "stiintele naturii"],
  ["tehnologic", "tehnologic"], ["uman", "uman"], ["real", "real"], ["pedagogic", "pedagogic"],
]);

export function normalizeExerciseText(text: string) {
  return normalizeArchiveSearch(text).replace(/[^a-z0-9]+/g, " ").trim();
}

export function extractExerciseKey(query: string) {
  const pattern = /(?:^|\s)#?((?:[a-d]\.)?i{1,3}(?:\.[a-z0-9]+)*)(?=\s|$)/i;
  const itemKey = query.match(pattern)?.[1].toLowerCase();
  return { itemKey, rest: query.replace(pattern, " ") };
}

export function parseArchiveQuery(query: string) {
  const { itemKey, rest } = extractExerciseKey(query);
  const cleaned = normalizeArchiveSearch(rest)
    .replace(/\bmate[ -]+info\b/g, "m1")
    .replace(/\bstiint(?:e|ele)(?: +ale)? +naturii\b/g, "m2")
    .replace(/\b(?:evaluarea?|simulare) +nationala\b/g, (phrase) => phrase.split(" ")[0])
    .replace(/\bclasa +(?:a +)?(\d{1,2}|[ivx]+)(?:-a)?\b/g, "$1");
  const words = normalizeExerciseText(cleaned);
  const terms: string[] = [];
  let archive: Archive | undefined;
  let subject: string | undefined;
  let profile: string | undefined;
  let stage: Stage | undefined;
  let session: Session | undefined;
  let grade: number | undefined;
  let year: number | undefined;

  for (const word of words.split(" ").filter(Boolean)) {
    if (/^(?:19|20)\d{2}$/.test(word)) year = Number(word);
    else if (subjects.has(word)) subject = subjects.get(word);
    else if (profiles.has(word)) profile = profiles.get(word);
    else if (sessions.has(word)) session = sessions.get(word);
    else if (/^(?:[5-9]|1[0-2])$/.test(word)) grade = Number(word);
    else if (grades.includes(word)) grade = grades.indexOf(word) + 5;
    else if (word === "bac" || word === "bacalaureat") archive = "bac";
    else if (["en", "evaluare", "evaluarea"].includes(word)) archive = "en";
    else if (word === "olimpiada" || word === "olimpiade") archive = "olympiad";
    else if (word === "oni" || word === "ojm") {
      archive = "olympiad";
      subject = word === "oni" ? "informatica" : "matematica";
      stage ??= word === "oni" ? "nationala" : "judeteana";
    } else if (word === "locala" || word === "judeteana" || word === "nationala") {
      archive = "olympiad";
      stage = word;
    } else if (!["clasa", "etapa", "sesiunea", "profil", "de", "la", "si"].includes(word)) {
      terms.push(word);
    }
  }
  return { archive, year, subject, profile, session, stage, grade, itemKey, terms };
}

// Compile the modest amount of repeated display metadata once, after focus.
// Exercise text is normalized offline by build-search-index.
export function createArchiveSearch(index: ArchiveSearchIndex) {
  const courses = index.courses.map((course) => ({
    ...course,
    profile: normalizeExerciseText(course.profile ?? ""),
    text: normalizeExerciseText(`${course.title} ${course.provider ?? ""}`),
  }));
  const papers = index.papers.map(([examId, year, courseId, session, label]) => ({
    examId, year, course: courses[courseId], session, label,
    text: normalizeExerciseText(label),
    exercises: index.exercises[examId],
    // Break ties within a year in favor of primary copies and the main session.
    priority: (examId.startsWith("archive-") ? 0 : 2) +
      (session === "final" || session === "nationala" ? 1 : 0),
  }));

  return function search(query: string, limit = 8): ArchiveSearchResult[] {
    const q = parseArchiveQuery(query);
    if (!Object.values(q).some((value) => Array.isArray(value) ? value.length : value) || limit <= 0) return [];
    const hits: { score: number; paper: typeof papers[number]; exercise?: [string, number, string] }[] = [];
    const phrase = q.terms.join(" ");

    for (const paper of papers) {
      const { course, session, year, exercises } = paper;
      if ((q.year && year !== q.year) || (q.archive && q.archive !== course.archive) ||
          (q.subject && q.subject !== course.subject) || (q.grade && q.grade !== course.grade) ||
          (q.stage && q.stage !== session) || (q.session && q.session !== session) ||
          (q.profile && !course.profile.includes(q.profile))) continue;

      const score = (course.archive === "bac" ? 30 : course.archive === "en" ? 15 : 0)
        + (q.profile && course.subject === "matematica" ? 12 : 0)
        + (course.profile === q.profile ? 8 : 0)
        + (course.profile.includes("minoritatea") ? -5 : 0);
      const remaining = q.terms.filter((term) => !course.text.includes(term) && !paper.text.includes(term));
      if (!remaining.length && !q.itemKey) {
        hits.push({ score: score + 100, paper });
      } else if (exercises) {
        for (const [key, page, text] of exercises) {
          if (q.itemKey && q.itemKey !== key.toLowerCase()) continue;
          if (!remaining.every((term) => text.includes(term))) continue;
          hits.push({ score: score + (text.includes(phrase) ? 10 : 0), paper, exercise: [key, page, text] });
        }
      }
    }

    return hits.sort((a, b) => b.score - a.score ||
      b.paper.year - a.paper.year || b.paper.priority - a.paper.priority)
      .slice(0, limit).map(({ paper, exercise }) => {
        const { examId, year, course, label } = paper;
        const [itemKey, subjectPage, text] = exercise ?? [];
        // Indexed text is normalized and includes mathematical notation.
        // Show only the matching words, without clipping words or formulas.
        const words = text?.split(" ") ?? [];
        const offsets = q.terms.map((term) => words.findIndex((word) => word.includes(term)))
          .filter((offset) => offset >= 0);
        const first = Math.min(...offsets);
        const last = Math.max(...offsets);
        const excerpt = offsets.length && last - first < 8
          ? words.slice(first, last + 1).join(" ") : "";
        return {
          examId, year, itemKey, subjectPage,
          href: `/exam/${examId}${itemKey ? `#${itemKey}` : ""}`,
          title: `${year} · ${course.title}`,
          detail: itemKey
            ? `${label} · ${itemKey} · pag. ${subjectPage}${excerpt ? ` · „${excerpt}”` : ""}`
            : label,
        };
      });
  };
}
