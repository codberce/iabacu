// Both calculators compile a small, closed grammar. No user text is executed as JavaScript.
type Variables = Map<string, number>;
type Expression = (variables: Variables) => number;
const mathFunctions = new Map<string, (n: number) => number>([
  ["sqrt", Math.sqrt],
  ["ln", Math.log],
  ["log", Math.log10],
  ["sin", Math.sin],
  ["cos", Math.cos],
  ["abs", Math.abs],
]);

function integer(value: number) {
  if (!Number.isSafeInteger(value)) throw new Error("Rezultatul trebuie să fie un întreg reprezentabil.");
  return value;
}

function binary(op: string, a: number, b: number, integers: boolean) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  if (integers && ["/", "div", "%", "mod"].includes(op) && b === 0) throw new Error("Împărțire la zero.");
  switch (op) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "^":
      return a ** b;
    case "/":
      return integers ? Math.trunc(a / b) : a / b;
    case "div":
      return Math.trunc(a / b);
    case "%":
    case "mod":
      return a % b;
    case "=":
      return Number(a === b);
    case "!=":
      return Number(a !== b);
    case "<":
      return Number(a < b);
    case "<=":
      return Number(a <= b);
    case ">":
      return Number(a > b);
    case ">=":
      return Number(a >= b);
    default:
      throw new Error("Operator necunoscut.");
  }
}

function expression(source: string, integers: boolean): Expression {
  if (source.length > 1024) throw new Error("Expresie prea lungă.");
  const tokens =
    source
      .toLowerCase()
      .replaceAll("−", "-")
      .replaceAll("π", "pi")
      .replaceAll("≠", "!=")
      .replaceAll("≤", "<=")
      .replaceAll("≥", ">=")
      .match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-z][a-z0-9_]*|!=|<=|>=|\S/g) ?? [];
  if (tokens.length > 256) throw new Error("Expresie prea complexă.");
  let cursor = 0;
  function expect(token: string) {
    if (tokens[cursor++] !== token) throw new Error(`Lipsește „${token}”.`);
  }
  function primary(): Expression {
    const token = tokens[cursor++];
    if (!token) throw new Error("Expresie incompletă.");
    if (token === "(" || (integers && token === "[")) {
      const inner = parse();
      expect(token === "(" ? ")" : "]");
      return inner;
    }
    const value = Number(token);
    if (Number.isFinite(value)) {
      if (integers) integer(value);
      return () => value;
    }
    if (!integers) {
      if (token === "pi") return () => Math.PI;
      if (token === "e") return () => Math.E;
      const fn = mathFunctions.get(token);
      if (fn) {
        expect("(");
        const arg = parse();
        expect(")");
        return (vars) => fn(arg(vars));
      }
    }
    if (integers ? /^[a-z][a-z0-9_]*$/.test(token) : token === "x") {
      return (vars) => {
        const value = vars.get(token);
        if (value == null) throw new Error(`Variabila „${token}” nu a primit o valoare.`);
        return value;
      };
    }
    throw new Error(`Simbol neacceptat „${token}”.`);
  }

  // Powers bind more tightly than a leading minus and associate to the right.
  function unary(): Expression {
    const sign = tokens[cursor];
    if (sign === "+" || sign === "-") {
      cursor++;
      const operand = unary();
      return (vars) => (sign === "-" ? -operand(vars) : operand(vars));
    }
    const left = primary();
    if (integers || tokens[cursor] !== "^") return left;
    cursor++;
    const right = unary();
    return (vars) => binary("^", left(vars), right(vars), false);
  }
  const precedence = integers
    ? [["sau"], ["si"], ["=", "!=", "<", "<=", ">", ">="], ["+", "-"], ["*", "/", "div", "%", "mod"]]
    : [
        ["+", "-"],
        ["*", "/"],
      ];
  function parse(level = 0): Expression {
    if (level === precedence.length) return unary();
    let result = parse(level + 1);
    while (precedence[level].includes(tokens[cursor])) {
      const op = tokens[cursor++];
      const left = result;
      const right = parse(level + 1);
      result = (vars) => {
        const a = left(vars);
        if (op === "si") return Number(Boolean(a && right(vars)));
        if (op === "sau") return Number(Boolean(a || right(vars)));
        const value = binary(op, a, right(vars), integers);
        return integers ? integer(value) : value;
      };
    }
    return result;
  }
  const result = parse();
  if (cursor !== tokens.length) throw new Error(`Simbol neașteptat „${tokens[cursor]}”.`);
  return result;
}

