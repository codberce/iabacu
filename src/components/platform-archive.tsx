import { gradeLabel } from "@/lib/exam-display";
import { PlatformFilterForm } from "./archive-filters";
import { ArchiveNavigation } from "./archive-navigation";
import { ArchivePosition } from "./archive-position";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Search,
} from "lucide-react";
import {
  getOlympiadGradesForSubject,
  getPlatformArchive,
  platformArchivePath,
  type OlympiadGrade,
  type OlympiadStageSlug,
} from "@/lib/competitions";
import { getOlympiadSubject, type OlympiadSubjectId } from "@/lib/olympiad-subjects";
import { withReturnPath } from "@/lib/return-path";
import { absoluteUrl, siteName, siteUrl } from "@/lib/seo";
import type { Exam } from "@/lib/schemas";

const stageLabelMap: Record<OlympiadStageSlug, string> = {
  locala: "Locală",
  judeteana: "Județeană",
  nationala: "Națională",
};

type PlatformArchiveProps = {
  olympiadSubject: OlympiadSubjectId;
  grade: OlympiadGrade;
  stage?: string;
  year?: string;
  q?: string;
  page?: string;
};

export function PlatformArchive({
  olympiadSubject,
  grade,
  stage,
  year,
  q,
  page,
}: PlatformArchiveProps) {
  const subject = getOlympiadSubject(olympiadSubject);
  if (!subject || subject.mode !== "platform") {
    return null;
  }
  const archive = getPlatformArchive({
    olympiadSubject,
    grade,
    stage,
    year,
    q,
    page,
  });
  const grades = getOlympiadGradesForSubject(olympiadSubject);
  const title = `${subject.olympiadName} · ${gradeLabel(grade)}`;
  const canonicalPath = platformArchivePath({
    olympiadSubject,
    grade,
    stage: "all",
    year: "all",
    q: "",
    page: 1,
  });
  const pagePath = platformArchivePath({
    olympiadSubject,
    grade,
    stage: archive.filters.stage,
    year: archive.filters.year,
    q: archive.filters.q,
    page: archive.page,
  });
  const previousHref = archive.hasPrevious
    ? platformArchivePath({
        olympiadSubject,
        grade,
        stage: archive.filters.stage,
        year: archive.filters.year,
        q: archive.filters.q,
        page: archive.page - 1,
      })
    : null;
  const nextHref = archive.hasNext
    ? platformArchivePath({
        olympiadSubject,
        grade,
        stage: archive.filters.stage,
        year: archive.filters.year,
        q: archive.filters.q,
        page: archive.page + 1,
      })
    : null;

  return (
    <>
      <ArchivePosition path={pagePath} />
      <PlatformArchiveJsonLd
        pagePath={pagePath}
        title={title}
        archive={archive}
      />
      <main className="min-h-[calc(100vh-3.5rem)] bg-[#f7f8f5] text-zinc-950">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <header className="relative lg:border-b lg:border-zinc-200/80 lg:pb-6">
            <Link
              href="/olimpiade"
              className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800 hover:text-emerald-950"
            >
              Olimpiade
            </Link>
            <h1 className="mt-4 text-balance text-2xl font-semibold tracking-[-0.04em] min-[360px]:text-3xl sm:text-4xl">
              {subject.name} · {gradeLabel(grade)}
            </h1>
            <ArchiveNavigation
              label="Clase"
              items={grades.filter((item) => item !== grade).map((item) => ({
                id: String(item),
                label: gradeLabel(item).replace("Clasa ", ""),
                href: platformArchivePath({
                  olympiadSubject,
                  grade: item,
                  stage: archive.filters.stage,
                  year: archive.filters.year,
                  q: archive.filters.q,
                  page: 1,
                }),
              }))}
            />
          </header>

          <PlatformFilterForm action={canonicalPath}>
            <input type="hidden" name="clasa" value={grade} />
            <div className="col-span-2 flex min-w-0 items-center rounded-xl border border-zinc-300 bg-white pl-3 focus-within:ring-2 focus-within:ring-emerald-700 lg:col-span-1">
              <input
                type="search"
                name="q"
                aria-label="Caută probe"
                defaultValue={archive.filters.q}
                placeholder="Titlu, an sau etapă"
                className="min-h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
              <button type="submit" aria-label="Caută" className="grid size-11 place-items-center text-zinc-700 hover:bg-zinc-100 focus-visible:-outline-offset-2">
                <Search className="size-4" aria-hidden="true" />
              </button>
            </div>
            <label className="min-w-0">
              <span className="sr-only">An</span>
              <span className="flex min-h-11 items-center gap-2 rounded-xl border focus-within:ring-2 focus-within:ring-emerald-700 border-zinc-300 bg-white px-3 text-sm">
                <select
                  name="an"
                  defaultValue={archive.filters.year === "all" ? "all" : String(archive.filters.year)}
                  className="min-w-0 w-full bg-transparent outline-none lg:w-28"
                >
                  <option value="all">Toți anii</option>
                  {archive.years.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <label className="min-w-0">
              <span className="sr-only">Etapă</span>
              <span className="flex min-h-11 items-center gap-2 rounded-xl border focus-within:ring-2 focus-within:ring-emerald-700 border-zinc-300 bg-white px-3 text-sm">
                <select
                  name="etapa"
                  defaultValue={archive.filters.stage}
                  className="min-w-0 w-full bg-transparent outline-none lg:w-36"
                >
                  <option value="all">Toate etapele</option>
                  {archive.stages.map((slug) => (
                    <option key={slug} value={slug}>
                      {stageLabelMap[slug]}
                    </option>
                  ))}
                </select>
              </span>
            </label>
          </PlatformFilterForm>

          <p className="text-sm text-zinc-600" aria-live="polite">
            {archive.total === 0
              ? "Nu există probe pentru filtrele alese."
              : `${archive.startIndex}–${archive.endIndex} din ${archive.total}`}
          </p>

          {archive.exams.length > 0 && (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {archive.exams.map((exam, index) => (
                <li
                  key={exam.id}
                  aria-posinset={archive.startIndex + index}
                  aria-setsize={archive.total}
                >
                  <PlatformTaskCard
                    exam={exam}
                    returnPath={pagePath}
                  />
                </li>
              ))}
            </ul>
          )}

          <nav
            aria-label="Paginare"
            className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4"
          >
            <div className="text-sm text-zinc-600">
              Pagina {archive.page} din {archive.totalPages}
            </div>
            <div className="flex items-center gap-2">
              {previousHref ? (
                <Link
                  href={previousHref}
                  rel="prev"
                  aria-label={`Pagina anterioară (${archive.page - 1})`}
                  className="inline-flex min-h-10 items-center gap-2 border border-zinc-300 bg-white px-3 text-sm font-semibold transition hover:border-zinc-950"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Înapoi
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className="inline-flex min-h-10 items-center gap-2 border border-zinc-200 bg-zinc-100 px-3 text-sm font-semibold text-zinc-400"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Înapoi
                </span>
              )}
              {nextHref ? (
                <Link
                  href={nextHref}
                  rel="next"
                  aria-label={`Pagina următoare (${archive.page + 1})`}
                  className="inline-flex min-h-10 items-center gap-2 border border-zinc-300 bg-white px-3 text-sm font-semibold transition hover:border-zinc-950"
                >
                  Înainte
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className="inline-flex min-h-10 items-center gap-2 border border-zinc-200 bg-zinc-100 px-3 text-sm font-semibold text-zinc-400"
                >
                  Înainte
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              )}
            </div>
          </nav>
        </div>
      </main>
    </>
  );
}

function PlatformTaskCard({
  exam,
  returnPath,
}: {
  exam: Exam;
  returnPath: string;
}) {
  const examHref = withReturnPath(`/exam/${exam.id}`, returnPath);
  return (
    <article className="h-full">
      <Link
        prefetch={false}
        href={examHref}
        className="group flex h-full min-h-24 flex-col justify-between gap-4 border border-zinc-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-zinc-400 hover:shadow-md sm:min-h-28"
      >
        <h2 className="wrap-anywhere font-semibold leading-6 sm:text-lg">{exam.sessionLabel}</h2>
        <span className="flex items-center justify-between text-sm tabular-nums text-zinc-600">
          {exam.year}
          <ArrowRight className="size-4 group-hover:text-emerald-800" aria-hidden="true" />
        </span>
      </Link>
    </article>
  );
}

function PlatformArchiveJsonLd({
  pagePath,
  title,
  archive,
}: {
  pagePath: string;
  title: string;
  archive: ReturnType<typeof getPlatformArchive>;
}) {
  if (archive.exams.length === 0) return null;
  const data = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: title,
    url: absoluteUrl(pagePath),
    isPartOf: { "@type": "WebSite", name: siteName, url: siteUrl },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: archive.exams.length,
      itemListOrder: "https://schema.org/ItemListOrderDescending",
      itemListElement: archive.exams.map((exam, index) => ({
        "@type": "ListItem",
        position: archive.startIndex + index,
        name: exam.title,
        url: absoluteUrl(`/exam/${exam.id}`),
      })),
    },
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}
