import { readFileSync, writeFileSync } from "node:fs";
import "tsx";

// Use only active catalog IDs. Some unlisted EN files are actually Bac papers.
const { bacExams, nationalEvaluationExams } = await import("../src/lib/exams.ts");
const { splitContextPages } = await import("../src/lib/page-grounded-context.ts");
const papers = [
  ...bacExams.filter(({ contextPath }) =>
    /\/(?:official-202[67]\/|bac-2026-|romana\/romana-2026-final-)/.test(contextPath)),
  ...nationalEvaluationExams.filter(({ year, verification }) =>
    year >= 2024 && year <= 2026 && [verification?.subject, verification?.barem]
      .every((status) => status === "official-source" || status === "verified-copy")),
].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function linesOf(source) {
  const footer = /^\s*(?:Prob[ăa] scrisă la|Pagina \d)/im;
  const header = /^(?:Ministerul |Centrul Na|Barem de evaluare|Filiera |TOTAL pentru Subiectul|[A-D]\. Subiectul |Nr\. ?Item)/i;
  return splitContextPages(source).flatMap(({ page, text }) =>
    text.split(footer, 1)[0].split("\n")
      .map((line) => line.replace(/[\p{Cc}\s]+/gu, " ").trim())
      .filter((line) => line && !header.test(line))
      .map((text) => ({ page, text })));
}

// A part may start on a different physical page in each document. Keep the
// remainder of the first line so "1.a)" can be split again under item 1.
function split(lines, pattern) {
  const parts = new Map();
  const preamble = [];
  let body = preamble;
  for (const { page, text } of lines) {
    const match = text.match(pattern);
    if (!match) {
      body.push({ page, text });
      continue;
    }
    const key = match[1];
    body = [];
    parts.set(key, { page, lines: body, heading: text });
    const rest = text.slice(match[0].length).trim();
    if (rest) body.push({ page, text: rest });
  }
  return { parts, preamble };
}

const section = /^SUBIECTUL (?:al )?(I{1,3})\b(?:\s*[-–]\s*lea)?/i;
const moduleHeading = /^([A-D])\. [A-Z]{3}/;
const letter = /^([A-E])\./;
const chemistry = /^Subiectul ([A-F])\b/;
const biology = /^([A-D]) (?=\d+ (?:de )?puncte)/;
const roman = /^(I{1,3}|IV)\./;
const numbered = /^(?:5\s*p\s*)?(10|[1-9])\s*\.(?!\d)/;
const lower = /^(?:\(?[1-5]\s*p\)?\s*)?([a-h])[.)](?!\.)/;

// Group headings differ by discipline. In particular A–D under a multiple
// choice question are answers, not separate exercises.
function groups(exam, key) {
  switch (exam.subject) {
    case "biologie": return key !== "III" && biology;
    case "chimie": return chemistry;
    case "geografie":
      return key === "III" ? letter : /^([A-E])\.(?= (?:Preciza|Scrie|Prezenta|Pentru subunitatea|Se acordă|câte|- câte|1\.)|$)/;
    case "romana":
      if (exam.id.includes("minoritatea")) return key === "II" && letter;
      return key === "I" && letter;
    case "logica": return key === "I" ? /^([AB])\.(?= (?:Scrie|Pentru|Fie|Se dau|câte)|$)/ : letter;
    case "filosofie": return key !== "I" && letter;
    case "sociologie": return exam.year === 2027 && key === "II" && letter;
    case "psihologie": return exam.year === 2027 && key !== "I" && /^([A-E])\.(?! Rădulescu)/;
    case "economie": return exam.year === 2026 && key === "II" && letter;
  }
}