type Line = { line: number; text: string; indent: number; inline?: boolean };
type TraceRow = { line: number; instruction: string; variables: Record<string, number> };
export type PseudocodeTrace = {
  output: string;
  traceTable: TraceRow[];
  steps: number;
  haltedReason: "completed" | "step-limit" | "error";
  error?: string;
};

function programLines(source: string): Line[] {
  if (source.length > 12000) throw new Error("Program prea lung.");
  const lines: Line[] = [];
  source.split(/\r?\n/).forEach((raw, index) => {
    // Stripping all combining marks would silently turn ≠ into =.
    const normalized = raw
      .normalize("NFC")
      .toLowerCase()
      .replace(/[ăâ]/g, "a")
      .replaceAll("î", "i")
      .replace(/[şș]/g, "s")
      .replace(/[ţț]/g, "t")
      .replace(/ß|<-/g, "←")
      .replace(/^[\s│┌]*└\s*■?\s*$/, "sfarsit")
      .replace(/[│┌└]/g, "")
      .replace(/\t/g, "  ");
    const indent = normalized.length - normalized.trimStart().length;
    const add = (text: string, offset = 0, inline = false) =>
      lines.push({ text, line: index + 1, indent: indent + offset, inline });
    for (const part of normalized.split(";")) {
      const text = part.trim();
      if (!text || /^\(numere naturale.*\)$/.test(text)) continue;
      const inline = text.match(
        /^(daca\s+.+?\s+atunci|(?:pentru|cat timp)\s+.+?\s+executa|repeta|altfel)\s+(.+)$/,
      );
      if (!inline) {
        add(text);
        continue;
      }
      add(inline[1], 0, true);
      const [yes, no, extra] = inline[2].split(/\s+altfel\s+/);
      if (extra || (no && !inline[1].startsWith("daca "))) throw new Error("Ramură „altfel” neașteptată.");
      const repeat = inline[1] === "repeta" && yes.match(/^(.+?)\s+(pana cand\s+.+)$/);
      if (repeat) {
        add(repeat[1], 1);
        add(repeat[2]);
        continue;
      }
      add(yes, 1);
      if (no) {
        add("altfel", 0, true);
        add(no, 1);
      }
    }
  });
  if (!lines.length || lines.length > 500) throw new Error("Introdu între 1 și 500 de instrucțiuni.");
  return lines;
}

