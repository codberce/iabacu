import Link from "next/link";
import { ArrowLeft, ExternalLink, FileText } from "lucide-react";
import type { ExamDocumentKind } from "@/lib/document-integrity";
import { resolveExamCollectionMeta } from "@/lib/exam-collection-meta";
import { formatExamWorkspaceHeading, gradeLabel, olympiadGradeNumber } from "@/lib/exam-display";
import type { Exam } from "@/lib/schemas";
import { baremPagePath, examPagePath, hasDistinctBaremPage } from "@/lib/seo";

const platformNames = {
  kilonova: "Kilonova",
  mlcompete: "MLCompete",
  cyberedu: "CyberEDU",
};

type ExamWorkspaceShellProps = {
  exam: Exam;
  kind: ExamDocumentKind;
  collectionPath: string;
};

// Server-rendered header matching WorkspaceHeader so crawlers and first paint
// see the canonical H1, breadcrumbs, and Subiect/Barem link before PDF.js mounts.
export function ExamWorkspaceShell({ exam, kind, collectionPath }: ExamWorkspaceShellProps) {
  const subject = kind === "subject";
  const heading = formatExamWorkspaceHeading(exam);
  const { breadcrumbs } = resolveExamCollectionMeta(exam, kind);
  const platformName = exam.platform && platformNames[exam.platform.provider];
  const grade = exam.platform && olympiadGradeNumber(exam);
  const hasPair = !subject || hasDistinctBaremPage(exam);
  const pairedHref = subject ? baremPagePath(exam) : examPagePath(exam);

  return (
    <section
      aria-labelledby={subject ? "exam-workspace-title" : "barem-workspace-title"}
      className="bg-background text-zinc-950"
    >
      <div
        className={`mx-auto flex w-full min-w-0 flex-col gap-3 p-3 lg:p-4 ${
          exam.platform
            ? "max-w-3xl py-7 sm:py-10"
            : "max-w-[1800px] lg:grid lg:h-[calc(100dvh-3.5rem)] lg:min-h-[540px] lg:grid-rows-[auto_minmax(0,1fr)]"
        }`}
      >
        <header className="flex min-w-0 flex-col gap-3 rounded-2xl border border-zinc-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.035)] sm:px-4">
          <div
            className={`flex min-w-0 flex-col ${
              exam.platform
                ? "gap-6 px-2 py-4 sm:p-5"
                : "gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-5"
            }`}
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Link
                href={collectionPath}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100"
                aria-label="Înapoi la lista de examene"
                title="Înapoi"
              >
                <ArrowLeft className="size-5" aria-hidden="true" />
              </Link>
              <div className="min-w-0 flex-1">
                <h1
                  id={subject ? "exam-workspace-title" : "barem-workspace-title"}
                  className={
                    exam.platform
                      ? "text-2xl font-semibold tracking-tight sm:text-3xl"
                      : "text-balance text-lg font-semibold leading-6 sm:text-xl"
                  }
                >
                  {exam.platform ? exam.sessionLabel : heading.primary}
                </h1>
                <div className="mt-0.5 flex items-baseline gap-1.5 text-sm leading-5 text-zinc-600">
                  <nav aria-label="Navigare ierarhică" className="min-w-0 shrink-0 lg:shrink">
                    <ol className="flex items-center gap-1.5">
                      {breadcrumbs.map(({ href, name }, index) => (
                        <li
                          key={href}
                          className="hidden min-w-0 items-center gap-1.5 first:shrink-0 last:flex last:shrink-0 lg:flex"
                        >
                          {index > 0 && (
                            <span aria-hidden="true" className="hidden text-zinc-400 lg:inline">
                              /
                            </span>
                          )}
                          {index === breadcrumbs.length - 1 ? (
                            <span aria-current="page" title={name} className="text-zinc-700">
                              {subject ? (exam.platform ? "Probă" : "Subiect") : name}
                            </span>
                          ) : (
                            <Link
                              href={href}
                              title={name}
                              aria-label={!subject && index === breadcrumbs.length - 2 ? name : undefined}
                              className="truncate transition hover:text-emerald-800 hover:underline"
                            >
                              {!subject && index === breadcrumbs.length - 2
                                ? exam.platform
                                  ? "Probă"
                                  : "Subiect"
                                : name}
                            </Link>
                          )}
                        </li>
                      ))}
                    </ol>
                  </nav>
                  <span aria-hidden="true">·</span>
                  {exam.platform ? (
                    <span>
                      {exam.year}
                      <span className="lg:hidden"> · {heading.primary}</span>
                      {grade && <span className="hidden lg:inline"> · {gradeLabel(grade)}</span>}
                    </span>
                  ) : (
                    <span>{heading.secondary}</span>
                  )}
                </div>
              </div>
            </div>

            <div
              className={`flex flex-wrap items-center gap-2 lg:shrink-0 ${
                exam.platform ? "sm:justify-start lg:pl-[52px]" : "lg:justify-end"
              }`}
            >
              {exam.platform && (
                <a
                  href={exam.platform.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center justify-center gap-2 bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  {subject ? `Rezolvă pe ${platformName}` : `Verifică rezultatul pe ${platformName}`}
                  <ExternalLink className="size-4" aria-hidden="true" />
                </a>
              )}
              {hasPair && (
                <Link
                  href={pairedHref}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-950 lg:min-h-10"
                >
                  <FileText className="hidden size-4 sm:block" aria-hidden="true" />
                  {subject ? "Barem" : exam.platform ? "Probă" : "Subiect"}
                </Link>
              )}
            </div>
          </div>
        </header>

        {!exam.platform && (
          <div
            aria-busy="true"
            className="flex min-h-[55vh] items-center justify-center rounded-2xl border border-zinc-200/80 bg-white shadow-sm lg:min-h-0"
          >
            <div className="flex items-center gap-3 text-sm font-semibold text-zinc-600">
              <span
                className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-300 border-t-emerald-700"
                aria-hidden="true"
              />
              Se încarcă documentul PDF
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
