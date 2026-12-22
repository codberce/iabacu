"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, Ellipsis, ExternalLink, FileText, X } from "lucide-react";
import { ATTEMPTS_UPDATED_EVENT, loadAttempts, recordManualAttempt } from "@/lib/attempts";
import { isOlympiadExam } from "@/lib/barem-chat";
import { AiFeatureAccessCard } from "@/components/ai-feature-access";
import { ComparisonToggle, ExamBreadcrumbs } from "@/components/paired-exam-desk";
import { formatExamWorkspaceHeading, gradeLabel, olympiadGradeNumber } from "@/lib/exam-display";
import { getRubricMismatchReason, type ExamDocumentKind } from "@/lib/document-integrity";
import type { Exam } from "@/lib/schemas";

const controlClass =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-2 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-950 sm:px-3 lg:min-h-10";
const pointsClass =
  "h-10 min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 text-center text-base font-semibold tabular-nums text-zinc-950 outline-none transition [appearance:textfield] focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus-visible:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

function manualScoreFor(examId: string) {
  const attempt = loadAttempts().find((item) => item.examId === examId && item.source === "manual");
  return attempt?.source === "manual" ? attempt : undefined;
}

function ManualScore({ exam, durationSec }: { exam: Exam; durationSec?: number }) {
  const [saved, setSaved] = useState(() => manualScoreFor(exam.id));
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function close() {
    setEditing(false);
    trigger.current?.focus({ preventScroll: true });
  }

  const customMaximum = isOlympiadExam(exam) && exam.maxScore == null;
  const maximum = exam.maxScore ?? saved?.maxScore ?? 100;

  useEffect(() => {
    const refresh = () => setSaved(manualScoreFor(exam.id));
    window.addEventListener("storage", refresh);
    window.addEventListener(ATTEMPTS_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener(ATTEMPTS_UPDATED_EVENT, refresh);
    };
  }, [exam.id]);

  useEffect(() => {
    if (!editing) return;
    function closeOutside(event: Event) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setEditing(false);
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [editing]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const score = Number(data.get("score"));
    const maxScore = customMaximum ? Number(data.get("maxScore")) : maximum;
    if (maxScore <= 0 || score < 0 || score > maxScore) {
      setError("Verifică punctajul și maximul din barem.");
      return;
    }
    try {
      recordManualAttempt({
        examId: exam.id,
        score,
        maxScore,
        durationSec: durationSec ?? saved?.durationSec,
        note: saved?.note,
      });
      close();
    } catch {
      setError("Punctajul nu a putut fi salvat pe acest dispozitiv.");
    }
  }

  const accessibleLabel = saved
    ? `Punctaj manual ${saved.score} / ${saved.maxScore}`
    : "Punctaj manual";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        ref={trigger}
        aria-label={accessibleLabel}
        aria-expanded={editing}
        aria-haspopup="dialog"
        className={`${controlClass} ${
          editing
            ? "bg-zinc-200/60 text-zinc-950"
            : saved
              ? "text-emerald-900"
              : ""
        }`}
        title={saved ? "Modifică punctajul" : "Notează punctajul obținut"}
        onClick={() => {
          setError("");
          setEditing((open) => !open);
        }}
      >
        {saved ? (
          <span className="tabular-nums">{saved.score}/{saved.maxScore}</span>
        ) : "Punctaj"}
      </button>

      {editing && (
        <form
          role="dialog"
          aria-label="Punctaj manual"
          onSubmit={save}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              close();
            }
          }}
          className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-72 max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-auto lg:absolute lg:left-auto lg:right-0 lg:top-full lg:mt-2 lg:translate-none rounded-2xl border border-zinc-200 bg-white p-4 shadow-[0_12px_32px_rgba(0,0,0,0.10)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-zinc-900">
              Punctaj manual
            </span>
            <button
              type="button"
              onClick={close}
              aria-label="Anulează"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 flex items-center gap-2 text-sm text-zinc-600">
            <input
              aria-label="Punctaj manual"
              name="score"
              type="number"
              inputMode="decimal"
              min={0}
              max={customMaximum ? undefined : maximum}
              step="any"
              required
              autoFocus
              placeholder="0"
              defaultValue={saved?.score}
              className={pointsClass}
            />
            <span className="shrink-0 font-medium text-zinc-400">/</span>
            {customMaximum ? (
              <input
                aria-label="Punctaj maxim"
                name="maxScore"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                required
                defaultValue={maximum}
                className={pointsClass}
              />
            ) : (
              <span className="shrink-0 font-semibold tabular-nums text-zinc-700">
                {maximum}
              </span>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-xl bg-emerald-800 px-3 text-sm font-semibold text-white transition hover:bg-emerald-900"
          >
            Salvează
          </button>
        </form>
      )}
    </div>
  );
}

