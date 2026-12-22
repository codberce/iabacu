"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, FileText } from "lucide-react";
import { withReturnPath } from "@/lib/return-path";
import { sessionName } from "@/lib/exam-display";
import { getRubricMismatchReason } from "@/lib/document-integrity";
import { ArchiveNavigation, type ArchiveNavItem } from "./archive-navigation";
import { ArchivePosition } from "./archive-position";
import {
  ArchiveFilters,
  type ArchiveFilterOption,
} from "@/components/archive-filters";
import { subjects } from "@/components/subject-picker";
import {
  ATTEMPTS_UPDATED_EVENT,
  attemptGrade,
  loadAttempts,
} from "@/lib/attempts";
import {
  archiveDefaultFilters,
  archiveFiltersFromRecord,
  archiveSearchIncludes,
  archiveSearchParams,
  type ArchiveFilterValues,
} from "@/lib/archive-search";
import { groupExamsByYear } from "@/lib/exam-grouping";
import { getExamVariants, subjectVariants } from "@/lib/exam-variants";
import type { AttemptRecord, Exam } from "@/lib/schemas";
import { formatScore } from "@/lib/score";

export type ExamGridNavItem = ArchiveNavItem;

export type ExamGridSearchParams = Record<
  string,
  string | string[] | undefined
>;

type ExamGridProps = {
  exams: Exam[];
  subject: Exam["subject"];
  title?: string;
  homeHref?: string;
  homeLabel?: string;
  archiveHref?: string;
  navItems?: ExamGridNavItem[];
  currentNavId?: string;
  navigationLabel?: "Materii" | "Clase";
  searchPlaceholder?: string;
  allSessionsLabel?: string;
  emptyMessage?: string;
  sessionLabels?: Partial<Record<Exam["sessionType"], string>>;
  initialSessionFilter?: Exam["sessionType"] | "all";
  defaultYearFilter?: number | "all";
  initialSearchParams?: ExamGridSearchParams;
  readFiltersFromUrl?: boolean;
  showProfilePicker?: boolean;
  footerContent?: ReactNode;
};

const defaultSessionLabels: Record<Exam["sessionType"], string> = {
  model: "Model",
  simulation: "Simulare",
  special: "Specială",
  final: "Sesiune finală",
  reserve: "Rezervă",
  autumn: "August",
};

function gridFilters(
  params: ExamGridSearchParams,
  options: Parameters<typeof archiveFiltersFromRecord>[1],
) {
  const filters = archiveFiltersFromRecord(params, options);
  const status = Array.isArray(params.status) ? params.status[0] : params.status;
  if (filters.progress === "all") {
    if (status === "todo") filters.progress = "not-started";
    if (status === "done") filters.progress = "started";
  }
  return filters;
}

function archivePathWithFilters(
  archiveHref: string,
  filters: ArchiveFilterValues,
  defaults: ArchiveFilterValues,
) {
  const url = new URL(archiveHref, "https://iabacu.local");
  url.search = archiveSearchParams(url.searchParams, filters, defaults);
  url.searchParams.delete("status");
  if (filters.progress === "started" || filters.progress === "not-started") {
    url.searchParams.delete("progress");
    url.searchParams.set("status", filters.progress === "started" ? "done" : "todo");
  }
  return `${url.pathname}${url.search}`;
}

