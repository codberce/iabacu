import { gradeLabel } from "@/lib/exam-display";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { gradeAccents } from "./grade-accents";
import {
  getOlympiadStage,
  olympiadArchivePathForSubject,
  getOlympiadGradesForSubject,
  olympiadGrades,
  type OlympiadGrade,
  type OlympiadStageSlug,
} from "@/lib/competitions";
import { getOlympiadSubject, type OlympiadSubjectId } from "@/lib/olympiad-subjects";

const gradeGroups: Array<{
  id: string;
  label: string;
  grades: readonly OlympiadGrade[];
}> = [
  { id: "gimnaziu", label: "Gimnaziu", grades: olympiadGrades.slice(0, 4) },
  { id: "liceu", label: "Liceu", grades: olympiadGrades.slice(4) },
];

export function OlympiadGradePicker({
  olympiadSubject = "matematica",
  stage,
  selection,
}: {
  selection?: { path: string; label: string; grades: readonly OlympiadGrade[] };
  olympiadSubject?: OlympiadSubjectId;
  stage?: OlympiadStageSlug;
}) {
  const subject = getOlympiadSubject(olympiadSubject);
  if (!subject) return null;
  const availableGrades = new Set(selection?.grades ?? getOlympiadGradesForSubject(olympiadSubject));
  const groups = gradeGroups
    .map((group) => ({
      ...group,
      grades: group.grades.filter((grade) => availableGrades.has(grade)),
    }))
    .filter((group) => group.grades.length > 0);

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-[#f7f8f5] text-zinc-950">
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-9 lg:px-8">
        <header className="border-b border-zinc-200/80 pb-6">
          <Link
            href="/olimpiade"
            className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800 hover:text-emerald-950"
          >
            Olimpiade
          </Link>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
            {subject.olympiadName}
          </h1>
          {(selection || stage) && (
            <p className="mt-2 text-zinc-700">{selection?.label ?? getOlympiadStage(stage!)?.name}</p>
          )}
        </header>

        <div className="mt-7 space-y-8">
          {groups.map((group) => (
            <section key={group.id} aria-labelledby={`grades-${group.id}`}>
              <h2
                id={`grades-${group.id}`}
                className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500"
              >
                {group.label}
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                {group.grades.map((grade) => (
                  <Link
                    key={grade}
                    href={selection ? `${selection.path}?clasa=${grade}` : olympiadArchivePathForSubject(olympiadSubject, grade, stage)}
                    className={`group flex min-h-28 flex-col justify-between border p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:min-h-40 sm:p-5 ${gradeAccents[grade - 5]}`}
                  >
                    <span className="text-lg font-semibold tracking-tight sm:text-xl">{gradeLabel(grade)}</span>
                    <ArrowRight className="size-4 self-end opacity-70 transition group-hover:translate-x-0.5" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
