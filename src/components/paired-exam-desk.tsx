"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type UIEvent } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Columns2 } from "lucide-react";
import type { BaremCitation } from "@/lib/barem-chat";
import { capabilitiesForExam, isPlaceholderSha256, type ExamDocumentKind } from "@/lib/document-integrity";
import { resolveExamCollectionMeta } from "@/lib/exam-collection-meta";
import type { Exam } from "@/lib/schemas";

const PdfViewer = dynamic(
  () => import("@/components/pdf-viewer").then((mod) => mod.PdfViewer),
  { ssr: false },
);

export type ExerciseItem = {
  itemKey: string;
  label: string;
  subjectPage: number;
  baremPage: number;
  rubricExcerpt?: string;
  points?: number;
};

type PageFocus = { page?: number; requestId?: number; citations?: BaremCitation[] };
function subscribeToHash(update: () => void) {
  window.addEventListener("hashchange", update);
  window.addEventListener("popstate", update);
  return () => {
    window.removeEventListener("hashchange", update);
    window.removeEventListener("popstate", update);
  };
}

// A single selection drives both page numbers and the link to the other document.
export function useExerciseNavigation(items: readonly ExerciseItem[] | undefined, target: string) {
  const [toolsOpen, setToolsOpen] = useState<boolean>();
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash, () => "");
  const params = new URLSearchParams(hash.slice(1));
  const key = params.keys().next().value;
  const item = items?.find((candidate) => candidate.itemKey.toLowerCase() === key?.toLowerCase());
  const page = Number(params.get("page"));
  const [path, context] = target.split("#");
  const href = item ? `${path}#${encodeURIComponent(item.itemKey)}${context ? `&${context}` : ""}` : target;
  function select(next: ExerciseItem) {
    if (item && key) params.delete(key);
    params.delete("page");
    const rest = params.toString();
    window.history.replaceState(null, "", `#${encodeURIComponent(next.itemKey)}${rest ? `&${rest}` : ""}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  const baremFocus = useMemo(() => item ? { page: item.baremPage } : undefined, [item]);
  return {
    href, select, item, baremFocus,
    // An exercise link should show the selected jump target immediately.
    tools: { open: toolsOpen ?? Boolean(item), setOpen: setToolsOpen },
    subjectPage: item?.subjectPage ?? (Number.isSafeInteger(page) && page > 0 ? page : undefined),
  };
}

type DeskProps = {
  onSelect?: (item: ExerciseItem) => void;
  activeItem?: string;
  exam: Exam;
  primary: ExamDocumentKind;
  comparing: boolean;
  showMobileExercises?: boolean;
  aiOpen?: boolean;
  subjectPage?: number;
  baremFocus?: PageFocus;
  exerciseItems?: readonly ExerciseItem[];
};

const labels = { subject: "Subiect", barem: "Barem" };
const desktopQuery = "(min-width: 64rem)";

function onBreakpointChange(update: () => void) {
  const media = window.matchMedia?.(desktopQuery);
  media?.addEventListener?.("change", update);
  return () => media?.removeEventListener?.("change", update);
}

function isDesktop() {
  return window.matchMedia?.(desktopQuery).matches ?? true;
}

export function ExamBreadcrumbs({ exam, kind, subjectHref }: { exam: Exam; kind: ExamDocumentKind; subjectHref?: string }) {
  const { breadcrumbs } = useMemo(() => resolveExamCollectionMeta(exam, kind), [exam, kind]);
  return (
    <nav aria-label="Navigare ierarhică" className="min-w-0 shrink-0 lg:shrink">
      <ol className="flex items-center gap-1.5">
        {breadcrumbs.map(({ href, name }, index) => (
          <li key={href} className="hidden min-w-0 items-center gap-1.5 first:shrink-0 last:flex last:shrink-0 lg:flex">
            {index > 0 && <span aria-hidden="true" className="hidden text-zinc-400 lg:inline">/</span>}
            {index === breadcrumbs.length - 1 ? (
              <span aria-current="page" title={name} className="text-zinc-700">
                {kind === "subject" ? (exam.platform ? "Probă" : "Subiect") : name}
              </span>
            ) : (
              <Link
                href={subjectHref && index === breadcrumbs.length - 2 ? subjectHref : href}
                title={name}
                aria-label={kind === "barem" && index === breadcrumbs.length - 2 ? name : undefined}
                className="truncate transition hover:text-emerald-800 hover:underline"
              >
                {kind === "barem" && index === breadcrumbs.length - 2
                  ? (exam.platform ? "Probă" : "Subiect")
                  : name}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function ComparisonToggle({ primary, active, onToggle }: {
  primary: ExamDocumentKind;
  active: boolean;
  onToggle: () => void;
}) {
  useEffect(() => {
    if (primary !== "subject") return;
    function handleKey(event: KeyboardEvent) {
      if (event.key !== "b" || event.altKey || event.ctrlKey || event.metaKey ||
        event.defaultPrevented || event.repeat || event.isComposing || !isDesktop()) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable ||
        target.closest('input, textarea, select, [contenteditable], [role="textbox"], dialog, [role="dialog"]'))) return;
      event.preventDefault();
      onToggle();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [primary, onToggle]);

  const label = primary === "subject" ? "Compară cu baremul" : "Compară cu subiectul";

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      aria-keyshortcuts={primary === "subject" ? "b" : undefined}
      title={primary === "subject" ? `${label} (B)` : label}
      onClick={onToggle}
      className="ml-1 hidden size-10 items-center justify-center rounded-xl text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-950 aria-pressed:bg-emerald-100 aria-pressed:text-emerald-900 lg:inline-flex"
    >
      <Columns2 className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

// PdfViewer sizes each page independently. Keep the point at the top of the
// viewport on the same page, including in documents with mixed page heights.
function useReadingPosition() {
  const anchor = useRef<{ page: HTMLElement; fraction: number; height: number; observer: ResizeObserver } | null>(null);
  useEffect(() => () => anchor.current?.observer.disconnect(), []);

  return function remember(event: UIEvent<HTMLElement>) {
    const viewer = event.target;
    if (!(viewer instanceof HTMLElement) || !viewer.clientHeight) return;
    const previous = anchor.current;
    // A reflow can clamp scrollTop before the resize callback runs.
    if (previous && previous.height !== previous.page.offsetHeight) return;
    const top = viewer.getBoundingClientRect().top;
    const page = Array.from(viewer.querySelectorAll<HTMLElement>("[data-pdf-page]"))
      .find((element) => element.getBoundingClientRect().bottom > top);
    if (!page || !page.offsetHeight) return;
    const fraction = (top - page.getBoundingClientRect().top) / page.offsetHeight;
    if (previous?.page === page) {
      previous.fraction = fraction;
      return;
    }
    previous?.observer.disconnect();
    const observer = new ResizeObserver(() => {
      const current = anchor.current;
      if (current?.page !== page || !page.offsetHeight || current.height === page.offsetHeight) return;
      current.height = page.offsetHeight;
      viewer.scrollTop += page.getBoundingClientRect().top - viewer.getBoundingClientRect().top +
        current.fraction * current.height;
    });
    anchor.current = { page, fraction, height: page.offsetHeight, observer };
    observer.observe(page);
  };
}

function DocumentPane({ exam, kind, visible, split, aiOpen, focus, switchable }: {
  exam: Exam;
  kind: ExamDocumentKind;
  visible: boolean;
  split: boolean;
  aiOpen: boolean;
  focus: PageFocus;
  switchable: boolean;
}) {
  const remember = useReadingPosition();
  // Mount on first use, then keep the viewer and its scroll container alive.
  // Defer jumps for the hidden pane until it has layout again.
  const [shownFocus, setShownFocus] = useState<PageFocus | null>(null);
  if (visible && shownFocus !== focus) setShownFocus(focus);
  if (!shownFocus) return null;
  const subject = kind === "subject";
  const hash = subject ? exam.sha256.exam : exam.sha256.barem;
  return (
    <section
      aria-label={labels[kind]}
      hidden={!visible}
      onScrollCapture={remember}
      className={`relative min-h-0 min-w-0 overflow-hidden lg:flex-1 ${split ? "pt-8" : ""} ${visible ? (aiOpen ? "hidden lg:block" : "block") : "hidden"}`}
    >
      {split && <h2 className="absolute inset-x-0 top-0 h-8 px-3 py-1.5 text-sm font-semibold text-zinc-700">{labels[kind]}</h2>}
      <PdfViewer
        src={subject ? exam.examPdfPath : exam.baremPdfPath}
        title={`${labels[kind]} ${exam.title}`}
        className={`[overflow-anchor:none] ${switchable ? "max-lg:h-[75dvh] max-lg:overflow-auto" : ""}`}
        examId={exam.id}
        documentId={kind}
        documentSha256={isPlaceholderSha256(hash) ? undefined : hash}
        focusPage={shownFocus.page}
        focusRequestId={shownFocus.requestId}
        focusCitations={shownFocus.citations}
      />
    </section>
  );
}

const minSplit = 40;
const maxSplit = 60;
function clamp(value: number) {
  return Math.max(minSplit, Math.min(maxSplit, Math.round(value)));
}

function Splitter({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label="Lățimea subiectului"
      aria-orientation="vertical"
      aria-valuemin={minSplit}
      aria-valuemax={maxSplit}
      aria-valuenow={value}
      aria-valuetext={`${value}%`}
      onKeyDown={(event) => {
        const next = { ArrowLeft: value - 2, ArrowRight: value + 2, Home: minSplit, End: maxSplit };
        if (!Object.hasOwn(next, event.key)) return;
        event.preventDefault();
        onChange(clamp(next[event.key as keyof typeof next]));
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const handle = event.currentTarget;
        if (!handle.hasPointerCapture(event.pointerId)) return;
        const bounds = handle.parentElement!.getBoundingClientRect();
        const width = bounds.width - handle.offsetWidth;
        if (width > 0) onChange(clamp(100 * (event.clientX - bounds.left - handle.offsetWidth / 2) / width));
      }}
      className="group grid cursor-col-resize touch-none select-none place-items-center bg-zinc-100 hover:bg-zinc-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-700"
    >
      <span className="h-12 w-1 rounded-full bg-zinc-400 group-hover:bg-emerald-700" />
    </div>
  );
}

const noFocus = {};

export function PairedExamDesk({
  exam, primary, comparing, activeItem, onSelect, showMobileExercises = true, aiOpen = false, subjectPage, baremFocus = noFocus, exerciseItems,
}: DeskProps) {
  const desktop = useSyncExternalStore(onBreakpointChange, isDesktop, () => true);
  const stripRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(50);
  const [jump, setJump] = useState<{
    item: ExerciseItem; requestId: number; subjectPage?: number; baremFocus: PageFocus;
  }>();
  const combined = !!exam.examPdfPath && exam.examPdfPath === exam.baremPdfPath;
  const available = !exam.platform && capabilitiesForExam(exam).canCompare && !aiOpen;
  const split = available && desktop && comparing;
  const switchable = available && !desktop;
  useEffect(() => {
    const strip = stripRef.current;
    const button = strip?.querySelector('[aria-pressed="true"]');
    if (!strip || !button) return;
    strip.scrollLeft += button.getBoundingClientRect().left - strip.getBoundingClientRect().left
      - (strip.clientWidth - button.clientWidth) / 2;
  }, [activeItem, split, switchable, showMobileExercises]);

  const subject = useMemo(() => jump && (activeItem ? jump.item.itemKey === activeItem : jump.subjectPage === subjectPage)
    ? { page: jump.item.subjectPage, requestId: jump.requestId }
    : { page: subjectPage }, [jump, subjectPage, activeItem]);
  const barem = useMemo(() => jump && (activeItem ? jump.item.itemKey === activeItem && !baremFocus.requestId : jump.baremFocus === baremFocus)
    ? { page: jump.item.baremPage, requestId: jump.requestId }
    : baremFocus, [jump, baremFocus, activeItem]);

  return (
    <div className="flex min-h-0 flex-col lg:h-full">
      {combined && (
        <p role="note" className="px-4 py-2 text-sm text-zinc-600">
          Subiectul și baremul sunt în același PDF.
        </p>
      )}
      {(split || (switchable && showMobileExercises)) && !!exerciseItems?.length && (
        <div ref={stripRef} role="group" aria-label="Exerciții" className="flex shrink-0 gap-1 overflow-x-auto border-b border-zinc-200 px-2">
          {exerciseItems.map((item) => (
            <button
              type="button" key={item.itemKey}
              aria-label={item.label}
              aria-pressed={(activeItem ?? jump?.item.itemKey) === item.itemKey}
              onClick={() => {
                onSelect?.(item);
                setJump((last) => ({
                  item, requestId: (last?.requestId ?? 0) - 1, subjectPage, baremFocus,
                }));
              }}
              className="min-h-10 shrink-0 px-2 text-sm text-zinc-700 hover:text-emerald-800 hover:underline aria-pressed:bg-emerald-50 aria-pressed:text-emerald-900"
            >
              {item.itemKey}
            </button>
          ))}
        </div>
      )}
      <div
        className="grid min-h-0 flex-1 grid-cols-1 lg:grid-rows-1"
        style={split ? { gridTemplateColumns: `minmax(0,${ratio}fr) 24px minmax(0,${100 - ratio}fr)` } : undefined}
      >
        <DocumentPane exam={exam} kind="subject" visible={split || primary === "subject"}
          split={split} aiOpen={aiOpen} switchable={switchable} focus={subject} />
        {split && <Splitter value={ratio} onChange={setRatio} />}
        <DocumentPane exam={exam} kind="barem" visible={split || primary === "barem"}
          split={split} aiOpen={aiOpen} switchable={switchable} focus={barem} />
      </div>
    </div>
  );
}
