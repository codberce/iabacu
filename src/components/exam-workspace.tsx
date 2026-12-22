"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { capabilitiesForExam } from "@/lib/document-integrity";
import { PairedExamDesk, useExerciseNavigation, type ExerciseItem } from "@/components/paired-exam-desk";
import { WorkspaceHeader } from "@/components/workspace-controls";
import { isOlympiadExam } from "@/lib/barem-chat";
import {
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
} from "lucide-react";
import { PaperCapture, usePaperCapture } from "@/components/paper-capture";
import { saveGradingAttempt } from "@/lib/attempts";
import type { Exam, GradeResult } from "@/lib/schemas";
import { formatScore, scoreBand } from "@/lib/score";
import {
  formatDuration,
} from "@/lib/timer";
import {
  isOficiuItem,
  recomputeGradeWithOverrides,
} from "@/lib/grading";
import { gradingStageMessage } from "@/lib/grading-progress";

import {
  AiFeatureAccessSkeleton,
  useAiFeatureAccess,
} from "@/components/ai-feature-access";
import {
  readWorkspace,
  reconcileWorkspace,
  saveWorkspace,
  writeWorkspace,
  type WorkspaceGrade,
} from "@/lib/workspace-store";
import {
  dismissGradingSession,
  getGradingSession,
  startGradingSession,
  stopGradingSession,
  subscribeGradingSession,
} from "@/lib/grading-session";

const AiMessage = dynamic(
  () => import("@/components/ai-message").then((mod) => mod.AiMessage),
  { ssr: false },
);

type ExamWorkspaceProps = {
  exam: Exam;
  exerciseItems?: readonly ExerciseItem[];
  backHref?: string;
  baremHref?: string;
  learningContext?: { workspaceId: string; activityId: string };
};

const maxFiles = 8;

const PHOTO_REFERENCE_PATTERN = /Poza\s+(\d+)/g;

function readSavedTimer(
  timerStorageKey: string,
): { elapsed: number; wasRunning: boolean; leftAt: number | null } {
  try {
    const saved = window.localStorage.getItem(timerStorageKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      const elapsed = typeof parsed.elapsed === "number" ? parsed.elapsed : 0;
      const wasRunning = parsed.wasRunning === true;
      const leftAt = typeof parsed.leftAt === "number" ? parsed.leftAt : null;
      return { elapsed, wasRunning, leftAt };
    }
  } catch {
    // ignore
  }
  return { elapsed: 0, wasRunning: false, leftAt: null };
}

function renderPhotoLinkedEvidence(
  text: string,
  photoCount: number,
  onJump: (photoNumber: number) => void,
): ReactNode {
  if (!text || !photoCount) return text;
  PHOTO_REFERENCE_PATTERN.lastIndex = 0;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PHOTO_REFERENCE_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const photoNumber = Number(match[1]);
    nodes.push(
      photoNumber < 1 || photoNumber > photoCount ? match[0] :
      <button
        aria-haspopup="dialog"
        key={`poza-ref-${match.index}`}
        type="button"
        onClick={() => onJump(photoNumber)}
        className="font-semibold text-emerald-700 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-900"
      >
        {match[0]}
      </button>,
    );
    lastIndex = PHOTO_REFERENCE_PATTERN.lastIndex;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return <>{nodes}</>;
}

