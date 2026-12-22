import { subjects } from "@/components/subject-picker";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { nationalEvaluationExams, nationalEvaluationYears } from "@/lib/exams";
import { createPageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ year: string }> };
function parseYear(value: string) { const year = Number(value); return nationalEvaluationYears.includes(year) ? year : undefined; }
export const dynamicParams = false;
export function generateStaticParams() { return nationalEvaluationYears.map((year) => ({ year: String(year) })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const year = parseYear((await params).year); if (!year) notFound();
  return createPageMetadata({ title: `Evaluarea Națională ${year}: subiecte și bareme`, description: `Subiecte și bareme ${year} pentru clasa a VIII-a, la Română și Matematică.`, path: `/evaluare-nationala/${year}`, keywords: [`evaluarea nationala ${year}`, `subiecte clasa a 8-a ${year}`] });
}
export default async function NationalEvaluationYearPage({ params }: Props) {
  const year = parseYear((await params).year); if (!year) notFound();
  const counts = Object.fromEntries(["romana", "matematica"].map((subject) => [subject, nationalEvaluationExams.filter((exam) => exam.year === year && exam.subject === subject).length]));
  return (
    <main className="mx-auto min-h-[calc(100vh-3.5rem)] w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <header className="border-b border-zinc-200 pb-6">
        <Link href="/evaluare-nationala" className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800">Evaluarea Națională</Link>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{year}</h1>
      </header>
      <h2 className="mt-8 text-2xl font-semibold tracking-tight">Materii</h2>
      <nav aria-label="Materii" className="mt-5 grid gap-3 sm:grid-cols-2">
        {[{ slug: "romana", name: "Limba și literatura română" }, { slug: "matematica", name: "Matematică" }].map((item) => (
          <Link key={item.slug} href={`/evaluare-nationala/${item.slug}?year=${year}`}
            className={`border p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${subjects.find((subject) => subject.id === item.slug)?.accent}`}>
            <span className="text-lg font-semibold">{item.name}</span>
            <span className="mt-2 block text-sm text-current/80">{counts[item.slug]} variante</span>
          </Link>
        ))}
      </nav>
    </main>
  );
}