export function tracePseudocode(
  source: string,
  inputs: readonly number[] = [],
  maxSteps = 500,
): PseudocodeTrace {
  const traceTable: TraceRow[] = [];
  const output: number[] = [];
  const vars: Variables = new Map();
  const limit = Number.isSafeInteger(maxSteps) ? Math.min(500, Math.max(1, maxSteps)) : 500;
  const exhausted = new Error(`Limita de ${limit} pași a fost atinsă.`);
  let cursor = 0;
  let input = 0;
  function step(line: Line, run?: () => void) {
    if (traceTable.length >= limit) throw exhausted;
    run?.();
    traceTable.push({ line: line.line, instruction: line.text, variables: Object.fromEntries(vars) });
  }
  const expr = (text: string) => expression(text, true);
  function simple({ text }: Line): () => void {
    const read = text.match(/^citeste\s+(.+)$/);
    if (read) {
      const names = read[1].split(/\s*,\s*/);
      if (!names.every((name) => /^[a-z][a-z0-9_]*$/.test(name)))
        throw new Error("Listă de variabile invalidă.");
      return () => {
        for (const name of names) {
          if (input >= inputs.length) throw new Error(`Lipsește valoarea pentru „${name}”.`);
          vars.set(name, integer(inputs[input++]));
        }
      };
    }
    const write = text.match(/^scrie\s+(.+)$/);
    if (write) {
      const values = write[1].split(",").map(expr);
      return () => output.push(...values.map((value) => value(vars)));
    }
    const assignment = text.match(/^([a-z][a-z0-9_]*)\s*←\s*(.+)$/);
    if (!assignment) throw new Error(`Instrucțiune necunoscută „${text}”.`);
    const value = expr(assignment[2]);
    return () => vars.set(assignment[1], value(vars));
  }

  try {
    const lines = programLines(source);
    // Official PDFs close nested blocks with └■. Typed programs may use
    // sfârșit or indentation. Parse the whole program before running it.
    const explicit = lines.some(({ text }) => /^sfarsit\b/.test(text));
    function block(parent?: Line, depth = 0): () => void {
      if (depth > 32) throw new Error("Prea multe blocuri imbricate.");
      const statements: (() => void)[] = [];
      while (cursor < lines.length) {
        const line = lines[cursor];
        const text = line.text;
        if (/^(?:sfarsit\b|altfel$|pana cand\b)/.test(text)) break;
        if (parent?.inline && parent.line !== line.line) break;
        if (parent && !explicit && parent.text !== "repeta" && line.indent <= parent.indent) break;
        cursor++;
        const condition = text.match(/^daca\s+(.+)\s+atunci$/);
        const loop = text.match(/^cat\s+timp\s+(.+)\s+executa$/);
        const range = text.match(/^pentru\s+([a-z][a-z0-9_]*)\s*←\s*(.+)\s+executa$/);
        if (text === "repeta") {
          const body = block(line, depth + 1);
          const end = lines[cursor++];
          const until = end?.text.match(/^pana cand\s+(.+)$/);
          if (!until) throw new Error("Lipsește „până când”.");
          const test = expr(until[1]);
          statements.push(() => {
            do {
              body();
              step(end);
            } while (!test(vars));
          });
          continue;
        }
        if (!condition && !loop && !range) {
          const run = simple(line);
          statements.push(() => step(line, run));
          continue;
        }
        const body = block(line, depth + 1);
        if (range) {
          const bounds = range[2].split(",").map(expr);
          if (bounds.length < 2 || bounds.length > 3) throw new Error("Interval invalid pentru „pentru”.");
          statements.push(() => {
            const [start, end, increment = 1] = bounds.map((value) => value(vars));
            if (!increment) throw new Error("Pasul nu poate fi zero.");
            for (let n = start; increment > 0 ? n <= end : n >= end; n += increment) {
              step(line, () => vars.set(range[1], integer(n)));
              body();
            }
          });
        } else if (loop) {
          const test = expr(loop[1]);
          statements.push(() => {
            while (true) {
              step(line);
              if (!test(vars)) break;
              body();
            }
          });
        } else if (condition) {
          const test = expr(condition[1]);
          const next = lines[cursor];
          const hasElse = next?.text === "altfel" && (explicit || next.indent === line.indent);
          const otherwise = hasElse ? block(lines[cursor++], depth + 1) : undefined;
          statements.push(() => {
            step(line);
            if (test(vars)) body();
            else otherwise?.();
          });
        }
        if (explicit && !line.inline) {
          const end = lines[cursor++]?.text;
          const kind = condition ? "daca" : range ? "pentru" : "cat timp";
          if (end !== "sfarsit" && end !== `sfarsit ${kind}`)
            throw new Error(`Lipsește sfârșitul blocului „${kind}”.`);
        }
      }
      if (!statements.length) throw new Error("Bloc fără instrucțiuni. Verifică indentarea.");
      return () => {
        for (const run of statements) run();
      };
    }
    const run = block();
    if (cursor !== lines.length) throw new Error("Sfârșit de bloc neașteptat.");
    run();
    return { output: output.join(" "), traceTable, steps: traceTable.length, haltedReason: "completed" };
  } catch (error) {
    return {
      output: output.join(" "),
      traceTable,
      steps: traceTable.length,
      haltedReason: error === exhausted ? "step-limit" : "error",
      error: error instanceof Error ? error.message : "Program invalid.",
    };
  }
}

export const mathRubricNote = "Și alte metode corecte de rezolvare pot primi punctaj conform baremului.";