// Older marking guides pack the numbered answers into a single table row.
// Split only recognized answer runs; preserve the printed answer tokens.
function answerRows(lines) {
  return lines.flatMap(({ page, text }) => {
    const answers = [...text.matchAll(/\b(10|[1-9])\s*[.-]?\s*[a-f]\b/gi)];
    if (answers.length >= 3 && answers[0][1] === "1" &&
        answers.every((match, i) => Number(match[1]) === i + 1)) {
      return answers.map(([answer, key]) => ({ page, text: answer, key }));
    }
    return text.split(/(?<=;) (?=\d\. )/).map((text) => ({ page, text }));
  });
}

function numberedCriteria(lines) {
  const rows = answerRows(lines);
  const answers = rows.filter((row) => row.key);
  if (!answers.length) return split(rows, numbered);
  return {
    preamble: rows.slice(0, rows.indexOf(answers[0])),
    compactAnswers: true,
    parts: new Map(answers.map((answer) => [answer.key, {
      page: answer.page, heading: answer.text, lines: [answer],
    }])),
  };
}

function join(lines) {
  return lines.map(({ text }) => text).join(" ").replace(/\s+/g, " ").trim();
}

function excerpt(lines, length = 220) {
  const first = /^[_ (]*\d+ (?:de )?puncte\)?$/.test(lines[0]?.text) ? 1 : 0;
  const text = join(lines.slice(first).filter((line) => line.page === lines[first].page));
  return text.length <= length ? text : text.slice(0, length).replace(/\s+\S*$/, "");
}

// Only record unambiguous allocations. A number inside a marking criterion
// may refer to a partial credit, not the total for the exercise.
const allocation = /\b(\d{1,2})\s*(?:de )?puncte?\b/;

function sumMarks(text, pattern) {
  return [...text.matchAll(pattern)].reduce((sum, match) => sum + Number(match[1]), 0) || undefined;
}

function pointsFor(exam, itemKey, subject, rubric, perAnswer) {
  const statement = join(subject.lines);
  const marking = join(rubric.lines);
  if (!itemKey.includes(".") || /^[IV]+\.[A-F]$/.test(itemKey)) {
    const total = rubric.heading.match(/^(?:SUBIECTUL .*?|[A-F]\.?)\s+\(?(\d{1,2}) (?:de )?puncte\)?$/i);
    if (total) return Number(total[1]);
  }
  if (exam.subject === "matematica") {
    const explicit = subject.heading.match(/^\(?(\d)p/);
    if (explicit) return Number(explicit[1]);
    return sumMarks(marking, /\b(\d)p\b/g);
  }
  if (perAnswer) return perAnswer;
  if (exam.subject === "fizica") {
    return Number((rubric.heading.match(/(\d)p$/) ?? marking.match(/(\d)p$/))?.[1]) || undefined;
  }
  if (exam.subject === "informatica") {
    return Number(marking.match(/\b(\d{1,2})p\b/)?.[1]) || undefined;
  }
  const multipleChoice = marking.match(/^[A-Fa-f][.)]? (\d)p(?:$| \d+x)/);
  if (multipleChoice) return Number(multipleChoice[1]);
  if (exam.subject === "biologie") {
    // The marks column switched to short notation in 2027. Do not count
    // "3 x 1p" again when it explains a 3p total.
    return exam.year === 2027
      ? sumMarks(marking.replace(/\d+\s*x\s*\d+p/g, ""), /\b(\d+)p\b/g)
      : sumMarks(marking, /\b(\d+) puncte?\b/g);
  }
  if (exam.subject === "geografie" && /\.\d+$/.test(itemKey)) {
    const criteria = marking.split("Total")[0];
    const value = criteria.match(/\b(\d+)(?:p| puncte?)\b/);
    if (value?.[1] === "1" && criteria.includes(";")) return sumMarks(criteria, /\b(\d+)p\b/g);
    return Number(value?.[1]) || undefined;
  }
  if (exam.subject === "economie" && exam.year === 2027) {
    return sumMarks(marking, /\b(\d)p\b/g);
  }
  if (exam.subject === "economie" && /^II\.[AB]/.test(itemKey)) {
    const total = marking.match(/=\s*(\d+) puncte/);
    return total ? Number(total[1]) : sumMarks(marking, /\b(\d+) puncte?\b/g);
  }
  return Number(statement.match(allocation)?.[1]) || undefined;
}

