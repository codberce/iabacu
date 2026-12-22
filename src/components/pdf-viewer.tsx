"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFPageProxy, TextLayer } from "pdfjs-dist";
import { PdfPage } from "@/components/pdf-page";
import type { BaremCitation } from "@/lib/barem-chat";

type PdfViewerProps = {
  src?: string;
  title: string;
  className?: string;
  focusPage?: number;
  focusRequestId?: number;
  focusCitations?: BaremCitation[];
  examId?: string;
  documentId?: "subject" | "barem";
  documentSha256?: string;
};

const maxPageWidth = 980;

type LoadedPdf = {
  pages: PDFPageProxy[];
  TextLayer: typeof TextLayer;
};

function observeActivePage(container: HTMLElement, onChange: (page: number) => void) {
  const pages = Array.from(container.querySelectorAll<HTMLElement>("[data-pdf-page]"));
  const heights = new Map<Element, number>();

  // The midpoint of the visible content works for mixed page sizes and for
  // narrow mobile layouts where two whole pages can be visible at once.
  function update() {
    let remaining = Array.from(heights.values()).reduce((sum, h) => sum + h, 0) / 2;
    if (remaining <= 0) return;
    for (const page of pages) {
      remaining -= heights.get(page) ?? 0;
      if (remaining <= 0) {
        onChange(Number(page.dataset.pdfPage));
        return;
      }
    }
  }

  if (typeof IntersectionObserver === "undefined") {
    const measure = () => {
      const bounds = container.getBoundingClientRect();
      const top = Math.max(0, bounds.top);
      const bottom = Math.min(window.innerHeight, bounds.bottom);
      for (const page of pages) {
        const rect = page.getBoundingClientRect();
        heights.set(page, Math.max(0, Math.min(rect.bottom, bottom) - Math.max(rect.top, top)));
      }
      update();
    };
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }

  // The viewport root accounts for both a desktop scroll container and the
  // mobile document's natural scrolling. Entries only include changed pages.
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) heights.set(entry.target, entry.intersectionRect.height);
      else heights.delete(entry.target);
    }
    update();
  }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) });
  pages.forEach((page) => observer.observe(page));
  return () => observer.disconnect();
}

export function PdfViewer(props: PdfViewerProps) {
  return <PdfDocument key={props.src} {...props} />;
}