function samplePoints(domain: string) {
  let min = -Infinity;
  let max = Infinity;
  let includeMin = false;
  let includeMax = false;
  const normalized = domain.trim().replaceAll("≤", "<=").replaceAll("≥", ">=").replaceAll(",", ".");
  if (normalized) {
    const bounds = normalized.match(
      /^(?:([+-]?\d+(?:\.\d+)?)\s*(<=?)\s*)?x\s*([<>]=?)\s*([+-]?\d+(?:\.\d+)?)$/i,
    );
    if (!bounds || (bounds[1] && bounds[3].startsWith(">")))
      throw new Error("Scrie domeniul ca x > 0 sau 0 < x <= 2.");
    if (bounds[1]) {
      min = Number(bounds[1]);
      includeMin = bounds[2] === "<=";
    }
    if (bounds[3].startsWith(">")) {
      min = Number(bounds[4]);
      includeMin = bounds[3] === ">=";
    } else {
      max = Number(bounds[4]);
      includeMax = bounds[3] === "<=";
    }
  }
  const left = Number.isFinite(min) ? min : Math.min(-10, max - 10);
  const right = Number.isFinite(max) ? max : Math.max(10, min + 10);
  const points = new Set([0, 1, -1, 2, -2, 0.5, -0.5, Math.PI, Math.E, Math.sqrt(2)]);
  for (let i = 0; i <= 32; i++) points.add(left + ((right - left) * i) / 32);
  return [...points].filter(
    (x) => Number.isFinite(x) && (includeMin ? x >= min : x > min) && (includeMax ? x <= max : x < max),
  );
}

export function checkMathEquivalence(student: string, expected: string, domain = "") {
  const answer = expression(student.replaceAll(",", "."), false);
  const reference = expression(expected.replaceAll(",", "."), false);
  let samples = 0;
  let exact = true;
  for (const x of samplePoints(domain)) {
    const vars = new Map([["x", x]]);
    const target = reference(vars);
    // The reference determines where the question is defined. A missing
    // student value at a valid point is itself a counterexample.
    if (!Number.isFinite(target)) continue;
    const value = answer(vars);
    samples++;
    if (value !== target) exact = false;
    if (!Number.isFinite(value) || Math.abs(value - target) > 1e-10 * Math.max(1, Math.abs(target))) {
      return {
        equivalent: false,
        exact: false,
        samples,
        note: mathRubricNote,
        counterexample: { x, student: Number.isFinite(value) ? value : null, expected: target },
      };
    }
  }
  if (!samples) throw new Error("Nu am găsit valori admise. Verifică domeniul și expresia din barem.");
  // Even exact agreement at every sampled point is not a symbolic proof.
  return { equivalent: true, exact, samples, note: mathRubricNote };
}

const essayChecklist = [
  {
    label: "Conținut",
    points: 18,
    criteria: [
      { label: "Primul reper din cerință", points: 6 },
      { label: "Al doilea reper", points: 6 },
      { label: "Al treilea reper", points: 6 },
    ],
  },
  {
    label: "Redactare",
    points: 12,
    criteria: [
      { label: "Introducere, cuprins și încheiere", points: 1 },
      { label: "Înlănțuirea logică a ideilor", points: 1 },
      { label: "Analiză și argumentare", points: 3 },
      { label: "Limba literară", points: 2 },
      { label: "Ortografie", points: 2 },
      { label: "Punctuație", points: 2 },
      { label: "Așezare în pagină și lizibilitate", points: 1 },
    ],
  },
] as const;