// In the 2027 chemistry tables, row numbers are vertically centered.
// Recover each row using the printed total in the question and the marks
// in the right column, then require its number to agree with the question.
function alignChemistryRows(lines, questions, criteria) {
  let start = 1; // skip the section total
  for (const [key, task] of questions) {
    const expected = Number(join(task.lines).match(allocation)?.[1]);
    let points = 0;
    let end = start;
    while (end < lines.length && points < expected) {
      points += Number(lines[end++].text.match(/\b(\d)p$/)?.[1] ?? 0);
    }
    // A wrapped formula or the end of a worded criterion follows the marks.
    while (end < lines.length && /^(?:chimic și |\d+[A-Z]|Al2)/.test(lines[end].text)) end++;
    const row = lines.slice(start, end);
    if (points !== expected || !row.some(({ text }) => text.match(numbered)?.[1] === key)) {
      throw Error(`Misaligned chemistry rubric at ${task.heading}`);
    }
    criteria.get(key).lines = row;
    start = end;
  }
}

const graph = [];
function visit(exam, subject, rubric, path, stem, perAnswer) {
  const itemKey = path.join(".");
  const group = path.length === 1 && groups(exam, itemKey);
  const romanNumerals = exam.id.includes("minoritatea") && (itemKey === "I" || itemKey === "II.A");
  const heading = group || (romanNumerals && roman);
  // These criteria explicitly grade the group as a whole (corrections to
  // false statements, or formulas and results spanning both calculations).
  const grouped = (exam.subject === "biologie" && itemKey === "I.D") ||
    (exam.subject === "economie" && itemKey === "II.C");
  const candidates = grouped ? [] : heading ? [heading] : [numbered, lower];
  for (const pattern of candidates) {
    if (pattern === numbered && (path.some((part) => /^\d+$/.test(part)) ||
        (exam.id.includes("minoritatea") && !romanNumerals))) continue;
    if (pattern === lower && (["romana", "chimie"].includes(exam.subject) || /\.[a-h]$/.test(itemKey))) continue;
    const tasks = split(subject.lines, pattern);
    const criteria = pattern === numbered ? numberedCriteria(rubric.lines) : split(rubric.lines, pattern);
    const keys = [...tasks.parts.keys()];
    if (keys.length < 2 || !keys.every((key) => criteria.parts.has(key))) continue;
    if (exam.subject === "chimie" && exam.year === 2027 && pattern === numbered && path[0] !== "I") {
      alignChemistryRows(rubric.lines, tasks.parts, criteria.parts);
    }
    // Fractions and matrix rows can begin above the numbered line.
    if (exam.subject === "matematica" && pattern === numbered && tasks.parts.size === 2) {
      const first = tasks.parts.get("1");
      const above = tasks.preamble.filter(({ text }) => !text.includes("puncte"));
      if (above.length) {
        first.lines[0].text = first.heading;
        first.lines.unshift(...above);
      }
    }
    const preamble = excerpt(tasks.preamble, 160);
    const instruction = /^(?:Încercuiește litera|Pentru itemii|Pentru fiecare dintre|Scrie(?:[țţ]i)?,? pe foaia|Preciza[ţț]i:$)/i;
    const shared = /\p{L}{3}/u.test(preamble) && !instruction.test(preamble) ? preamble : stem;
    const each = criteria.compactAnswers && join(rubric.lines).match(/\b(\d+)\s*[×x]\s*(\d+)p\b/);
    const geo = exam.subject === "geografie" && join(criteria.preamble).match(/câte (\d)(?:p| puncte) pentru fiecare răspuns/);
    const points = Number(each?.[1]) === keys.length ? Number(each[2]) : Number(geo?.[1]) || undefined;
    for (const key of keys) {
      visit(exam, tasks.parts.get(key), criteria.parts.get(key), [...path, key], shared, points);
    }
    return;
  }

  const [section, ...suffix] = path;
  const number = suffix.find((key) => /^\d+$/.test(key));
  const subpart = suffix.find((key) => /^[a-h]$/.test(key));
  const statementExcerpt = excerpt(subject.lines);
  const rubricExcerpt = excerpt(rubric.lines);
  if (!statementExcerpt || !rubricExcerpt) throw Error(`Empty text for ${exam.id}#${itemKey}`);
  graph.push({
    examId: exam.id, itemKey, uri: `/exam/${exam.id}#${itemKey}`,
    section, itemNumber: number ? Number(number) : undefined, subpart,
    label: [`Subiectul ${section}`, suffix.join(".")].filter(Boolean).join(", "),
    subjectPage: subject.page, baremPage: rubric.page, sharedStem: stem,
    statementExcerpt, rubricExcerpt,
    points: pointsFor(exam, itemKey, subject, rubric, perAnswer),
    verificationState: "extracted",
  });
}

