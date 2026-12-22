import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as highlights from "@/lib/pdf-highlight";
import * as textLayer from "@/lib/pdf-text-layer";
import { PdfViewer } from "./pdf-viewer";

const { getDocument, cancelTextLayer } = vi.hoisted(() => ({
  getDocument: vi.fn(),
  cancelTextLayer: vi.fn(),
}));

vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument,
  TextLayer: class {
    constructor(private options: { container: HTMLElement }) {}
    render() {
      const span = document.createElement("span");
      span.textContent = "x";
      this.options.container.append(span);
    }
    cancel = cancelTextLayer;
  },
}));

function mockPage(pageNumber: number) {
  const cancel = vi.fn();
  return {
    pageNumber,
    getViewport: ({ scale }: { scale: number }) => ({
      width: 600 * scale,
      height: (pageNumber === 2 ? 300 : 900) * scale,
    }),
    cancel,
    render: vi.fn(() => ({ cancel, promise: Promise.resolve() })),
    getTextContent: vi.fn().mockResolvedValue({ items: [{ str: "x", width: 8 }], styles: {} }),
    cleanup: vi.fn(),
  };
}

function mockPdf(count: number) {
  const pages = Array.from({ length: count }, (_, i) => mockPage(i + 1));
  getDocument.mockReturnValue({
    promise: Promise.resolve({ numPages: count, getPage: (page: number) => pages[page - 1] }),
    destroy: vi.fn(),
  });
  return pages;
}

function trackVisibility() {
  const callbacks = new Map<Element, IntersectionObserverCallback>();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe(element: Element) {
      callbacks.set(element, this.callback);
    }
    disconnect() {
      for (const [element, callback] of callbacks) {
        if (callback === this.callback) callbacks.delete(element);
      }
    }
  });
  return (target: Element, height: number) => {
    const callback = callbacks.get(target)!;
    act(() => callback([{
      target,
      isIntersecting: height > 0,
      intersectionRect: { height },
    } as IntersectionObserverEntry], {} as IntersectionObserver));
  };
}

function pageBox(page: number) {
  return document.querySelector<HTMLElement>(`[data-pdf-page="${page}"]`)!;
}

function renderedPages() {
  return screen.getAllByRole("img").map((canvas) => canvas.parentElement?.dataset.pdfPage);
}