function PdfDocument({
  src,
  title,
  className = "",
  focusPage,
  focusRequestId,
  focusCitations,
  examId,
  documentId,
}: PdfViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [pdf, setPdf] = useState<LoadedPdf | null>(null);
  const [activePage, setActivePage] = useState(1);
  const [reachedRequestId, setReachedRequestId] = useState<number>();
  const [feedbackUnavailable, setFeedbackUnavailable] = useState(false);
  const [isLoading, setIsLoading] = useState(Boolean(src));
  const [error, setError] = useState<string | null>(null);

  const handleRenderError = useCallback(() => {
    setError("PDF-ul nu a putut fi afișat.");
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const updateWidth = () => setContainerWidth(element.clientWidth);
    updateWidth();

    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Lazy-load once the container scrolls into view. The setShouldLoad(true)
  // fallback path (no IntersectionObserver, e.g. jsdom) is an intentional
  // external-store subscribe pattern: outside of that we only schedule
  // callback updates when the intersection state changes.
  useEffect(() => {
    if (!src) return;

    const element = containerRef.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setShouldLoad(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [src]);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;

    if (!shouldLoad || !src) return;

    async function loadPdf() {
      try {
        const pdfjs = await import("pdfjs-dist");
        if (cancelled) return;
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.mjs",
          import.meta.url,
        ).toString();

        loadingTask = pdfjs.getDocument({
          url: src,
          standardFontDataUrl: new URL("/pdfjs/standard_fonts/", window.location.origin).href,
        });
        const loadedPdf = await loadingTask.promise;
        if (cancelled) return;
        // Get page geometry before laying out the document. No bitmap or
        // text layer is allocated until the page enters the render window.
        const pages = await Promise.all(Array.from(
          { length: loadedPdf.numPages }, (_, index) => loadedPdf.getPage(index + 1),
        ));
        if (!cancelled) setPdf({ pages, TextLayer: pdfjs.TextLayer });
      } catch {
        if (!cancelled) {
          setError("PDF-ul nu a putut fi încărcat automat.");
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      loadingTask?.destroy();
    };
  }, [shouldLoad, src]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !pdf || error) return;
    return observeActivePage(container, (page) => {
      setActivePage(page);
      if (page === focusPage) setReachedRequestId(focusRequestId);
    });
  }, [pdf, error, focusPage, focusRequestId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !pdf || !focusPage || focusPage > pdf.pages.length) return;
    // When the focused page has citations, the cited passage scrolls itself
    // into view once highlighted; a page-level scroll would fight it.
    if (focusRequestId != null && focusCitations?.some(
      (citation) => citation.page === focusPage && citation.texts.length,
    )) {
      return;
    }
    const page = container.querySelector<HTMLElement>(
      `[data-pdf-page="${focusPage}"]`,
    );
    if (!page) return;
    // Scroll only the PDF pane. scrollIntoView also moves the workspace toolbar.
    container.scrollTop += page.getBoundingClientRect().top - container.getBoundingClientRect().top;
    if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      page.animate?.([{ outline: "3px solid #15803d" }, { outline: "3px solid transparent" }], 1200);
    }
  }, [focusPage, focusRequestId, focusCitations, pdf]);

  if (!src) {
    return (
      <div
        ref={containerRef}
        className={`flex min-h-[420px] flex-col items-center justify-center gap-2 bg-zinc-100 px-4 text-center text-sm text-zinc-700 ${className}`}
        aria-label={title}
      >
        <p className="font-medium">Documentul nu este disponibil încă.</p>
      </div>
    );
  }

  function reportDocument() {
    const event = new CustomEvent("iabacu:open-feedback", {
      cancelable: true,
      detail: { examId, kind: documentId },
    });
    // The feedback dialog calls preventDefault() when it opens.
    if (window.dispatchEvent(event)) setFeedbackUnavailable(true);
  }
  const reportClass = "text-xs font-semibold text-emerald-700 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-900";

  return (
    <div
      ref={containerRef}
      className={`min-h-0 bg-zinc-100 lg:h-full lg:overflow-auto ${className}`}
      aria-label={title}
    >
      {!shouldLoad || isLoading ? (
        <div className="flex min-h-[420px] items-center justify-center text-zinc-600">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
        </div>
      ) : null}

      {error ? (
        <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 px-4 text-center text-sm text-zinc-700">
          <p>{error}</p>
          <a
            href={src}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-zinc-300 bg-white px-4 font-semibold text-zinc-900 shadow-sm transition hover:border-zinc-400 hover:bg-zinc-50"
          >
            Deschide PDF
          </a>
        </div>
      ) : null}

      {!isLoading && !error ? (
        <div className="flex flex-col items-center gap-3 p-2 lg:min-h-full">
          {pdf?.pages.map((page) => {
            const { pageNumber } = page;
            const marks = focusCitations?.find((citation) => citation.page === pageNumber)?.texts;
            const focused = pageNumber === focusPage;
            // Pin only the destination while its highlight scrolls into view.
            const pendingMark = focused && Boolean(marks?.length) &&
              focusRequestId != null && reachedRequestId !== focusRequestId;
            return (
              <PdfPage
                key={pageNumber}
                page={page}
                TextLayer={pdf.TextLayer}
                width={Math.max(240, Math.min(containerWidth - 16, maxPageWidth))}
                title={title}
                active={Math.abs(pageNumber - activePage) <= 1 || pendingMark}
                onError={handleRenderError}
                marks={marks}
                marksRequestId={focusRequestId}
                scrollToMark={focused}
              />
            );
          })}
          {examId && documentId ? (
            feedbackUnavailable ? (
              <Link href="/despre" className={reportClass}>Despre iabacu</Link>
            ) : (
              <button type="button" className={reportClass} onClick={reportDocument}>
                Raportează document greșit
              </button>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
