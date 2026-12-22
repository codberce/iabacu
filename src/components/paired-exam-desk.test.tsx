import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Exam } from "@/lib/schemas";
import { PairedExamDesk } from "./paired-exam-desk";
import type { PdfViewer } from "./pdf-viewer";

vi.mock("@/components/pdf-viewer", () => ({
  PdfViewer: (props: React.ComponentProps<typeof PdfViewer>) => (
    <div data-testid={props.documentId} data-page={props.focusPage} data-request={props.focusRequestId}
      data-src={props.src} data-citations={JSON.stringify(props.focusCitations)}>
      <div data-pdf-page="1" />
      <div data-pdf-page="2" />
    </div>
  ),
}));

const exam = {
  id: "pair", title: "Test", examPdfPath: "/subiect.pdf", baremPdfPath: "/barem.pdf",
  sha256: { exam: "a".repeat(64), barem: "b".repeat(64) },
} as Exam;
const items = [
  { itemKey: "III.2.b", label: "III.2.b", subjectPage: 2, baremPage: 5, points: 5 },
  { itemKey: "II.2.b", label: "II.2.b", subjectPage: 1, baremPage: 3 },
];
const props = { exam, primary: "subject" as const, comparing: true, exerciseItems: items };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("PairedExamDesk", () => {
  it("only loads the requested document until comparison, retaining independent positions across changes", async () => {
    const view = render(<PairedExamDesk {...props} comparing={false} />);
    const subject = await screen.findByTestId("subject");
    expect(subject).toHaveAttribute("data-src", "/subiect.pdf");
    expect(screen.queryByTestId("barem")).toBeNull();
    subject.scrollTop = 543;
    view.rerender(<PairedExamDesk {...props} />);
    const barem = await screen.findByTestId("barem");
    expect(barem).toHaveAttribute("data-src", "/barem.pdf");
    barem.scrollTop = 1200;
    fireEvent.scroll(barem);
    expect(subject.scrollTop).toBe(543);
    view.rerender(<PairedExamDesk {...props} comparing={false} />);
    expect(barem).not.toBeVisible();
    expect(screen.queryByRole("separator")).toBeNull();
    view.rerender(<PairedExamDesk {...props} />);
    expect(screen.getByTestId("barem")).toBe(barem);
    expect(barem.scrollTop).toBe(1200);
    expect(screen.getByTestId("subject")).toBe(subject);
    expect(subject.scrollTop).toBe(543);
  });

  it("anchors the same point on the visible page as each page changes scale", async () => {
    let resize: () => void;
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback; }
      observe() {}
      disconnect() {}
    });
    render(<PairedExamDesk {...props} />);
    const viewer = await screen.findByTestId("subject");
    Object.defineProperty(viewer, "clientHeight", { value: 500 });
    const page = viewer.children[1] as HTMLElement;
    let height = 800;
    Object.defineProperty(page, "offsetHeight", { get: () => height });
    vi.spyOn(page, "getBoundingClientRect").mockImplementation(() => {
      // The first page is twice the height of the second, followed by a fixed gap.
      const top = 2 * height + 12 - viewer.scrollTop;
      return new DOMRect(0, top, 300, height);
    });
    viewer.scrollTop = 1812;
    fireEvent.scroll(viewer);
    height = 400;
    fireEvent.scroll(viewer);
    resize!();
    expect(viewer.scrollTop).toBe(912);
    height = 0;
    resize!();
    height = 800;
    resize!();
    expect(viewer.scrollTop).toBe(1812);
  });

  it("bounds keyboard and pointer resizing on both sides", () => {
    render(<PairedExamDesk {...props} />);
    const handle = screen.getByRole("separator", { name: "Lățimea subiectului" });
    expect(handle).toHaveAttribute("aria-valuenow", "50");
    expect(handle).toHaveAttribute("aria-orientation", "vertical");
    handle.focus();
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(handle).toHaveAttribute("aria-valuenow", "48");
    fireEvent.keyDown(handle, { key: "End" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "60");
    fireEvent.keyDown(handle, { key: "Home" });
    expect(handle).toHaveAttribute("aria-valuenow", "40");
    expect(handle).toHaveFocus();
    const capture = vi.fn();
    Object.assign(handle, { setPointerCapture: capture, hasPointerCapture: () => capture.mock.calls.length > 0 });
    vi.spyOn(handle.parentElement!, "getBoundingClientRect").mockReturnValue(new DOMRect(50, 0, 1000, 600));
    fireEvent.pointerMove(handle, { pointerId: 5, clientX: 620 });
    expect(handle).toHaveAttribute("aria-valuenow", "40");
    fireEvent.pointerDown(handle, { pointerId: 5, button: 0 });
    expect(capture).toHaveBeenCalledWith(5);
    fireEvent.pointerMove(handle, { pointerId: 5, clientX: 620 });
    expect(handle).toHaveAttribute("aria-valuenow", "57");
    fireEvent.pointerMove(handle, { pointerId: 5, clientX: 1100 });
    expect(handle).toHaveAttribute("aria-valuenow", "60");
    fireEvent.pointerMove(handle, { pointerId: 5, clientX: -10 });
    expect(handle).toHaveAttribute("aria-valuenow", "40");
  });

  it("uses the selected item's two page numbers, supports repeat jumps and accepts later citation requests", async () => {
    const view = render(<PairedExamDesk {...props} subjectPage={4} />);
    const subject = await screen.findByTestId("subject");
    const barem = await screen.findByTestId("barem");
    expect(subject).toHaveAttribute("data-page", "4");
    const item = screen.getByRole("button", { name: "III.2.b" });
    fireEvent.click(item);
    expect(subject).toHaveAttribute("data-page", "2");
    expect(barem).toHaveAttribute("data-page", "5");
    const request = barem.getAttribute("data-request");
    expect(subject.getAttribute("data-request")).toEqual(request);
    fireEvent.click(item);
    expect(barem.getAttribute("data-request")).not.toEqual(request);
    const citations = [{ page: 6, texts: ["punctaj"] }];
    view.rerender(<PairedExamDesk {...props} subjectPage={1} baremFocus={{ page: 6, requestId: 1, citations }} />);
    expect(subject).toHaveAttribute("data-page", "1");
    expect(barem).toHaveAttribute("data-page", "6");
    expect(barem).toHaveAttribute("data-citations", JSON.stringify(citations));
  });

  it("collapses at the breakpoint and keeps mobile document switching in the route toolbar", async () => {
    const media = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal("matchMedia", () => media);
    render(<PairedExamDesk {...props} />);
    const subject = await screen.findByTestId("subject");
    const barem = await screen.findByTestId("barem");
    media.matches = false;
    act(() => { media.dispatchEvent(new Event("change")); });
    expect(screen.queryByRole("separator")).toBeNull();
    expect(barem).not.toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "II.2.b" }));
    expect(subject).toHaveAttribute("data-page", "1");
    expect(screen.queryByRole("group", { name: "Document afișat" })).toBeNull();
    expect(barem).not.toBeVisible();
    media.matches = true;
    act(() => { media.dispatchEvent(new Event("change")); });
    expect(screen.getByRole("separator")).toBeVisible();
    expect(barem).toHaveAttribute("data-page", "3");
    expect(subject).toBeVisible();
    expect(barem).toBeVisible();
  });

  it.each(["subject", "barem"] as const)("shows a combined PDF only once from %s", async (primary) => {
    render(<PairedExamDesk {...props} primary={primary} exam={{ ...exam, baremPdfPath: exam.examPdfPath }} />);
    expect(await screen.findByTestId(primary)).toHaveAttribute("data-src", exam.examPdfPath);
    expect(screen.getAllByRole("region")).toHaveLength(1);
    expect(screen.getByRole("note")).toHaveTextContent("Subiectul și baremul sunt în același PDF.");
    expect(screen.queryByRole("separator")).toBeNull();
    expect(screen.queryByRole("group", { name: "Exerciții" })).toBeNull();
  });
});