describe("PdfViewer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
    mockPdf(2);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows an honest unavailable state without a document URL", () => {
    render(<PdfViewer title="Subiect" />);
    expect(screen.getByText("Documentul nu este disponibil încă.")).toBeInTheDocument();
    expect(getDocument).not.toHaveBeenCalled();
  });

  it("opens feedback with only the exam ID and document kind", async () => {
    const open = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener("iabacu:open-feedback", open, { once: true });
    render(<PdfViewer src="/subject.pdf" title="Subiect" examId="exam-1" documentId="subject" documentSha256={"a".repeat(64)} />);
    const button = await screen.findByRole("button", { name: "Raportează document greșit" });
    fireEvent.click(button);
    expect(open).toHaveBeenCalledOnce();
    expect((open.mock.calls[0][0] as CustomEvent).detail).toEqual({ examId: "exam-1", kind: "subject" });
    expect(button).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("offers a working fallback if no feedback dialog is listening", async () => {
    render(<PdfViewer src="/barem.pdf" title="Barem" examId="exam-1" documentId="barem" />);
    fireEvent.click(await screen.findByRole("button", { name: "Raportează document greșit" }));
    expect(screen.getByRole("link")).toHaveAttribute("href", "/despre");
  });

  it("renders a short PDF without a page-count toolbar or a mobile scroll trap", async () => {
    render(<PdfViewer src="/subject.pdf" title="Subiect" />);
    expect(await screen.findByRole("img", { name: "Subiect, pagina 1" })).toBeInTheDocument();
    expect(renderedPages()).toEqual(["1", "2"]);
    expect(screen.getByLabelText("Subiect")).not.toHaveClass("overflow-auto");
    expect(screen.queryByRole("textbox", { name: "Salt la pagină" })).not.toBeInTheDocument();
  });

  it("moves a three-page window, preserving exact mixed-size boxes and releasing backing stores", async () => {
    const visible = trackVisibility();
    const pages = mockPdf(10);
    const sync = vi.spyOn(textLayer, "syncTextLayerSpanWidths");
    const { unmount } = render(<PdfViewer src="/subject.pdf" title="Subiect" />);
    expect(getDocument).not.toHaveBeenCalled();
    visible(screen.getByLabelText("Subiect"), 400);
    await waitFor(() => expect(sync).toHaveBeenCalledTimes(2));
    expect(renderedPages()).toEqual(["1", "2"]);
    expect(document.querySelectorAll("[data-pdf-page]")).toHaveLength(10);
    const heights = Array.from({ length: 10 }, (_, i) => pageBox(i + 1).style.height);
    expect(heights.slice(0, 3)).toEqual(["360px", "120px", "360px"]);
    const first = pageBox(1).querySelector("canvas")!;
    expect(first.width).toBeGreaterThan(0);

    visible(pageBox(1), 200);
    visible(pageBox(2), 80);
    expect(renderedPages()).toEqual(["1", "2"]);
    visible(pageBox(1), 0);
    expect(renderedPages()).toEqual(["1", "2", "3"]);
    visible(pageBox(2), 0);
    visible(pageBox(6), 300);
    expect(renderedPages()).toEqual(["5", "6", "7"]);
    expect(first.width).toBe(0);
    expect(first.height).toBe(0);
    expect(cancelTextLayer).toHaveBeenCalled();
    expect(document.querySelectorAll(".pdf-text-layer")).toHaveLength(3);
    expect(pageBox(2)).toBeEmptyDOMElement();
    expect(pages[9].render).not.toHaveBeenCalled();
    expect(pages[9].getTextContent).not.toHaveBeenCalled();
    expect(Array.from({ length: 10 }, (_, i) => pageBox(i + 1).style.height)).toEqual(heights);

    visible(pageBox(6), 0);
    visible(pageBox(1), 250);
    await waitFor(() => expect(pageBox(1)).toHaveTextContent("x"));
    expect(pages[0].render).toHaveBeenCalledTimes(2);
    const restored = pageBox(1).querySelector("canvas")!;
    unmount();
    expect(restored.width).toBe(0);
    expect(restored.height).toBe(0);
  });

  it("cancels a pending render and ignores late text when a page leaves the window", async () => {
    const visible = trackVisibility();
    const pages = mockPdf(8);
    const rendering = Promise.withResolvers<void>();
    const text = Promise.withResolvers<unknown>();
    pages[0].render.mockReturnValue({ promise: rendering.promise, cancel: pages[0].cancel });
    pages[1].getTextContent.mockReturnValue(text.promise);
    render(<PdfViewer src="/subject.pdf" title="Subiect" />);
    visible(screen.getByLabelText("Subiect"), 400);
    await waitFor(() => expect(pages[1].getTextContent).toHaveBeenCalledOnce());
    const canvas = pageBox(1).querySelector("canvas")!;
    const oldText = pageBox(2).querySelector(".pdf-text-layer")!;
    visible(pageBox(7), 250);
    expect(pages[0].cancel).toHaveBeenCalledOnce();
    expect(canvas.width).toBe(0);
    await act(async () => {
      rendering.resolve();
      text.resolve({ items: [], styles: {} });
    });
    expect(pages[0].getTextContent).not.toHaveBeenCalled();
    expect(oldText).toBeEmptyDOMElement();
    expect(renderedPages()).toEqual(["6", "7", "8"]);
  });

  it("renders a remote citation before scrolling and releases it after scrolling away", async () => {
    const visible = trackVisibility();
    mockPdf(10);
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    const highlight = vi.spyOn(highlights, "highlightCitedText").mockImplementation((root) => {
      const mark = document.createElement("div");
      mark.className = "pdf-cite-layer";
      root.append(mark);
      return mark;
    });
    const { rerender } = render(<PdfViewer src="/barem.pdf" title="Barem" />);
    visible(screen.getByLabelText("Barem"), 400);
    await screen.findByRole("img", { name: "Barem, pagina 1" });
    const citations = [{ page: 9, texts: ["radical"] }, { page: 5, texts: ["context"] }];
    rerender(<PdfViewer src="/barem.pdf" title="Barem" focusPage={9} focusRequestId={1} focusCitations={citations} />);
    await waitFor(() => expect(scroll).toHaveBeenCalledOnce());
    expect(highlight).toHaveBeenCalledWith(pageBox(9), ["radical"]);
    expect(scroll).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
    expect(renderedPages()).toEqual(["1", "2", "9"]);
    visible(pageBox(9), 300);
    expect(renderedPages()).toEqual(["8", "9", "10"]);
    visible(pageBox(9), 0);
    visible(pageBox(3), 300);
    expect(pageBox(9)).toBeEmptyDOMElement();
    expect(renderedPages()).toEqual(["2", "3", "4"]);
    rerender(<PdfViewer src="/barem.pdf" title="Barem" focusPage={2} focusRequestId={2} />);
    expect(scroll).toHaveBeenCalledOnce(); // No additional document-level scroll for a page jump.
  });
});