const platformNames = {
  kilonova: "Kilonova",
  mlcompete: "MLCompete",
  cyberedu: "CyberEDU",
};

type WorkspaceHeaderProps = {
  exam: Exam;
  kind: ExamDocumentKind;
  backHref?: string;
  pairedHref: string;
  timer?: ReactNode;
  runningTime?: string;
  tools: { open: boolean; setOpen: (open: boolean) => void };
  durationSec?: number;
  rubricMismatch: boolean;
  comparison?: { active: boolean; toggle: () => void };
  ai?: { open: boolean; locked: boolean; toggle: () => void };
};

export function WorkspaceHeader({
  exam, kind, backHref, pairedHref, timer, runningTime, tools, durationSec, rubricMismatch, comparison, ai,
}: WorkspaceHeaderProps) {
  const subject = kind === "subject";
  const heading = formatExamWorkspaceHeading(exam);
  const platformName = exam.platform && platformNames[exam.platform.provider];
  const grade = exam.platform && olympiadGradeNumber(exam);
  const pdfPath = subject ? exam.examPdfPath : exam.baremPdfPath;
  const hasPair = !subject || (!exam.platform && exam.baremPdfPath && exam.baremPdfPath !== exam.examPdfPath);
  const baremLabel = rubricMismatch ? "Barem de verificat" : "Barem";
  const aiLabel = subject ? "Corector AI" : "Asistent barem";
  const aiButton = useRef<HTMLButtonElement>(null);
  const toolsButton = useRef<HTMLButtonElement>(null);
  const collapsible = !exam.platform && (hasPair || ai);

  return (
    <header
      className="flex min-w-0 flex-col gap-3 rounded-2xl border border-zinc-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.035)] sm:px-4"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        if (ai?.open && ai.locked) {
          ai.toggle();
          aiButton.current?.focus({ preventScroll: true });
        } else if (tools.open && toolsButton.current?.offsetWidth) {
          tools.setOpen(false);
          toolsButton.current.focus({ preventScroll: true });
        }
      }}
    >
      <div className={`flex min-w-0 flex-col ${exam.platform ? "gap-6 px-2 py-4 sm:p-5" : "gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-5"}`}>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Link
            href={backHref ?? `/${exam.subject}`}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100"
            aria-label="Înapoi la lista de examene"
            title="Înapoi"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1
              id={subject ? "exam-workspace-title" : "barem-workspace-title"}
              className={exam.platform ? "text-2xl font-semibold tracking-tight sm:text-3xl" : "text-balance text-lg font-semibold leading-6 sm:text-xl"}
            >
              {exam.platform ? exam.sessionLabel : heading.primary}
            </h1>
            <div className="mt-0.5 flex items-baseline gap-1.5 text-sm leading-5 text-zinc-600">
              <ExamBreadcrumbs exam={exam} kind={kind} subjectHref={subject ? undefined : pairedHref} />
              <span aria-hidden="true">·</span>
              {exam.platform ? (
                <span>
                  {exam.year}
                  <span className="lg:hidden"> · {heading.primary}</span>
                  {grade && <span className="hidden lg:inline"> · {gradeLabel(grade)}</span>}
                </span>
              ) : <span>{heading.secondary}</span>}
            </div>
          </div>
          {!subject && timer}
        </div>

        <div className={`flex flex-wrap items-center justify-between gap-y-3 sm:gap-x-2 lg:shrink-0 ${exam.platform ? "sm:justify-start lg:pl-[52px]" : "lg:justify-end"}`}>
          {exam.platform && (
            <a
              href={exam.platform.url}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex min-h-11 items-center justify-center gap-2 bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 ${subject ? "" : "max-sm:w-full"}`}
            >
              {subject ? `Rezolvă pe ${platformName}` : `Verifică rezultatul pe ${platformName}`}
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          )}
          {hasPair && (
            <div className="inline-flex items-center">
              <Link href={pairedHref} className={`${controlClass} border border-zinc-200 bg-zinc-50`}>
                <FileText className="hidden size-4 sm:block" aria-hidden="true" />
                {subject ? baremLabel : exam.platform ? "Probă" : "Subiect"}
              </Link>
              {comparison && <ComparisonToggle primary={kind} active={comparison.active} onToggle={comparison.toggle} />}
            </div>
          )}
          {ai && (
            <button
              ref={aiButton}
              type="button"
              aria-expanded={ai.open}
              aria-controls={ai.open ? "workspace-ai-panel" : undefined}
              className={`${controlClass} aria-expanded:bg-emerald-50 aria-expanded:text-emerald-900`}
              onClick={() => {
                if (!ai.open) tools.setOpen(false);
                ai.toggle();
              }}
            >
              {aiLabel}
            </button>
          )}
          {collapsible && (
            <button
              ref={toolsButton}
              type="button"
              aria-expanded={tools.open}
              aria-controls="workspace-tools"
              aria-label="Instrumente"
              title="Instrumente"
              className={`${controlClass} min-w-11 lg:hidden`}
              onClick={() => {
                if (ai?.open) ai.toggle();
                tools.setOpen(!tools.open);
              }}
            >
              {runningTime && !tools.open ? <span className="tabular-nums">{runningTime}</span> : (
                <>
                  <Ellipsis className="size-5 min-[375px]:hidden" aria-hidden="true" />
                  <span className="max-[375px]:hidden">Instrumente</span>
                </>
              )}
              <ChevronDown className={`size-4 max-[375px]:hidden ${tools.open ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
          )}
          <div
            id="workspace-tools"
            className={`items-center gap-2 lg:flex ${collapsible
              ? `w-full flex-wrap justify-between max-lg:border-t max-lg:border-zinc-100 max-lg:pt-3 lg:w-auto ${tools.open ? "flex" : "hidden"}`
              : "flex"} ${exam.platform ? "lg:order-last" : "lg:order-first"}`}
          >
            {subject && timer}
            <ManualScore key={exam.id} exam={exam} durationSec={durationSec} />
            {!exam.platform && pdfPath && (
              <a href={pdfPath} target="_blank" rel="noreferrer" aria-label="Deschide PDF"
                className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-semibold text-emerald-800 lg:hidden">
                PDF <ExternalLink className="size-4 max-[375px]:hidden" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>
      {ai?.open && ai.locked && (
        <aside id="workspace-ai-panel" aria-label={aiLabel}>
          <AiFeatureAccessCard kind={subject ? "corrector" : "questions"} />
        </aside>
      )}
      {rubricMismatch && <RubricMismatchNotice examId={exam.id} />}
    </header>
  );
}

function RubricMismatchNotice({ examId }: { examId: string }) {
  return (
    <p
      role="note"
      className="w-full rounded-xl border border-amber-200/80 bg-amber-50 px-3.5 py-2 text-sm text-amber-950"
    >
      {getRubricMismatchReason(examId)} Corectarea AI și asistentul pentru barem sunt dezactivate.{" "}
      <Link href="/arhiva/verificare#mismatch-title" className="font-semibold underline">Propune o sursă</Link>
    </p>
  );
}
