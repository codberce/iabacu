"use client";

import { FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import dynamic from "next/dynamic";
import { capabilitiesForExam } from "@/lib/document-integrity";
import { PairedExamDesk, useExerciseNavigation, type ExerciseItem } from "@/components/paired-exam-desk";
import { WorkspaceHeader } from "@/components/workspace-controls";
import {
  BookOpenCheck,
  Check,
  ChevronRight,
  Clock,
  Copy,
  RotateCcw,
  Send,
  Square,
} from "lucide-react";
import {
  AiFeatureAccessSkeleton,
  useAiFeatureAccess,
} from "@/components/ai-feature-access";
import type { BaremChatMessage, BaremCitation } from "@/lib/barem-chat";
import type { Exam } from "@/lib/schemas";
import { examDurationSeconds } from "@/lib/exam-rules";
import { readBrowserStorage } from "@/lib/safe-browser-storage";
import { withReturnPath } from "@/lib/return-path";
import { formatDuration, remainingSeconds } from "@/lib/timer";
import {
  dismissBaremChatSession,
  getBaremChatSession,
  startBaremChatSession,
  stopBaremChatSession,
  subscribeBaremChatSession,
} from "@/lib/barem-chat-session";
import {
  readWorkspace,
  reconcileWorkspace,
  saveWorkspace,
  type WorkspaceMessage,
  writeWorkspace,
} from "@/lib/workspace-store";

const AiMessage = dynamic(
  () => import("@/components/ai-message").then((mod) => mod.AiMessage),
  { ssr: false },
);

type BaremWorkspaceProps = {
  exam: Exam;
  exerciseItems?: readonly ExerciseItem[];
  backHref?: string;
  subjectHref?: string;
};

type ChatGrounding = {
  target?: string;
  subjectPages: number[];
  baremPages: number[];
  citations?: BaremCitation[];
};

type UiChatMessage = BaremChatMessage & {
  grounding?: ChatGrounding;
  requestId?: string;
  isComplete?: boolean;
};

function starterPrompts(exam: Exam) {
  if (exam.id.startsWith("olimpiada-") || exam.id.startsWith("olympiad:")) {
    return [
      "Explică problema 1 pas cu pas",
      "Ce idee-cheie se folosește la problema 2?",
      "Cum se acordă punctajul la problema 3?",
    ];
  }
  return [
    "Explică Subiectul I, exercițiul 1",
    "Dă-mi un indiciu pentru Subiectul II, exercițiul 1.a",
    "Cum se acordă punctajul la Subiectul III, exercițiul 2?",
  ];
}

function subjectPageHref(subjectHref: string, page: number) {
  const [path, fragment] = subjectHref.split("#");
  const params = new URLSearchParams(fragment);
  params.set("page", String(page));
  return `${path}#${params}`;
}

function readRunningTimer(exam: Exam) {
  const value = readBrowserStorage(`exam-timer:${exam.id}`);
  if (!value) return null;
  try {
    const { wasRunning, elapsed, leftAt } = JSON.parse(value);
    if (wasRunning !== true || !Number.isFinite(leftAt) || leftAt > Date.now() ||
        !Number.isFinite(elapsed) || elapsed < 0) return null;
    const remaining = remainingSeconds(leftAt, Date.now(), examDurationSeconds(exam) - elapsed);
    return remaining > 0 ? remaining : null;
  } catch {
    return null;
  }
}

function BaremTimer({ exam }: { exam: Exam }) {
  const [remaining, setRemaining] = useState(() => readRunningTimer(exam));
  const active = remaining !== null;
  useEffect(() => {
    const update = () => setRemaining(readRunningTimer(exam));
    const interval = active ? window.setInterval(update, 1000) : undefined;
    window.addEventListener("storage", update);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("storage", update);
    };
  }, [active, exam]);

  if (remaining === null) return null;
  return (
    <span role="timer" aria-label="Timp rămas" className="inline-flex items-center gap-1.5 px-2 text-sm tabular-nums text-zinc-700">
      <Clock className="h-4 w-4" aria-hidden="true" />
      {formatDuration(remaining)}
    </span>
  );
}