export function ExamGrid({
  exams,
  subject,
  title,
  homeHref = "/bacalaureat",
  homeLabel = "Bacalaureat",
  archiveHref = `/${subject}`,
  navItems,
  currentNavId,
  navigationLabel = "Materii",
  searchPlaceholder = "Caută",
  allSessionsLabel = "Toate sesiunile",
  emptyMessage = "Nu există examene pentru filtrele alese.",
  sessionLabels,
  initialSessionFilter = "all",
  defaultYearFilter = "all",
  initialSearchParams = {},
  readFiltersFromUrl = false,
  showProfilePicker = true,
  footerContent,
}: ExamGridProps) {
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const bestAttempts = useMemo(() => {
    const best = new Map<string, AttemptRecord>();
    for (const attempt of attempts) {
      const current = best.get(attempt.examId);
      if (!current || attemptGrade(attempt) > attemptGrade(current)) {
        best.set(attempt.examId, attempt);
      }
    }
    return best;
  }, [attempts]);
  const profiles = useMemo(
    () => (showProfilePicker ? subjectVariants[subject] ?? [] : []),
    [showProfilePicker, subject],
  );
  const effectiveSessionLabels = useMemo(
    () => ({ ...defaultSessionLabels, ...sessionLabels }),
    [sessionLabels],
  );
  const navigationItems =
    navItems ??
    subjects.map((item) => ({
      id: item.id,
      label: item.name,
      href: item.href,
    }));
  const activeNavigationId = currentNavId ?? subject;
  const years = useMemo(
    () => Array.from(new Set(exams.map((exam) => exam.year))).sort((a, b) => b - a),
    [exams],
  );
  const sessionTypes = useMemo(
    () =>
      Array.from(new Set(exams.map((exam) => exam.sessionType))).sort((a, b) =>
        effectiveSessionLabels[a].localeCompare(effectiveSessionLabels[b], "ro"),
      ),
    [effectiveSessionLabels, exams],
  );
  const filterOptions = useMemo(
    () => ({
      years,
      sessions: sessionTypes,
      profiles,
      defaultYear: years.includes(defaultYearFilter as number)
        ? defaultYearFilter
        : "all" as const,
      defaultSession: sessionTypes.includes(initialSessionFilter as Exam["sessionType"])
        ? initialSessionFilter
        : "all",
    }),
    [defaultYearFilter, initialSessionFilter, profiles, sessionTypes, years],
  );
  const defaultFilters = useMemo<ArchiveFilterValues>(
    () => ({
      ...archiveDefaultFilters,
      year: filterOptions.defaultYear,
      session: filterOptions.defaultSession,
    }),
    [filterOptions.defaultSession, filterOptions.defaultYear],
  );
  const [filters, setFilters] = useState<ArchiveFilterValues>(() =>
    gridFilters(initialSearchParams, filterOptions),
  );
  const addressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const filteredExams = useMemo(() => {
    return exams.filter((exam) => {
      const best = bestAttempts.get(exam.id);
      const bestScore = best && attemptGrade(best);
      const textMatch = archiveSearchIncludes(
        [
          exam.title,
          exam.sessionLabel,
          exam.dateLabel,
          String(exam.year),
          effectiveSessionLabels[exam.sessionType],
          ...getExamVariants(exam),
        ].join(" "),
        filters.q,
      );
      const yearMatch = filters.year === "all" || exam.year === filters.year;
      const profileMatch =
        filters.profile === "all" ||
        getExamVariants(exam).includes(filters.profile);
      const sessionMatch =
        filters.session === "all" || exam.sessionType === filters.session;
      const statusMatch =
        filters.progress === "all" ||
        (filters.progress === "not-started" && bestScore == null) ||
        (filters.progress === "started" && bestScore != null) ||
        (filters.progress === "high" && bestScore != null && bestScore >= 9) ||
        (filters.progress === "needs-work" && bestScore != null && bestScore < 7);
      return textMatch && yearMatch && profileMatch && sessionMatch && statusMatch;
    });
  }, [bestAttempts, effectiveSessionLabels, exams, filters]);
  const grouped = useMemo(() => {
    let groups = groupExamsByYear(filteredExams);
    if (filters.sort === "oldest") groups = groups.toReversed();
    if (filters.sort === "unstarted") {
      groups = groups.map((group) => ({
        ...group,
        exams: group.exams.toSorted((a, b) => {
          const aStarted = Number(bestAttempts.has(a.id));
          const bStarted = Number(bestAttempts.has(b.id));
          return aStarted - bStarted || a.order - b.order;
        }),
      }));
    }
    return groups;
  }, [bestAttempts, filteredExams, filters.sort]);
  const returnHref = archivePathWithFilters(archiveHref, filters, defaultFilters);
  const sessionOptions: ArchiveFilterOption[] = sessionTypes.map((value) => ({
    value,
    label: effectiveSessionLabels[value],
  }));
  const profileOptions: ArchiveFilterOption[] = profiles.map((value) => ({
    value,
    label: value,
  }));

  useEffect(() => {
    const refresh = () => setAttempts(loadAttempts());
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener(ATTEMPTS_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener(ATTEMPTS_UPDATED_EVENT, refresh);
    };
  }, []);

  useEffect(() => {
    const restoreFilters = () => {
      setFilters(gridFilters(
        Object.fromEntries(new URLSearchParams(window.location.search)),
        filterOptions,
      ));
    };
    if (readFiltersFromUrl) restoreFilters();
    window.addEventListener("popstate", restoreFilters);
    return () => window.removeEventListener("popstate", restoreFilters);
  }, [defaultFilters.session, filterOptions, readFiltersFromUrl]);

  useEffect(() => {
    return () => {
      if (addressTimerRef.current) clearTimeout(addressTimerRef.current);
    };
  }, []);

  function updateFilters(
    next: ArchiveFilterValues,
    options?: { debounce?: boolean },
  ) {
    setFilters(next);
    if (addressTimerRef.current) clearTimeout(addressTimerRef.current);
    const updateAddress = () => {
      const nextPath = archivePathWithFilters(archiveHref, next, defaultFilters);
      window.history.replaceState(window.history.state, "", nextPath);
    };
    if (options?.debounce) {
      addressTimerRef.current = setTimeout(updateAddress, 180);
    } else {
      updateAddress();
    }
  }

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-[#f7f8f5] text-zinc-950">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <ArchivePosition path={returnHref} />
        <header className="relative lg:pb-2">
          <Link
            href={homeHref}
            className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800 hover:text-emerald-950"
          >
            {homeLabel}
          </Link>
          <h1 className="mt-4 text-balance text-2xl font-semibold tracking-[-0.04em] min-[360px]:text-3xl text-zinc-950 sm:text-4xl">
            {title ?? subjects.find((item) => item.id === subject)?.name}
          </h1>
          <ArchiveNavigation
            label={navigationLabel}
            items={navigationItems.filter((item) => item.id !== activeNavigationId).map((item) => {
              const target = new URL(item.href, "https://iabacu.local");
              if (filters.year !== "all") target.searchParams.set("year", String(filters.year));
              return {
                ...item,
                href: target.pathname + target.search,
                accent: subjects.find((subject) => subject.id === item.id)?.accent,
              };
            })}
          />
        </header>

        <ArchiveFilters
          filters={filters}
          years={years}
          sessions={sessionOptions}
          profiles={profileOptions}
          searchPlaceholder={searchPlaceholder}
          allSessionsLabel={allSessionsLabel}
          defaultFilters={defaultFilters}
          resultCount={filteredExams.length}
          onChange={updateFilters}
        />

        <div className="flex flex-col gap-8">
          {grouped.length === 0 ? (
            <section className="border border-dashed border-zinc-300 bg-white p-6 text-sm text-zinc-700">
              {emptyMessage}
            </section>
          ) : null}
          {grouped.map(({ year, exams: yearExams }) => (
            <section key={year} className="flex flex-col gap-3">
              {grouped.length > 1 || filters.year === "all" ? (
                <h2 className="border-b border-zinc-200 pb-2 text-2xl font-semibold">{year}</h2>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {yearExams.map((exam) => {
                  const best = bestAttempts.get(exam.id);
                  const mismatch = getRubricMismatchReason(exam.id);
                  const profileLabels = getExamVariants(exam);
                  const profile = showProfilePicker && exam.profile !== "General"
                    ? profileLabels.join(" / ") || exam.profile : "";
                  const hasDetails = Boolean(profile || best || mismatch);
                  const session = sessionName(exam);
                  const date = exam.dateLabel !== String(year) ? exam.dateLabel : undefined;
                  const examHref = withReturnPath(`/exam/${exam.id}`, returnHref);
                  return (
                    <Link
                      key={exam.id}
                      href={examHref}
                      prefetch={false}
                      onClick={() => {
                        if (addressTimerRef.current) {
                          clearTimeout(addressTimerRef.current);
                          window.history.replaceState(window.history.state, "", returnHref);
                        }
                      }}
                      className={`group flex min-h-24 flex-col justify-between gap-5 border border-zinc-200 bg-white p-4 text-zinc-950 shadow-sm transition hover:-translate-y-0.5 hover:border-zinc-400 hover:shadow-md ${
                        hasDetails ? "sm:min-h-36" : ""
                      }`}
                    >
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block text-base font-semibold leading-6 sm:text-lg">{session}</span>
                          {date && (
                            <span className="mt-1 flex items-center gap-1.5 text-sm text-zinc-600">
                              <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
                              {date}
                            </span>
                          )}
                        </span>
                        <FileText className="size-5 shrink-0 text-zinc-500 group-hover:text-emerald-800" aria-hidden="true" />
                      </span>
                      {hasDetails && (
                        <span className="flex flex-wrap items-end gap-x-4 gap-y-1 text-sm font-medium">
                          {profile && <span className="font-semibold text-zinc-900">{profile}</span>}
                          {mismatch && <span className="text-amber-900">Barem nepotrivit</span>}
                          {best && (
                            <span className="ml-auto font-semibold tabular-nums text-emerald-900">
                              {best.source === "manual" ? `${best.score}/${best.maxScore}` : `Nota ${formatScore(best.score).replace(".", ",")}`}
                            </span>
                          )}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        {footerContent}
      </div>
    </main>
  );
}