for (const exam of papers) {
  const pair = JSON.parse(readFileSync(exam.contextPath, "utf8"));
  if (pair.examId !== exam.id) throw Error(`Wrong context for ${exam.id}`);
  const subject = linesOf(pair.subjectText);
  const rubric = linesOf(pair.baremText);
  // Layout exceptions in the official text. Correct marker positions only,
  // leaving the supplied statements and criteria unchanged.
  if (exam.id === "chimie-2027-model-anorganica") {
    const fourth = subject.find(({ text }) => text.startsWith("4 Aplicați legea lui Hess"));
    fourth.text = fourth.text.replace(/^4 /, "4. ");
  }
  if (exam.id === "en-matematica-2026-reserve-05") {
    const index = rubric.findIndex(({ text }) => text === "6.");
    if (index < 1 || !rubric[index - 1].text.startsWith("a)")) throw Error("Unexpected reserve paper layout");
    // The row number is centered vertically after the first line of part a.
    rubric[index - 1].text += " " + rubric[index].text;
    rubric.splice(index - 1, 0, ...rubric.splice(index, 1));
  }
  if (exam.id === "en-romana-2026-simulation-nationala-martie") {
    // The rubric prints 8 twice. The first is the subordinate clause task (7).
    const seventh = rubric.find(({ text }) => text.startsWith("8. Transcrierea propozițiilor subordonate"));
    seventh.text = seventh.text.replace(/^8/, "7");
  }
  if (exam.id === "economie-2027-model-general") {
    const first = rubric.find(({ page, text }) => page === 2 && text.startsWith("a) Precizarea unei noțiuni"));
    first.text = "1." + first.text;
  }
  if (exam.subject === "fizica") {
    const a = split(subject, moduleHeading);
    const b = split(rubric, moduleHeading);
    for (const topic of ["A", "B", "C", "D"]) {
      const tasks = split(a.parts.get(topic).lines, roman);
      const criteria = split(b.parts.get(topic).lines, /^(I{1,3})\s*\.\s*(?=1\.|a\.)/);
      for (const part of ["I", "II", "III"]) {
        visit(exam, tasks.parts.get(part), criteria.parts.get(part), [topic, part]);
      }
    }
  } else {
    const tasks = split(subject, section);
    const criteria = split(rubric, section);
    for (const part of ["I", "II", "III"]) {
      if (exam.category === "evaluare-nationala" && exam.subject === "romana" && part === "III") continue;
      if (!tasks.parts.has(part) || !criteria.parts.has(part)) throw Error(`Missing ${exam.id}#${part}`);
      visit(exam, tasks.parts.get(part), criteria.parts.get(part), [part]);
    }
  }
}

writeFileSync("src/data/exercise-graph.json", JSON.stringify(graph) + "\n");
console.log(`${graph.length} exercises from ${papers.length} exam pairs`);