export function BaremWorkspace({
  exam,
  backHref,
  subjectHref,
  exerciseItems,
}: BaremWorkspaceProps) {
  const [comparing, setComparing] = useState(false);
  const subjectPath = `/exam/${exam.id}`;
  const subjectLink = subjectHref ?? (backHref ? withReturnPath(subjectPath, backHref) : subjectPath);
  const navigation = useExerciseNavigation(exerciseItems, subjectLink);
  const { isConfigured, isLoading: isAiAccessLoading, isLocked: isAiLocked, userId } =
    useAiFeatureAccess();
  const { canUseRubricAssistant, rubricMismatch, canCompare } = capabilitiesForExam(exam);
  const hasAssistant = isConfigured && !exam.platform && canUseRubricAssistant;
  const [assistantOpen, setAssistantOpen] = useState(false);
  const showAssistant = hasAssistant && assistantOpen;
  const showSidePanel = showAssistant && !isAiLocked;
  const [messages, setMessages] = useState<UiChatMessage[]>(
    () => readWorkspace(exam.id, null).chat?.messages ?? [],
  );
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [remainingQuestions, setRemainingQuestions] = useState<string | null>(
    null,
  );
  const [baremFocus, setBaremFocus] = useState<{
    page: number;
    requestId: number;
    citations?: BaremCitation[];
  } | undefined>();
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesFingerprintRef = useRef<string | null>(null);
  const chatSession = useSyncExternalStore(
    (callback) => subscribeBaremChatSession(exam.id, callback),
    () => getBaremChatSession(exam.id),
    () => undefined,
  );
  const isSending = chatSession?.status === "streaming";
  const displayedMessages = useMemo<UiChatMessage[]>(
    () => chatSession?.content
      ? [...messages, {
          role: "assistant",
          content: chatSession.content,
          isComplete: chatSession.status === "done",
          grounding: chatSession.grounding,
          requestId: chatSession.requestId,
        }]
      : messages,
    [chatSession, messages],
  );

  useEffect(() => {
    const fingerprint = JSON.stringify(messages);
    if (messagesFingerprintRef.current === null) {
      messagesFingerprintRef.current = fingerprint;
      return;
    }
    if (messagesFingerprintRef.current === fingerprint) return;
    messagesFingerprintRef.current = fingerprint;
    const chat = { messages: messages as WorkspaceMessage[], updatedAt: new Date().toISOString() };
    writeWorkspace(exam.id, userId, { chat });
    if (userId) void saveWorkspace(exam.id, { chat });
  }, [exam.id, messages, userId]);

  useEffect(() => {
    if (!chatSession || chatSession.status === "streaming") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (chatSession.content) {
        setMessages([
          ...(chatSession.baseMessages as UiChatMessage[]),
          {
            role: "assistant",
            content: chatSession.content,
            isComplete: chatSession.status === "done",
            grounding: chatSession.grounding,
            requestId: chatSession.requestId,
          },
        ]);
      } else {
        setMessages(chatSession.baseMessages as UiChatMessage[]);
      }
      if (chatSession.status === "error") setError(chatSession.error ?? "Explicația nu a putut fi generată.");
      if (chatSession.remaining) setRemainingQuestions(chatSession.remaining);
      dismissBaremChatSession(exam.id);
    });
    return () => { cancelled = true; };
  }, [chatSession, exam.id]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void reconcileWorkspace(exam.id, userId).then((workspace) => {
      if (!cancelled && !getBaremChatSession(exam.id) && workspace.chat) {
        setMessages(workspace.chat.messages as UiChatMessage[]);
      }
    });
    return () => { cancelled = true; };
  }, [exam.id, userId]);

  useEffect(() => {
    if (!hasAssistant || isAiLocked || isAiAccessLoading) return;

    function handleSlash(event: KeyboardEvent) {
      if (event.key !== "/" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [contenteditable], [role="textbox"], dialog, [role="dialog"]'))) return;
      event.preventDefault();
      // Mount the composer before focusing it, within the same keyboard gesture.
      flushSync(() => setAssistantOpen(true));
      textareaRef.current?.focus();
    }
    window.addEventListener("keydown", handleSlash);
    return () => window.removeEventListener("keydown", handleSlash);
  }, [hasAssistant, isAiAccessLoading, isAiLocked]);

  function focusBarem(page: number, citations?: BaremCitation[]) {
    if (!window.matchMedia?.("(min-width: 64rem)").matches) setAssistantOpen(false);
    setBaremFocus((current) => ({ page, citations, requestId: (current?.requestId ?? 0) + 1 }));
  }

  function stopMessage() {
    stopBaremChatSession(exam.id);
  }

  function startNewConversation() {
    setMessages([]);
    setDraft("");
    setError(null);
    const chat = { messages: [], updatedAt: new Date().toISOString() };
    writeWorkspace(exam.id, userId, { chat });
    if (userId) void saveWorkspace(exam.id, { chat });
  }

  function sendStarterPrompt(prompt: string) {
    setDraft(prompt);
    requestAnimationFrame(() => {
      textareaRef.current?.form?.requestSubmit();
    });
  }

  async function copyToClipboard(index: number, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIndex(index);
      window.setTimeout(() => {
        setCopiedIndex((current) => (current === index ? null : current));
      }, 2000);
    } catch {
      // clipboard not available
    }
  }

  function retryIncompleteMessage(index: number) {
    if (!hasAssistant || isAiLocked || isSending) return;
    const partial = messages[index];
    const question = messages[index - 1];
    if (
      partial?.role !== "assistant" ||
      partial.isComplete ||
      question?.role !== "user"
    ) return;

    setError(null);
    const nextMessages = messages.slice(0, index) as UiChatMessage[];
    setMessages(nextMessages);
    startBaremChatSession({
      examId: exam.id,
      messages: nextMessages as WorkspaceMessage[],
      userId,
    });
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasAssistant || isAiLocked) return;
    const content = draft.trim();
    if (!content || isSending) return;

    setError(null);
    setDraft("");
    const nextMessages: UiChatMessage[] = [
      ...messages,
      { role: "user", content },
    ];
    setMessages(nextMessages);
    startBaremChatSession({
      examId: exam.id,
      messages: nextMessages as WorkspaceMessage[],
      userId,
    });
  }

  return (
    <section aria-labelledby="barem-workspace-title" className="bg-background text-zinc-950">
      <div className={`mx-auto flex w-full min-w-0 flex-col gap-3 p-3 lg:p-4 ${exam.platform
        ? "max-w-3xl py-7 sm:py-10"
        : "max-w-[1800px] lg:grid lg:h-[calc(100dvh-3.5rem)] lg:min-h-[540px] lg:grid-rows-[auto_minmax(0,1fr)]"}`}>
        <WorkspaceHeader
          exam={exam}
          kind="barem"
          backHref={backHref}
          pairedHref={navigation.href}
          tools={navigation.tools}
          rubricMismatch={rubricMismatch}
          comparison={canCompare && !exam.platform ? {
            active: comparing && !showSidePanel,
            toggle: () => {
              setComparing(showSidePanel || !comparing);
              setAssistantOpen(false);
            },
          } : undefined}
          ai={hasAssistant ? {
            open: showAssistant,
            locked: isAiLocked,
            toggle: () => setAssistantOpen((open) => !open),
          } : undefined}
          timer={!exam.platform && <BaremTimer exam={exam} />}
        />

        <div className={`grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-3 lg:grid-rows-1 ${showSidePanel ? "lg:grid-cols-[minmax(0,1fr)_410px]" : ""}`}>
          {!exam.platform && (
            <section
              className={`min-w-0 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-sm lg:block lg:min-h-0 ${
                showSidePanel ? "hidden" : "block"
              }`}
            >
              <PairedExamDesk
                key={exam.id}
                exam={exam}
                primary="barem"
                comparing={comparing}
                showMobileExercises={navigation.tools.open}
                aiOpen={showSidePanel}
                exerciseItems={exerciseItems}
                onSelect={(item) => { setBaremFocus(undefined); navigation.select(item); }}
                activeItem={navigation.item?.itemKey}
                subjectPage={navigation.subjectPage}
                baremFocus={baremFocus ?? navigation.baremFocus}
              />
            </section>
          )}

          {showSidePanel ? <aside
            id="workspace-ai-panel"
            aria-label="Asistent barem"
            className="order-first min-w-0 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-sm lg:order-last lg:min-h-0"
          >
            <section className="flex h-full min-h-0 flex-col overflow-hidden">
              <div className="shrink-0 border-b border-zinc-100 px-4 py-3.5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-lg font-semibold leading-6">
                    Asistent barem
                  </h2>
                  <div className="flex items-center gap-2">
                    {remainingQuestions ? (
                      <span className="hidden text-xs font-semibold text-zinc-500 sm:inline">
                        {remainingQuestions === "unlimited"
                          ? "Nelimitat"
                          : `${remainingQuestions} unități`}
                      </span>
                    ) : null}
                    {displayedMessages.length > 0 ? (
                      <button
                        type="button"
                        onClick={startNewConversation}
                        disabled={isSending}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600 transition hover:bg-zinc-200 hover:text-zinc-950 disabled:cursor-wait disabled:opacity-50"
                        aria-label="Conversație nouă"
                        title="Conversație nouă"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              {isAiAccessLoading ? (
                <div className="min-h-0 flex-1">
                  <AiFeatureAccessSkeleton />
                </div>
              ) : (
                <>
              <div
                role="log"
                aria-label="Conversație cu asistentul"
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3"
              >
                {displayedMessages.length === 0 ? (
                  <div className="py-1 text-sm text-zinc-700">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-100">
                      <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <p className="mt-2 text-base font-semibold text-zinc-950">
                      Cu ce item vrei să lucrăm?
                    </p>
                    <div className="mt-3 flex flex-col gap-1.5">
                      {starterPrompts(exam).map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => sendStarterPrompt(prompt)}
                          className="group flex min-h-10 items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-white px-3.5 py-2 text-left text-zinc-800 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md"
                        >
                          <span className="font-semibold">
                            {prompt}
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400 transition group-hover:translate-x-0.5 group-hover:text-zinc-950" />
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3" aria-live="polite" aria-busy={isSending ? "true" : "false"}>
                    {displayedMessages.map((message, index) => (
                      <article
                        key={`${message.role}-${index}`}
                        className={
                          message.role === "user"
                            ? "ml-10 rounded-2xl rounded-br-md bg-zinc-950 p-3 text-sm text-white shadow-sm"
                            : "border-b border-zinc-200 pb-4 text-sm text-zinc-900 last:border-b-0"
                        }
                      >
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold uppercase opacity-70">
                            {message.role === "user" ? "Tu" : "IAbacu"}
                          </p>
                          {message.role === "assistant" && message.isComplete && message.content ? (
                            <button
                              type="button"
                              onClick={() => void copyToClipboard(index, message.content)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-950"
                              aria-label="Copiază răspunsul"
                              title="Copiază"
                            >
                              {copiedIndex === index ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          ) : null}
                        </div>
                        {message.role === "assistant" ? (
                          message.content ? (
                            <div>
                              <AiMessage content={message.content} />
                              {message.grounding ? (
                                <div className="mt-3 border-t border-zinc-200 pt-2 text-xs text-zinc-600">
                                  <p className="truncate font-semibold text-zinc-700" title={message.grounding.target}>
                                    Barem oficial
                                    {message.grounding.target
                                      ? ` · ${message.grounding.target}`
                                      : ""}
                                  </p>
                                  <div className="mt-1 flex flex-wrap gap-1.5">
                                    {message.grounding.citations &&
                                    message.grounding.citations.length > 0
                                      ? message.grounding.citations.map(
                                          (citation) => (
                                            <button
                                              key={citation.page}
                                              type="button"
                                              onClick={() => focusBarem(citation.page, message.grounding?.citations)}
                                              className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 font-semibold text-emerald-900 transition hover:border-emerald-700 hover:bg-emerald-100"
                                              title="Arată pasajul citat în barem"
                                            >
                                              Barem p. {citation.page}
                                            </button>
                                          ),
                                        )
                                      : null}
                                    {!message.grounding.citations?.length &&
                                    message.grounding.baremPages.length > 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => focusBarem(message.grounding?.baremPages[0] ?? 1)}
                                        className="border border-zinc-300 bg-white px-2 py-1 font-semibold text-zinc-700 hover:border-zinc-900 hover:text-zinc-950"
                                      >
                                        Barem p. {message.grounding.baremPages.join(", ")}
                                      </button>
                                    ) : null}
                                    {message.grounding.subjectPages.map((page) => (
                                      <Link
                                        key={page}
                                        href={subjectPageHref(subjectLink, page)}
                                        className="border border-zinc-300 bg-white px-2 py-1 font-semibold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-950"
                                        title="Deschide subiectul"
                                      >
                                        Subiect p. {page}
                                      </Link>
                                    ))}
                                  </div>
                                </div>
                              ) : null}
                              {!message.isComplete && !isSending ? (
                                <div className="mt-3 flex items-center justify-between gap-3 border-t border-amber-200 pt-2 text-xs text-amber-900">
                                  <span className="font-semibold">Răspuns incomplet</span>
                                  <button
                                    type="button"
                                    onClick={() => retryIncompleteMessage(index)}
                                    className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 font-semibold transition hover:border-amber-700 hover:bg-amber-100"
                                  >
                                    Încearcă din nou
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          ) : null
                        ) : (
                          <p className="whitespace-pre-wrap leading-6">
                            {message.content}
                          </p>
                        )}
                      </article>
                    ))}
                  </div>
                )}

                {error ? (
                  <p className="mt-3 border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-950">
                    {error}
                  </p>
                ) : null}
              </div>

              <form onSubmit={sendMessage} className="shrink-0 border-t border-zinc-100 bg-white p-3">
                <label htmlFor="barem-question" className="sr-only">
                  Întrebare despre barem
                </label>
                <div className="flex items-end gap-2">
                  <textarea
                    id="barem-question"
                    ref={textareaRef}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        event.currentTarget.form?.requestSubmit();
                      }
                    }}
                    className="h-16 min-w-0 flex-1 resize-none rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-100"
                    placeholder="Cere un indiciu, o explicație sau punctajul..."
                  />
                  {isSending ? (
                    <button
                      type="button"
                      onClick={stopMessage}
                      className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-950 transition hover:bg-zinc-100"
                      aria-label="Oprește răspunsul"
                      title="Oprește"
                    >
                      <Square className="h-4 w-4 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!draft.trim()}
                      className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-400 disabled:shadow-none"
                      aria-label="Trimite"
                      title="Trimite"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </form>
                </>
              )}
            </section>
          </aside> : null}
        </div>
      </div>
    </section>
  );
}
