"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { Exam } from "@/lib/schemas";
import {
  checkMathEquivalence,
  checkPhysicsAnswer,
  checkRomanianEssayConstraints,
  tracePseudocode,
  type PseudocodeTrace,
} from "@/lib/subject-tools";

const field = "mt-1.5 block w-full min-w-0 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 focus-visible:outline-none";
type ToolExam = Pick<Exam, "subject" | "category">;

function Calculator({
  children,
  run,
  action,
}: {
  children: ReactNode;
  run: (value: (name: string) => string) => ReactNode;
  action: string;
}) {
  const [result, setResult] = useState<ReactNode>();
  return (
    <form
      className="space-y-3"
      onChange={() => setResult(null)}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        try {
          setResult(run((name) => String(data.get(name) ?? "").trim()));
        } catch (error) {
          setResult(error instanceof Error ? error.message : "Verifică datele introduse.");
        }
      }}
    >
      {children}
      <button
        type="submit"
        className="inline-flex h-10 items-center justify-center rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white transition hover:bg-emerald-900"
      >
        {action}
      </button>
      <div role="status" className="space-y-2 wrap-anywhere">
        {result}
      </div>
    </form>
  );
}

function Trace({ result }: { result: PseudocodeTrace }) {
  return (
    <>
      {result.error && <p>{result.error}</p>}
      {result.output && (
        <p>
          Rezultat afișat <strong>{result.output}</strong>
        </p>
      )}
      {result.steps > 0 && (
        <details>
          <summary className="cursor-pointer">Urmărește execuția ({result.steps} pași)</summary>
          <div className="mt-2 max-h-72 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white">
                <tr>
                  <th>Linia</th>
                  <th>Instrucțiune</th>
                  <th>Variabile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 font-mono">
                {result.traceTable.map((row, i) => (
                  <tr key={i}>
                    <td>{row.line}</td>
                    <td className="px-2 py-1">{row.instruction}</td>
                    <td>
                      {Object.entries(row.variables)
                        .map(([name, value]) => `${name}=${value}`)
                        .join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </>
  );
}

function PseudocodeTool() {
  return (
    <Calculator
      action="Rulează"
      run={(value) => {
        const inputs = value("inputs")
          ? value("inputs")
              .split(/[\s,;]+/)
              .map(Number)
          : [];
        return <Trace result={tracePseudocode(value("source"), inputs)} />;
      }}
    >
      <label className="block">
        Pseudocod cu blocuri indentate
        <textarea
          name="source"
          required
          maxLength={12000}
          rows={6}
          spellCheck={false}
          placeholder={"citește x\ncât timp x > 0 execută\n  scrie x\n  x ← x - 1"}
          className={`${field} font-mono`}
        />
      </label>
      <label className="block">
        Date de intrare
        <input name="inputs" placeholder="11, 2" className={field} />
      </label>
    </Calculator>
  );
}

function compareMath(value: (name: string) => string) {
  const { counterexample, samples, note } = checkMathEquivalence(
    value("answer"),
    value("expected"),
    value("domain"),
  );
  return (
    <>
      {counterexample ? (
        <p>
          La x = {counterexample.x}, ai obținut {counterexample.student ?? "o valoare nedefinită"}, iar
          baremul indică {counterexample.expected}.
        </p>
      ) : (
        <p>Valorile coincid în {samples} puncte testate. Verificarea numerică nu demonstrează identitatea.</p>
      )}
      <p className="text-xs text-zinc-600">{note}</p>
    </>
  );
}

function comparePhysics(value: (name: string) => string) {
  const result = checkPhysicsAnswer(value("answer"), value("expected"));
  if (result.mode === "grid") {
    return result.correct ? "Grilă corectă." : `Verifică pozițiile ${result.incorrect.join(", ")} din grilă.`;
  }
  if (!result.dimensionsMatch) return "Unitățile au dimensiuni diferite.";
  return result.correct
    ? "Rezultatul se încadrează în toleranța de 1%."
    : "Diferența depășește toleranța de 1%.";
}

function AnswerTool({ math }: { math: boolean }) {
  return (
    <Calculator action="Compară" run={math ? compareMath : comparePhysics}>
      <label className="block">
        Răspunsul tău
        <input
          name="answer"
          required
          maxLength={1024}
          placeholder={math ? "(x + 1)^2" : "2,5 kN sau A B D"}
          className={field}
        />
      </label>
      <label className="block">
        Răspunsul din barem
        <input
          name="expected"
          required
          maxLength={1024}
          placeholder={math ? "x^2 + 2*x + 1" : "2500 N sau A C D"}
          className={field}
        />
      </label>
      {math && (
        <label className="block">
          Domeniu (opțional)
          <input name="domain" maxLength={64} placeholder="x > 0" className={field} />
        </label>
      )}
    </Calculator>
  );
}

function EssayTool({ bac }: { bac: boolean }) {
  const [text, setText] = useState("");
  const { wordCount, paragraphCount, meetsMinimum, checklist } = checkRomanianEssayConstraints(text);
  return (
    <div className="space-y-2">
      <label className="block">
        {bac ? "Eseu · Subiectul III" : "Textul compunerii"}
        <textarea className={field} rows={6} value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <p role="status">
        {wordCount} {wordCount === 1 ? "cuvânt" : "cuvinte"} · {paragraphCount}{" "}
        {paragraphCount === 1 ? "paragraf" : "paragrafe"}
        {bac && (meetsMinimum ? " · Prag atins" : " · Sub pragul de 400")}
      </p>
      {bac && (
        <>
          <p className="text-zinc-600">
            Redactarea se punctează dacă ai minimum 400 de cuvinte și dezvolți subiectul. Verifică fiecare
            criteriu în barem.
          </p>
          {checklist.map((group) => (
            <fieldset key={group.label}>
              <legend className="font-semibold">
                {group.label} · {group.points} p
              </legend>
              {group.criteria.map(({ label, points }) => (
                <label key={label} className="flex items-start gap-2 py-1">
                  <input type="checkbox" className="mt-1" />
                  <span>
                    {label} · {points} p
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
        </>
      )}
    </div>
  );
}

export function SubjectToolsPanel({ exam }: { exam: ToolExam }) {
  const scopeKey = `${exam.category}-${exam.subject}`;
  const [openedScope, setOpenedScope] = useState<string | null>(null);
  const open = openedScope === scopeKey;
  let tool: ReactNode;
  switch (exam.subject) {
    case "informatica":
      tool = <PseudocodeTool />;
      break;
    case "matematica":
    case "fizica":
      tool = <AnswerTool math={exam.subject === "matematica"} />;
      break;
    case "romana":
      tool = <EssayTool bac={!exam.category || exam.category === "bac"} />;
      break;
    default:
      return null;
  }
  return (
    <details
      key={scopeKey}
      open={open}
      className="mt-6 min-w-0 rounded-xl border border-zinc-200 bg-[#f7f8f5] text-sm text-zinc-900"
    >
      <summary
        className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-zinc-900 transition hover:text-emerald-900 [&::-webkit-details-marker]:hidden"
        onClick={(event) => {
          event.preventDefault();
          setOpenedScope((current) => (current === scopeKey ? null : scopeKey));
        }}
      >
        <span>Verifică rezultatul</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </summary>
      {open && (
        <div className="border-t border-zinc-200/80 px-4 pb-4 pt-3">
          {tool}
        </div>
      )}
    </details>
  );
}
