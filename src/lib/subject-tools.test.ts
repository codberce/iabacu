import { describe, expect, it } from "vitest";
import model from "@/data/exam-text/official-2027/informatica-2027-model-mi-c-cpp.json";
import {
  checkMathEquivalence,
  checkPhysicsAnswer,
  checkRomanianEssayConstraints,
  tracePseudocode,
} from "./subject-tools";

describe("Romanian Bac pseudocode", () => {
  it("reproduces Model 2027 MI, II.1.a including the PDF glyphs and all accumulator updates", () => {
    expect(model.subjectText).toContain("numerele 11, 2");
    expect(model.baremText).toMatch(/1\. a\. Răspuns corect: 2048/);
    const result = tracePseudocode(
      `citeşte x,y
(numere naturale)
nß1
┌cât timp x>0 execută
│ okß1
│┌cât timp ok=1 execută
││┌dacă x%2=0 atunci
│││ yßy*y; xß[x/2]
│││altfel
│││ xßx-1; okß0
││└■
│└■
│ nßn*y
└■
scrie n`,
      [11, 2],
    );
    expect(result).toMatchObject({ output: "2048", steps: 40, haltedReason: "completed" });
    expect(
      result.traceTable.filter((row) => row.instruction === "n←n*y").map((row) => row.variables),
    ).toEqual([
      { x: 10, y: 2, n: 2, ok: 0 },
      { x: 4, y: 4, n: 8, ok: 0 },
      { x: 0, y: 256, n: 2048, ok: 0 },
    ]);
  });

  it("supports typed indentation, nested conditions, bounds, integer arithmetic and post-test loops", () => {
    const program = `s <- 0
pentru i ← 5,1,-1 execută
  dacă i mod 2 ≠ 0 și i >= 1 atunci
    s ← s+i
  altfel
    s ← s-1
repetă
  s ← s div 2
  scrie s
până când s<=1
dacă s!=1 sau s<2 atunci scrie s+6/4 altfel scrie 0`;
    expect(tracePseudocode(program)).toMatchObject({ output: "3 1 2", haltedReason: "completed" });
    expect(tracePseudocode("pentru i←1,3 execută\nscrie i\nsfârșit pentru").output).toBe("1 2 3");
    expect(tracePseudocode("dacă 1=1 sau 1/0=0 atunci scrie 1").output).toBe("1");
  });

  it("caps loops even when the caller tries to increase the budget", () => {
    expect(tracePseudocode("cât timp 1 execută\n  a ← 1", [], 999999)).toMatchObject({
      steps: 500,
      haltedReason: "step-limit",
    });
    expect(tracePseudocode("repetă\nscrie 1\npână când 0", [], 4)).toMatchObject({
      steps: 4,
      haltedReason: "step-limit",
    });
  });

  it("binds an indented else to the matching condition and handles one-line bodies", () => {
    expect(tracePseudocode("dacă 0 atunci\n  dacă 1 atunci scrie 1\naltfel\n  scrie 2").output).toBe("2");
    expect(tracePseudocode("x←0\nrepetă x←x+1 până când x≥3\nscrie x").output).toBe("3");
    expect(tracePseudocode("pentru i←1,2 execută\ndacă i=2 atunci scrie i\nsfârșit pentru").output).toBe("2");
  });

  it.each([
    "scrie 1/0",
    "a ← b+1",
    "citește x",
    "repetă\nscrie 1",
    "scrie process.exit()",
    "scrie 9007199254740991+1",
    "scrie 2; f()",
    "pentru i←1,2,0 execută\n  scrie i",
  ])("rejects malformed or unsafe program %s", (source) => {
    expect(tracePseudocode(source).haltedReason).toBe("error");
  });
});

