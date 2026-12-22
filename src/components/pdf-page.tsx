"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFPageProxy, RenderTask, TextLayer as PDFTextLayer } from "pdfjs-dist";
import { clearCitedHighlights, highlightCitedText } from "@/lib/pdf-highlight";
import { syncTextLayerSpanWidths } from "@/lib/pdf-text-layer";

type PdfPageProps = {
  page: PDFPageProxy;
  TextLayer: typeof PDFTextLayer;
  width: number;
  title: string;
  active: boolean;
  onError: () => void;
  marks?: string[];
  marksRequestId?: number;
  scrollToMark?: boolean;
};

export function PdfPage({
  page,
  TextLayer,
  width,
  title,
  active,
  onError,
  marks,
  marksRequestId,
  scrollToMark = false,
}: PdfPageProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const lastScrolledRequestRef = useRef<number | null>(null);
  const readyRef = useRef(false);
  const [textLayerVersion, setTextLayerVersion] = useState(0);
  const base = page.getViewport({ scale: 1 });
  const cssScale = width / base.width;

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const container = textLayerRef.current;
    if (!active || !root || !canvas || !container) return;

    let cancelled = false;
    let renderTask: RenderTask | undefined;
    let textLayer: PDFTextLayer | undefined;

    async function renderPage(canvas: HTMLCanvasElement, container: HTMLDivElement) {
      try {
        const cssViewport = page.getViewport({ scale: cssScale });
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);
        const renderViewport = page.getViewport({ scale: cssScale * outputScale });
        const context = canvas.getContext("2d");
        if (!context) {
          onError();
          return;
        }

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(cssViewport.width)}px`;
        canvas.style.height = `${Math.floor(cssViewport.height)}px`;
        container.style.setProperty("--total-scale-factor", `${cssScale}`);
        container.style.setProperty("--scale-round-x", "1px");
        container.style.setProperty("--scale-round-y", "1px");

        renderTask = page.render({ canvas, canvasContext: context, viewport: renderViewport });
        await renderTask.promise;
        if (cancelled) return;

        const textContent = await page.getTextContent();
        if (cancelled) return;
        textLayer = new TextLayer({
          textContentSource: textContent,
          container,
          viewport: cssViewport,
        });
        await textLayer.render();
        if (cancelled) return;
        // Match single-character math selection hitboxes to PDF advances.
        syncTextLayerSpanWidths(container, textContent.items, textContent.styles, cssScale);
        page.cleanup();
        readyRef.current = true;
        setTextLayerVersion((version) => version + 1);
      } catch (error) {
        if (
          !cancelled &&
          !(error instanceof Error && error.name === "RenderingCancelledException")
        ) {
          onError();
        }
      }
    }

    void renderPage(canvas, container);
    return () => {
      cancelled = true;
      readyRef.current = false;
      renderTask?.cancel();
      textLayer?.cancel();
      canvas.width = 0;
      canvas.height = 0;
      container.replaceChildren();
      clearCitedHighlights(root);
      page.cleanup();
    };
  }, [active, cssScale, onError, page, TextLayer]);

  useEffect(() => {
    const root = rootRef.current;
    if (!active || !root || !readyRef.current) return;
    if (!marks?.length) {
      clearCitedHighlights(root);
      return;
    }
    const firstMark = highlightCitedText(root, marks);
    if (
      scrollToMark &&
      marksRequestId != null &&
      lastScrolledRequestRef.current !== marksRequestId
    ) {
      lastScrolledRequestRef.current = marksRequestId;
      (firstMark ?? root).scrollIntoView({
        behavior: "smooth",
        block: firstMark ? "center" : "start",
      });
    }
  }, [active, marks, marksRequestId, scrollToMark, textLayerVersion]);

  return (
    <div
      ref={rootRef}
      data-pdf-page={page.pageNumber}
      className="relative shrink-0 bg-white shadow-sm"
      style={{ width, height: Math.round(base.height * cssScale) }}
    >
      {active ? (
        <>
          <canvas
            ref={canvasRef}
            className="block bg-white"
            role="img"
            aria-label={`${title}, pagina ${page.pageNumber}`}
          />
          <div ref={textLayerRef} className="pdf-text-layer" />
        </>
      ) : null}
    </div>
  );
}