export function checkRomanianEssayConstraints(text: string) {
  const paragraphs = text
    .normalize("NFC")
    .split(/\r?\n/)
    .filter((line) => /[\p{L}\p{N}]/u.test(line));
  // Treat hyphenated forms (s-a, într-un) as one written word.
  const wordCount = paragraphs.reduce(
    (count, line) => count + (line.match(/[\p{L}\p{N}]+(?:[-‐‑’'][\p{L}\p{N}]+)*/gu)?.length ?? 0),
    0,
  );
  return {
    wordCount,
    paragraphCount: paragraphs.length,
    meetsMinimum: wordCount >= 400,
    checklist: essayChecklist,
  };
}

// Dimensional exponents in SI base units kg, m, s, A, K, mol, cd.
const units = new Map<string, number[]>([
  ["g", [1]],
  ["m", [0, 1]],
  ["s", [0, 0, 1]],
  ["A", [0, 0, 0, 1]],
  ["K", [0, 0, 0, 0, 1]],
  ["mol", [0, 0, 0, 0, 0, 1]],
  ["cd", [0, 0, 0, 0, 0, 0, 1]],
  ["N", [1, 1, -2]],
  ["Pa", [1, -1, -2]],
  ["J", [1, 2, -2]],
  ["W", [1, 2, -3]],
  ["Hz", [0, 0, -1]],
  ["C", [0, 0, 1, 1]],
  ["V", [1, 2, -3, -1]],
  ["Ω", [1, 2, -3, -2]],
  ["F", [-1, -2, 4, 2]],
  ["T", [1, 0, -2, -1]],
]);
const prefixes = new Map([
  ["m", 1e-3],
  ["k", 1e3],
  ["M", 1e6],
  ["μ", 1e-6],
  ["c", 1e-2],
  ["n", 1e-9],
]);

function physicalQuantity(input: string) {
  const text = input
    .trim()
    .replace(",", ".")
    .replaceAll("µ", "μ")
    .replace(/[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/gu, (power) => "^" + power.normalize("NFKC"))
    .replaceAll("−", "-")
    .replace(/^10\^([+-]?\d+)/, "1e$1");
  const match = text.match(
    /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:(?:[eE]|\s*[x×·*]\s*10\s*\^\s*)([+-]?\d+))?\s*(.*)$/,
  );
  if (!match) throw new Error("Introdu o valoare cu unitatea de măsură sau litera din grilă.");
  let value = Number(match[1] + "e" + (match[2] ?? "0"));
  const dimensions = Array<number>(7).fill(0);
  const unit = match[3].replace(/\s*([*·/])\s*/g, "$1").replace(/\s+/g, "*");
  if (unit) {
    const factors = unit.split(/([*·/])/);
    for (let i = 0; i < factors.length; i += 2) {
      const factor = factors[i].match(/^([a-zA-ZμΩ]+)(?:\^?(-?\d{1,2}))?$/);
      if (!factor) throw new Error("Unitate de măsură invalidă.");
      const token = factor[1];
      const prefixed = !units.has(token) && prefixes.has(token[0]);
      const name = prefixed ? token.slice(1) : token;
      const exponents = units.get(name);
      if (!exponents) throw new Error(`Unitate necunoscută „${token}”.`);
      const power = Number(factor[2] ?? 1) * (factors[i - 1] === "/" ? -1 : 1);
      const scale = (prefixed ? prefixes.get(token[0])! : 1) * (name === "g" ? 0.001 : 1);
      value *= scale ** power;
      exponents.forEach((exponent, index) => {
        dimensions[index] += exponent * power;
      });
    }
  }
  if (!Number.isFinite(value)) throw new Error("Valoare în afara intervalului de calcul.");
  return { value, dimensions };
}

type PhysicsOptions = { relativeTolerance?: number; absoluteTolerance?: number };

export function checkPhysicsAnswer(student: string, expected: string, options: PhysicsOptions = {}) {
  const grid = (text: string) =>
    text
      .trim()
      .toUpperCase()
      .replace(/[\s,;]+/g, "");
  if (/^[A-D]+$/.test(grid(expected))) {
    const answer = grid(student);
    const key = grid(expected);
    if (!/^[A-D]+$/.test(answer) || key.length !== answer.length)
      throw new Error("Completează grila cu câte o literă A–D pentru fiecare răspuns.");
    const incorrect = [...key].flatMap((letter, index) => (letter === answer[index] ? [] : [index + 1]));
    return { mode: "grid" as const, correct: !incorrect.length, incorrect };
  }
  const { relativeTolerance = 0.01, absoluteTolerance = 0 } = options;
  if (![relativeTolerance, absoluteTolerance].every((n) => Number.isFinite(n) && n >= 0)) {
    throw new Error("Toleranțele trebuie să fie numere nenegative.");
  }
  const answer = physicalQuantity(student);
  const reference = physicalQuantity(expected);
  const dimensionsMatch = reference.dimensions.every((exponent, i) => exponent === answer.dimensions[i]);
  const tolerance = Math.max(absoluteTolerance, Math.abs(reference.value) * relativeTolerance);
  const roundoff = Number.EPSILON * Math.max(Math.abs(answer.value), Math.abs(reference.value));
  return {
    mode: "numeric" as const,
    dimensionsMatch,
    studentSI: answer.value,
    expectedSI: reference.value,
    correct: dimensionsMatch && Math.abs(answer.value - reference.value) <= tolerance + roundoff,
  };
}