describe("math expression checks", () => {
  it.each([
    ["(x+2)^2", "x^2+4*x+4"],
    ["sqrt(x^2)", "abs(x)"],
    ["sin(x)^2+cos(x)^2", "1"],
    ["ln(e)+log(100)", "3"],
    ["sin(pi/2)", "1"],
    ["2^3^2", "512"],
    ["-2^2", "-4"],
    ["2^-2", "0,25"],
  ])("compares %s with %s", (answer, reference) => {
    const result = checkMathEquivalence(answer, reference);
    expect(result.equivalent).toBe(true);
    expect(result.samples).toBeGreaterThan(10);
    expect(result.note).toContain("alte metode corecte");
  });

  it("distinguishes matches and undefined answers from excluded or empty domains", () => {
    expect(checkMathEquivalence("2+2", "4").exact).toBe(true);
    expect(checkMathEquivalence("sqrt(x^2)", "x").counterexample).toEqual({
      x: -1,
      student: 1,
      expected: -1,
    });
    expect(checkMathEquivalence("sqrt(x^2)", "x", "x > 0").equivalent).toBe(true);
    expect(checkMathEquivalence("x/x", "1", "x ≥ 0").counterexample).toEqual({
      x: 0,
      student: null,
      expected: 1,
    });
    expect(checkMathEquivalence("1", "x", "51 < x <= 52").counterexample?.x).toBeGreaterThan(51);
    expect(() => checkMathEquivalence("1", "sqrt(x)", "x < 0")).toThrow(/valori admise/);
  });

  it.each(["x;1", "globalThis", "constructor(2)", "sin()", "eval(1)", "x**2", "1+".repeat(200)])(
    "rejects %s",
    (text) => {
      expect(() => checkMathEquivalence(text, "1")).toThrow();
    },
  );
});

describe("Romanian essay constraints", () => {
  it("counts Romanian words, diacritics, hyphens and nonempty paragraphs without literary grading", () => {
    expect(checkRomanianEssayConstraints("Și într-un târziu…\r\n\r\n S-a încheiat!\n—")).toMatchObject({
      wordCount: 5,
      paragraphCount: 2,
      meetsMinimum: false,
    });
    expect(checkRomanianEssayConstraints("școală ".repeat(399)).meetsMinimum).toBe(false);
    const result = checkRomanianEssayConstraints("școală ".repeat(400));
    expect(result.meetsMinimum).toBe(true);
    expect(
      result.checklist.map((group) => group.criteria.reduce((sum, item) => sum + item.points, 0)),
    ).toEqual([18, 12]);
  });
});

describe("SI and grid checks", () => {
  it.each([
    ["1,2 × 10^3 N", "1.2 kN"],
    ["3 MHz", "3e6 Hz"],
    ["20 μA", "0.02 mA"],
    ["100 cm²", "0.01 m^2"],
    ["1 kg·m/s²", "1 N"],
    ["1 N m", "1 J"],
    ["2 V/A", "2000 mΩ"],
    ["1,2e-6 F", "1.2 µF"],
    ["2·10⁻³ A", "2 mA"],
    ["10^3 N", "1 kN"],
    ["3 kg m s⁻²", "3 N"],
  ])("normalizes %s to %s", (answer, key) => {
    expect(checkPhysicsAnswer(answer, key)).toMatchObject({ dimensionsMatch: true, correct: true });
  });
  it("checks dimensions before absolute and relative tolerances in SI", () => {
    expect(checkPhysicsAnswer("1 s", "1 m")).toMatchObject({ dimensionsMatch: false, correct: false });
    expect(checkPhysicsAnswer("1", "1 V").correct).toBe(false);
    expect(checkPhysicsAnswer("2.01 kN", "2000 N", { relativeTolerance: 0.001 }).correct).toBe(false);
    expect(checkPhysicsAnswer("2.01 kN", "2000 N", { relativeTolerance: 0.01 }).correct).toBe(true);
    expect(checkPhysicsAnswer("1.01 N", "1 N", { relativeTolerance: 0.01 }).correct).toBe(true);
    expect(checkPhysicsAnswer("1 mA", "0 A", { absoluteTolerance: 0.002 }).correct).toBe(true);
    expect(() => checkPhysicsAnswer("1 parsec", "1 m")).toThrow(/necunoscută/);
    expect(() => checkPhysicsAnswer("1 m", "1 m", { relativeTolerance: -1 })).toThrow(/Toleranțele/);
  });
  it("compares the entire multiple-choice grid and identifies mismatches", () => {
    expect(checkPhysicsAnswer("c", "C").correct).toBe(true);
    expect(checkPhysicsAnswer("a b c d", "ADCA")).toMatchObject({ correct: false, incorrect: [2, 4] });
    expect(() => checkPhysicsAnswer("A", "AB")).toThrow(/grila/);
  });
});