export function ExamWorkspace({ exam, backHref, baremHref, learningContext, exerciseItems }: ExamWorkspaceProps) {
  const [comparing, setComparing] = useState(false);
  const navigation = useExerciseNavigation(exerciseItems, baremHref ?? `/exam/${exam.id}/barem`);
  const { isConfigured, isLoading: isAiAccessLoading, isLocked: isAiLocked, userId } =
    useAiFeatureAccess();
  const { canUseAiGrading, rubricMismatch, canCompare } = capabilitiesForExam(exam);
  const hasCorrector = isConfigured && canUseAiGrading;
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [openedRun, setOpenedRun] = useState<number | null>(null);
  const showCorrector = hasCorrector && aiPanelOpen;
  const showSidePanel = showCorrector && !isAiLocked;
  const timerStorageKey = `exam-timer:${exam.id}`;

  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedBeforePause, setElapsedBeforePause] = useState(0);
  const examDurationSeconds = (exam.durationMinutes ?? 180) * 60;
  const [remaining, setRemaining] = useState(examDurationSeconds);
  const [timerHydrated, setTimerHydrated] = useState(false);
  const [savedGrade, setSavedGrade] = useState<WorkspaceGrade | null>(
    () => readWorkspace(exam.id, userId).grade ?? null,
  );
  const [submission, setSubmission] = useState<{ userId: string | null; examId: string; files: File[] }>();
  const gradedFiles = submission?.examId === exam.id && submission.userId === userId ? submission.files : [];
  const latestGrade = useRef<WorkspaceGrade | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remainingCorrections, setRemainingCorrections] = useState<string | null>(null);
  const capture = usePaperCapture({
    maxFiles,
    draftKey: hasCorrector && !isAiAccessLoading && !isAiLocked
      ? `${userId ?? "anonymous"}:${exam.id}` : undefined,
    onEdit: () => { setError(null); setMessage(null); },
  });
  const [appliedOverrides, setAppliedOverrides] = useState<
    Record<number, number>
  >({});
  const [previousBreakdown, setPreviousBreakdown] = useState<
    GradeResult["breakdown"] | null
  >(null);
  const isTimerRunningRef = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const elapsedBeforePauseRef = useRef(0);
  const isPlatformExam = exam.platform != null;
  const isOlympiad = isOlympiadExam(exam);
  const session = useSyncExternalStore(
    (callback) => subscribeGradingSession(exam.id, callback),
    () => getGradingSession(exam.id),
    () => undefined,
  );
  const gradingSession = hasCorrector && session?.userId === userId ? session : undefined;
  const isGrading = gradingSession?.status === "running" && !gradingSession.controller?.signal.aborted;
  // Reveal a running session once, including when returning from the barem.
  // Subsequent stage changes respect a student who closed the panel to read.
  if (isGrading && openedRun !== gradingSession.startedAt) {
    setOpenedRun(gradingSession.startedAt);
    setAiPanelOpen(true);
  }
  const grade = savedGrade?.result;
  const displayedGrade = useMemo<GradeResult | null>(
    () =>
      grade
        ? recomputeGradeWithOverrides(grade, appliedOverrides, isOlympiad)
        : null,
    [grade, appliedOverrides, isOlympiad],
  );
  const hasUserEdits = Object.keys(appliedOverrides).length > 0;
  const displayedError =
    error ??
    (gradingSession?.status === "error"
      ? gradingSession.error ?? "Corectarea a eșuat."
      : null);
  const displayedRemainingCorrections =
    gradingSession?.remaining ?? remainingCorrections;

  // Change the baseline and discard overrides together, only for a newer
  // completed run. Draft changes, failed runs and cancellations keep both.
  if (gradingSession?.status === "done" && gradingSession.result && gradingSession.updatedAt &&
      (!savedGrade || gradingSession.updatedAt > savedGrade.updatedAt)) {
    setPreviousBreakdown(displayedGrade?.breakdown ?? null);
    setSavedGrade({
      result: gradingSession.result,
      updatedAt: gradingSession.updatedAt,
      imageCount: gradingSession.imageCount,
    });
    setSubmission({ userId, examId: exam.id, files: gradingSession.files ?? [] });
    setAppliedOverrides({});
    setRemainingCorrections(gradingSession.remaining ?? null);
  }

  useEffect(() => {
    if (gradingSession?.status !== "done") return;
    if (savedGrade?.updatedAt === gradingSession.updatedAt) latestGrade.current = savedGrade;
    dismissGradingSession(exam.id);
  }, [exam.id, gradingSession, savedGrade]);

  // One-time mount hydration from localStorage. This is the legitimate React
  // exception to "setState in effect" (reading an external browser store once
  // on mount to restore persisted UI state); the rule is disabled for this
  // block intentionally. See https://react.dev/learn/you-might-not-need-an-effect
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const { elapsed, wasRunning, leftAt } = readSavedTimer(timerStorageKey);
    let totalElapsed = Math.min(examDurationSeconds, elapsed);
    if (wasRunning && leftAt != null) {
      const awaySeconds = Math.floor((Date.now() - leftAt) / 1000);
      totalElapsed = Math.min(examDurationSeconds, elapsed + awaySeconds);
    }
    setElapsedBeforePause(totalElapsed);
    const nextRemaining = Math.max(0, examDurationSeconds - totalElapsed);
    setRemaining(nextRemaining);
    if (wasRunning && nextRemaining > 0) {
      const now = Date.now();
      setIsTimerRunning(true);
      setStartedAt(now);
      isTimerRunningRef.current = true;
      startedAtRef.current = now;
      elapsedBeforePauseRef.current = totalElapsed;
    }
    setTimerHydrated(true);
  }, [examDurationSeconds, timerStorageKey]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    isTimerRunningRef.current = isTimerRunning;
  }, [isTimerRunning]);

  useEffect(() => {
    startedAtRef.current = startedAt;
  }, [startedAt]);

  useEffect(() => {
    elapsedBeforePauseRef.current = elapsedBeforePause;
  }, [elapsedBeforePause]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void reconcileWorkspace(exam.id, userId).then((workspace) => {
      if (cancelled) return;
      // Reconciliation reads local storage before awaiting the server. Keep
      // any edit or completed run that happened while that request was open.
      const recent = latestGrade.current;
      if (recent && recent.updatedAt >= (workspace.grade?.updatedAt ?? "")) {
        writeWorkspace(exam.id, userId, { grade: recent });
      } else if (workspace.grade) {
        setSavedGrade(workspace.grade);
        setAppliedOverrides({});
        setSubmission(undefined);
      }
    });
    return () => {
      cancelled = true;
      latestGrade.current = null;
    };
  }, [exam.id, userId]);

  useEffect(() => {
    function computeElapsed() {
      if (isTimerRunning && startedAt != null) {
        return elapsedBeforePause + Math.floor((Date.now() - startedAt) / 1000);
      }
      return elapsedBeforePause;
    }
    try {
      window.localStorage.setItem(
        timerStorageKey,
        JSON.stringify({
          elapsed: computeElapsed(),
          wasRunning: isTimerRunning,
          leftAt: Date.now(),
        }),
      );
    } catch {
      // ignore
    }
  }, [timerStorageKey, elapsedBeforePause, isTimerRunning, startedAt]);

  useEffect(() => {
    return () => {
      if (isTimerRunningRef.current && startedAtRef.current != null) {
        const finalElapsed =
          elapsedBeforePauseRef.current +
          Math.floor((Date.now() - startedAtRef.current) / 1000);
        const clamped = Math.min(examDurationSeconds, finalElapsed);
        try {
          window.localStorage.setItem(
            timerStorageKey,
            JSON.stringify({
              elapsed: clamped,
              wasRunning: true,
              leftAt: Date.now(),
            }),
          );
        } catch {
          // ignore
        }
      }
    };
  }, [examDurationSeconds, timerStorageKey]);

  useEffect(() => {
    if (!isTimerRunning || startedAt == null) return;
    const interval = window.setInterval(() => {
      const elapsed =
        elapsedBeforePause + Math.floor((Date.now() - startedAt) / 1000);
      const nextRemaining = Math.max(0, examDurationSeconds - elapsed);
      setRemaining(nextRemaining);
      try {
        window.localStorage.setItem(
          timerStorageKey,
          JSON.stringify({
            elapsed: Math.min(examDurationSeconds, elapsed),
            wasRunning: true,
            leftAt: Date.now(),
          }),
        );
      } catch {
        // ignore
      }
      if (nextRemaining === 0) {
        setIsTimerRunning(false);
        setStartedAt(null);
        setElapsedBeforePause(examDurationSeconds);
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [elapsedBeforePause, examDurationSeconds, isTimerRunning, startedAt, timerStorageKey]);

  const { files, inspecting: isInspectingImages, hasErrors: hasBlockingImageIssues } = capture;
  const hasOriginalPhotos = files.length > 0 && files.length === gradedFiles.length &&
    files.every((file, index) => file === gradedFiles[index]);
  const hasDraft = files.length > 0 && !hasOriginalPhotos;
  const showUpload = !grade || hasDraft;
  const gradingStage = isGrading
    ? gradingSession.stage ?? "grading"
    : grade && !hasDraft && !displayedError ? "done" : undefined;
  const imageCount = savedGrade?.imageCount;
  const analyzedLabel = !imageCount ? "Rezultat salvat" : imageCount === 1
    ? isPlatformExam ? "1 captură analizată" : "1 pagină analizată"
    : `${imageCount} ${isPlatformExam ? "capturi analizate" : "pagini analizate"}`;
  const reviewMessages = displayedGrade
    ? [
        ...(displayedGrade.reviewReasons ?? []),
        ...displayedGrade.unclearWorkWarnings,
        ...displayedGrade.manualReviewNotes,
      ].filter((item, index, items) => items.indexOf(item) === index)
    : [];
  const confidenceLabel = displayedGrade
    ? displayedGrade.confidence >= 0.85
      ? "Încredere ridicată"
      : displayedGrade.confidence >= 0.65
        ? "Încredere medie"
        : "Încredere scăzută"
    : "";

  function startTimer() {
    if (isTimerRunning || remaining === 0) return;
    setStartedAt(Date.now());
    setIsTimerRunning(true);
  }

  function pauseTimer() {
    if (!isTimerRunning || startedAt == null) return;
    const elapsed =
      elapsedBeforePause + Math.floor((Date.now() - startedAt) / 1000);
    const nextElapsed = Math.min(examDurationSeconds, elapsed);
    setElapsedBeforePause(nextElapsed);
    setRemaining(Math.max(0, examDurationSeconds - nextElapsed));
    setStartedAt(null);
    setIsTimerRunning(false);
  }

  function resetTimer() {
    setStartedAt(null);
    setElapsedBeforePause(0);
    setRemaining(examDurationSeconds);
    setIsTimerRunning(false);
  }

  function requestGrade() {
    if (!hasCorrector || isAiLocked) return;
    setError(null);
    setMessage(null);
    if (files.length === 0) {
      setError(
        isPlatformExam
          ? "Încarcă cel puțin o captură cu rezultatul."
          : "Încarcă cel puțin o poză cu lucrarea.",
      );
      return;
    }
    if (isInspectingImages) {
      setError("Așteaptă verificarea locală a pozelor înainte de corectare.");
      return;
    }
    if (hasBlockingImageIssues) {
      setError("Înlocuiește pozele marcate cu eroare înainte de corectare.");
      return;
    }

    startGradingSession({ examId: exam.id, files, userId, learningContext });
  }

  function stopGrading() {
    stopGradingSession(exam.id);
    setMessage("Corectarea a fost oprită. Rezultatul anterior, dacă există, a rămas neschimbat.");
  }

  function openEvidencePhoto(photoNumber: number) {
    capture.openPhoto(photoNumber, gradedFiles);
  }

  function applyOverrides(overrides: Record<number, number>) {
    if (!savedGrade) return;
    const result = recomputeGradeWithOverrides(savedGrade.result, overrides, isOlympiad);
    const adjusted = {
      result,
      imageCount: savedGrade.imageCount,
      updatedAt: new Date().toISOString(),
    };
    setAppliedOverrides(overrides);
    latestGrade.current = adjusted;
    writeWorkspace(exam.id, userId, { grade: adjusted });
    if (userId) void saveWorkspace(exam.id, { grade: adjusted });
    if (!result.reviewRequired) saveGradingAttempt(exam.id, result, savedGrade.updatedAt);
  }

  function setAwardedOverride(index: number, raw: string) {
    const item = grade?.breakdown[index];
    if (!item) return;
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    const next = { ...appliedOverrides };
    if (raw.trim() === "" || value === item.awardedPoints) delete next[index];
    else next[index] = Math.max(0, Math.min(item.maxPoints, value));
    applyOverrides(next);
  }

  return (
    <section aria-labelledby="exam-workspace-title" className="bg-background text-zinc-950">
      <div className={`mx-auto flex w-full min-w-0 flex-col gap-3 p-3 lg:p-4 ${exam.platform
        ? "max-w-3xl py-7 sm:py-10"
        : "max-w-[1800px] lg:grid lg:h-[calc(100dvh-3.5rem)] lg:min-h-[540px] lg:grid-rows-[auto_minmax(0,1fr)]"}`}>
        <WorkspaceHeader
          exam={exam}
          kind="subject"
          backHref={backHref}
          pairedHref={navigation.href}
          tools={navigation.tools}
          rubricMismatch={rubricMismatch}
          comparison={canCompare && !exam.platform ? {
            active: comparing && !showSidePanel,
            toggle: () => {
              setComparing(showSidePanel || !comparing);
              setAiPanelOpen(false);
            },
          } : undefined}
          ai={hasCorrector ? {
            open: showCorrector,
            locked: isAiLocked,
            toggle: () => setAiPanelOpen((open) => !open),
          } : undefined}
          runningTime={timerHydrated && isTimerRunning ? formatDuration(remaining) : undefined}
          timer={!exam.platform && (
            <div className="flex items-center rounded-xl border border-zinc-200 bg-zinc-50">
              <button
                type="button"
                onClick={isTimerRunning ? pauseTimer : startTimer}
                disabled={!timerHydrated || remaining === 0}
                className="inline-flex min-h-10 items-center gap-2 px-2.5 font-mono text-sm font-semibold tabular-nums text-zinc-800 hover:bg-zinc-100 disabled:cursor-not-allowed sm:text-base"
                aria-describedby="exam-time-left"
                aria-label={isTimerRunning ? "Pauzează cronometrul" : "Pornește cronometrul"}
                title={isTimerRunning ? "Pauzează" : "Pornește"}
              >
                {isTimerRunning ? <Pause className="size-4 text-emerald-800" /> : <Play className="size-4" />}
                <span id="exam-time-left">{formatDuration(timerHydrated ? remaining : examDurationSeconds)}</span>
              </button>
              {timerHydrated && !isTimerRunning && remaining < examDurationSeconds && (
                <button
                  type="button"
                  onClick={resetTimer}
                  className="inline-flex size-10 items-center justify-center text-zinc-700 hover:bg-zinc-100"
                  aria-label="Resetează cronometrul"
                  title="Resetează"
                >
                  <RotateCcw className="size-4" />
                </button>
              )}
            </div>
          )}
          durationSec={timerHydrated && remaining < examDurationSeconds ? examDurationSeconds - remaining : undefined}
        />

        <div className="relative grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-3 lg:flex lg:flex-row">
          {!exam.platform && (
            <section
              className={`min-w-0 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-sm lg:block lg:min-h-0 lg:flex-1 ${
                showSidePanel ? "hidden" : "block"
              }`}
            >
              <PairedExamDesk
                key={exam.id}
                exam={exam}
                primary="subject"
                comparing={comparing}
                showMobileExercises={navigation.tools.open}
                aiOpen={showSidePanel}
                exerciseItems={exerciseItems}
                onSelect={navigation.select}
                activeItem={navigation.item?.itemKey}
                subjectPage={navigation.subjectPage}
                baremFocus={navigation.baremFocus}
              />
            </section>
          )}

          {showSidePanel && <aside
            id="workspace-ai-panel"
            aria-label="Corector AI"
            className={`order-first min-w-0 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-sm lg:order-last lg:h-full lg:min-h-0 lg:shrink-0 ${grade ? "lg:w-[560px]" : "lg:w-[410px]"}`}
          >
            <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)]">
              <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3.5">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-semibold leading-6">
                    Corector AI
                  </h2>
                  {hasDraft ? (
                    <p className="text-sm text-zinc-500">
                      {files.length}/{maxFiles} {isPlatformExam ? "capturi" : "pagini"}
                    </p>
                  ) : null}
                </div>
                {!isAiAccessLoading && gradingStage ? (
                  <span role="status" className="text-right text-sm text-emerald-800">
                    {gradingStageMessage(gradingStage)}
                  </span>
                ) : null}
              </div>

              <div className="min-h-0 overflow-auto">
                {isAiAccessLoading ? (
                  <AiFeatureAccessSkeleton />
                ) : (
                  <div className="p-4">
                    <PaperCapture
                      capture={capture}
                      platform={isPlatformExam}
                      analyzedLabel={showUpload ? undefined : analyzedLabel}
                    />

                {isGrading ? (
                  <button
                    type="button"
                    onClick={stopGrading}
                    className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-100"
                  >
                    <Square className="h-4 w-4 fill-current" />
                    Oprește corectarea
                  </button>
                ) : showUpload ? (
                  <button
                    type="button"
                    onClick={requestGrade}
                    disabled={
                      files.length === 0 ||
                      isInspectingImages ||
                      hasBlockingImageIssues
                    }
                    className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-400 disabled:shadow-none"
                  >
                    <Sparkles className="h-4 w-4" />
                    {isInspectingImages ? "Verificăm pozele..." : "Corectează"}
                  </button>
                ) : null}
                {showUpload ? (
                <p className="mt-2 text-xs leading-5 text-zinc-500">
                  {isPlatformExam
                    ? "Capturile sunt trimise furnizorului AI pentru citirea punctajului. Verifică rezultatul cu cel afișat pe platformă."
                    : "Pozele sunt trimise furnizorului AI pentru corectare. Rezultatul este orientativ și trebuie verificat cu baremul oficial."}
                  {displayedRemainingCorrections
                    ? displayedRemainingCorrections === "unlimited"
                      ? " Ai acces nelimitat."
                      : ` Mai ai ${displayedRemainingCorrections} unități disponibile.`
                    : ""}
                </p>
                ) : null}

                {message ? (
                  <p className="mt-3 border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
                    {message}
                  </p>
                ) : null}
                {displayedError ? (
                  <p className="mt-3 border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-950">
                    {displayedError}
                  </p>
                ) : null}

                {displayedGrade ? (
                  <section className="mt-3">
                    <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-800">
                            {hasDraft ? `Rezultat anterior · ${analyzedLabel}` : hasUserEdits ? "Rezultat ajustat" : "Rezultat orientativ"}
                          </p>
                          <p className="mt-2 text-sm text-zinc-600">
                            {displayedGrade.rawPoints} puncte · {confidenceLabel}
                          </p>
                        </div>
                        <strong
                          className={`min-w-16 rounded-xl px-3 py-2 text-center text-xl ${scoreBand(displayedGrade.totalScore).tileClass}`}
                        >
                          {formatScore(displayedGrade.totalScore)}
                        </strong>
                      </div>
                      <p className="mt-3 text-xs leading-5 text-zinc-500">
                        {isPlatformExam
                          ? "Compară punctajul citit cu rezultatul de pe platformă înainte de a-l ajusta. Modificările se salvează automat."
                          : "Compară explicațiile de mai jos cu lucrarea și baremul înainte de a ajusta punctajul. Modificările se salvează automat."}
                      </p>
                    </div>

                    {reviewMessages.length > 0 ? (
                      <div className="mt-3 rounded-xl border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-950">
                        <p className="font-semibold">Ce trebuie verificat</p>
                        <ul className="mt-2 list-disc space-y-1 pl-5">
                          {reviewMessages.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                        {grade?.reviewRequired && hasOriginalPhotos ? (
                          <button
                            type="button"
                            onClick={requestGrade}
                            disabled={isGrading || files.length === 0}
                            className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 border border-yellow-700 bg-white px-3 font-semibold text-yellow-950 transition hover:bg-yellow-950 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Sparkles className="h-4 w-4" />
                            {isGrading ? "Se reface..." : "Refă după verificarea pozelor"}
                          </button>
                        ) : null}
                      </div>
                    ) : null}

                    {previousBreakdown ? (
                      <p className="mt-3 text-xs text-zinc-500">
                        Comparat cu rezultatul anterior (tăiat).
                      </p>
                    ) : null}

                    <div className="mt-4 flex items-center justify-between gap-3">
                      <h3 className="font-semibold">
                        {isPlatformExam ? "Punctaj citit" : "Punctaj pe itemi"}
                      </h3>
                      <div className="flex items-center gap-3">
                        {hasUserEdits ? (
                          <button
                            type="button"
                            onClick={() => applyOverrides({})}
                            className="text-xs font-semibold text-zinc-600 underline decoration-zinc-300 hover:text-zinc-950"
                          >
                            Resetează ajustările
                          </button>
                        ) : null}
                        <span className="text-xs text-zinc-500">
                          {displayedGrade.breakdown.length} poziții
                        </span>
                      </div>
                    </div>
                    <ul className="mt-2 space-y-2">
                      {displayedGrade.breakdown.map((item, index) => {
                        const originalItem = grade?.breakdown[index];
                        const aiAwarded =
                          originalItem?.awardedPoints ?? item.awardedPoints;
                        const isEdited =
                          Math.abs(aiAwarded - item.awardedPoints) > 0.005;
                        const oficiu = isOficiuItem(item);
                        const previousMatch = previousBreakdown?.find(
                          (prev) =>
                            `${prev.section.trim()}|${prev.item.trim()}` ===
                            `${item.section.trim()}|${item.item.trim()}`,
                        );
                        const previousAwarded = previousMatch?.awardedPoints;
                        const showRegradeDelta =
                          previousBreakdown != null &&
                          previousAwarded != null &&
                          Math.abs(previousAwarded - aiAwarded) > 0.005;
                        return (
                          <li
                            key={`${item.section}-${item.item}-${index}`}
                            className="rounded-xl border border-zinc-200 bg-white p-3 text-sm shadow-sm"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="font-semibold text-zinc-950">
                                  {item.section}
                                </p>
                                <p className="text-xs text-zinc-500">{item.item}</p>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                {showRegradeDelta ? (
                                  <span className="font-mono text-xs text-zinc-400 line-through">
                                    {previousAwarded}
                                  </span>
                                ) : null}
                                {isEdited ? (
                                  <span className="font-mono text-xs text-zinc-400 line-through">
                                    {aiAwarded}
                                  </span>
                                ) : null}
                                {oficiu ? (
                                  <strong className="border border-zinc-200 bg-zinc-50 px-2 py-1 font-mono text-xs">
                                    {item.awardedPoints}/{item.maxPoints} p
                                  </strong>
                                ) : (
                                  <label className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-1.5 py-1 font-mono text-xs">
                                    <input
                                      type="number"
                                      inputMode="decimal"
                                      step="0.25"
                                      min={0}
                                      max={item.maxPoints}
                                      value={item.awardedPoints}
                                      aria-label={`Punctaj acordat pentru ${item.section} ${item.item}`}
                                      onChange={(event) =>
                                        setAwardedOverride(index, event.target.value)
                                      }
                                      onWheel={(event) =>
                                        event.currentTarget.blur()
                                      }
                                      className="w-12 bg-transparent text-right tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                    />
                                    <span className="text-zinc-500">
                                      / {item.maxPoints} p
                                    </span>
                                  </label>
                                )}
                              </div>
                            </div>
                            <div className="mt-2 text-sm text-zinc-700">
                              <AiMessage content={item.feedback} />
                            </div>
                            {item.studentEvidence || item.rubricEvidence ? (
                              <details className="mt-2 border-t border-zinc-100 pt-2 text-xs text-zinc-600">
                                <summary className="cursor-pointer font-semibold text-zinc-700">
                                  Vezi dovezile evaluării
                                </summary>
                                {item.studentEvidence ? (
                                  <p className="mt-2 leading-5">
                                    <span className="font-semibold">
                                      {isPlatformExam ? "În captură:" : "În lucrare:"}
                                    </span>{" "}
                                    {renderPhotoLinkedEvidence(
                                      item.studentEvidence,
                                      gradedFiles.length,
                                      openEvidencePhoto,
                                    )}
                                  </p>
                                ) : null}
                                {item.rubricEvidence ? (
                                  <p className="mt-1 leading-5">
                                    <span className="font-semibold">
                                      {isPlatformExam ? "Calcul:" : "În barem:"}
                                    </span>{" "}
                                    {renderPhotoLinkedEvidence(
                                      item.rubricEvidence,
                                      gradedFiles.length,
                                      openEvidencePhoto,
                                    )}
                                  </p>
                                ) : null}
                              </details>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>

                  </section>
                ) : null}
                  </div>
                )}
              </div>
            </div>
          </aside>}
        </div>
      </div>
    </section>
  );
}
