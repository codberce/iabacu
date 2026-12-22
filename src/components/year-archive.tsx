import Link from "next/link";
import { ArrowRight, CalendarDays } from "lucide-react";

type Year = { year: number; examCount: number; subjectCount?: number };

export function YearArchive({ path, years }: { path: string; years: Year[] }) {
  const [current, ...previous] = years;
  if (!current) return null;
  return (
    <section className="py-8" aria-label="Ani de examen">
      <Link href={`${path}/${current.year}`}
        className="group flex items-center justify-between gap-5 border border-emerald-300 bg-emerald-50 p-5 text-emerald-950 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-7">
        <div>
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-emerald-800">
            <CalendarDays className="size-4" aria-hidden="true" />
            Cel mai recent
          </span>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{current.year}</h2>
          <p className="mt-1 text-sm text-emerald-900">
            {current.subjectCount && `${current.subjectCount} materii · `}{current.examCount} variante
          </p>
        </div>
        <ArrowRight className="h-5 w-5" aria-hidden="true" />
      </Link>
      <h2 className="mt-9 text-2xl font-semibold tracking-tight">Ani anteriori</h2>
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {previous.map(({ year, examCount }) => (
          <Link key={year} href={`${path}/${year}`}
            className="group flex min-h-28 flex-col justify-between border border-zinc-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-md sm:min-h-32">
            <ArrowRight className="size-4 self-end text-zinc-500 transition group-hover:translate-x-0.5" aria-hidden="true" />
            <span>
              <span className="block text-2xl font-semibold tracking-tight">{year}</span>
              <span className="mt-0.5 block text-sm text-zinc-600">{examCount} variante</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
