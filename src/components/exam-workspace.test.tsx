import { quarantineForTest } from "@/test/quarantine";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExamWorkspace } from "./exam-workspace";
import type { Exam } from "@/lib/schemas";
import { loadAttempts } from "@/lib/attempts";
import { readWorkspace, writeWorkspace, type WorkspaceGrade } from "@/lib/workspace-store";
import { startGradingSession, stopGradingSession } from "@/lib/grading-session";
import type { PdfViewer } from "./pdf-viewer";

vi.mock("@/components/pdf-viewer", () => ({
  PdfViewer: (props: React.ComponentProps<typeof PdfViewer>) => (
    <div data-testid="subject-viewer">{JSON.stringify(props)}</div>
  ),
}));

const { aiAccessMock } = vi.hoisted(() => ({
  aiAccessMock: vi.fn(),
}));
const { gradingSessionMock } = vi.hoisted(() => ({
  gradingSessionMock: vi.fn(),
}));

vi.mock("@/components/ai-feature-access", () => ({
  useAiFeatureAccess: aiAccessMock,
  AiFeatureAccessCard: ({ kind }: { kind: string }) => (
    <div>Acces necesar: {kind}</div>
  ),
  AiFeatureAccessSkeleton: () => <div>Se verifică accesul</div>,
}));

vi.mock("@/lib/grading-session", () => ({
  dismissGradingSession: vi.fn(),
  getGradingSession: gradingSessionMock,
  startGradingSession: vi.fn(),
  stopGradingSession: vi.fn(),
  subscribeGradingSession: () => () => {},
}));

const exam: Exam = {
  id: "test-exam",
  subject: "matematica",
  year: 2026,
  order: 0,
  profile: "M_mate-info",
  language: "LRO",
  sessionType: "model",
  sessionLabel: "Model",
  dateLabel: "2026",
  title: "Model 2026",
  examPdfPath: "/subject.pdf",
  baremPdfPath: "/barem.pdf",
  contextPath: "context.json",
  sourceKind: "ministry",
  sourceUrl: "https://example.com/subject.pdf",
  baremSourceUrl: "https://example.com/barem.pdf",
  sha256: { exam: "a".repeat(64), barem: "b".repeat(64) },
};

const platformExam: Exam = {
  ...exam,
  id: "olympiad:informatica:2026",
  category: "olympiad",
  sessionLabel: "Etapa națională",
  platform: {
    provider: "kilonova",
    url: "https://kilonova.ro/contests/123",
  },
};

const saved: WorkspaceGrade = {
  updatedAt: "2024-01-01T10:00:00.000Z",
  imageCount: 3,
  result: {
    totalScore: 8,
    rawPoints: 80,
    confidence: 0.9,
    breakdown: [{
      section: "Subiectul I",
      item: "1",
      maxPoints: 100,
      awardedPoints: 80,
      feedback: "Verifică ultimul pas.",
      studentEvidence: "Poza 1",
    }],
    unclearWorkWarnings: [],
    manualReviewNotes: [],
  },
};

class UnreadableImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  set src(_value: string) {
    queueMicrotask(() => this.onerror?.());
  }
}

function toggleCorrector() {
  fireEvent.click(screen.getByRole("button", { name: "Corector AI" }));
}

describe("ExamWorkspace", () => {
  beforeEach(() => {
    aiAccessMock.mockReturnValue({
      isConfigured: true,
      isLoading: false,
      isLocked: false,
      isSignedIn: true,
    });
    window.sessionStorage.clear();
    vi.stubGlobal("localStorage", window.sessionStorage);
    gradingSessionMock.mockReturnValue(undefined);
    vi.stubGlobal("Image", UnreadableImage);
    vi.stubGlobal("fetch", vi.fn());
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:test"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("passes the requested page, exam ID and real hash to the subject viewer", async () => {
    window.history.replaceState({}, "", "/exam/test-exam#from=%2Fmatematica&page=3");
    try {
      render(<ExamWorkspace exam={exam} />);
      const viewer = await screen.findByTestId("subject-viewer");
      expect(JSON.parse(viewer.textContent!)).toMatchObject({
        focusPage: 3, examId: exam.id, documentId: "subject", documentSha256: exam.sha256.exam,
      });
      expect(screen.getByRole("heading", { name: "Matematică · Mate-Info" })).toBeVisible();
      expect(screen.getByText("Bac 2026 · Model")).toBeVisible();
    } finally {
      window.history.replaceState({}, "", "/");
    }
  });

  it("opens on the full paper and toggles the corrector from the header", async () => {
    render(<ExamWorkspace exam={exam} />);
    const viewer = await screen.findByTestId("subject-viewer");
    const toggle = screen.getByRole("button", { name: "Corector AI" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(viewer.parentElement).toHaveClass("block", "lg:flex-1");
    toggleCorrector();
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("complementary", { name: "Corector AI" })).toBeVisible();
    toggleCorrector();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByTestId("subject-viewer")).toBe(viewer);
  });

  it("keeps the canonical route, breadcrumbs and both readers while alternating comparison and AI", async () => {
    const href = "/exam/test-exam/barem#from=%2Fmatematica";
    render(<ExamWorkspace exam={exam} baremHref={href} exerciseItems={[
      { itemKey: "III.1", label: "III.1", subjectPage: 3, baremPage: 4 },
    ]} />);
    const nav = screen.getByRole("navigation", { name: "Navigare ierarhică" });
    expect(within(nav).getByRole("link", { name: "Acasă" })).toHaveAttribute("href", "/");
    expect(within(nav).getByRole("link", { name: "Matematică" })).toHaveAttribute("href", "/matematica");
    expect(within(nav).getByText("Subiect")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Barem" })).toHaveAttribute("href", href);
    const toggle = screen.getByRole("button", { name: "Compară cu baremul" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    const viewer = await screen.findByTestId("subject-viewer");
    fireEvent.keyDown(window, { key: "b" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    const other = screen.getByRole("region", { name: "Barem" });
    fireEvent.click(screen.getByRole("button", { name: "III.1" }));
    expect(JSON.parse(viewer.textContent!)).toMatchObject({ focusPage: 3 });
    const paired = await within(other).findByTestId("subject-viewer");
    expect(JSON.parse(paired.textContent!)).toMatchObject({ documentId: "barem", focusPage: 4 });
    toggleCorrector();
    expect(screen.queryByRole("separator")).toBeNull();
    expect(other).not.toBeVisible();
    expect(screen.getByRole("complementary")).toBeVisible();
    toggleCorrector();
    expect(other).toBeVisible();
    expect(viewer).toBeVisible();
    fireEvent.click(toggle);
    expect(other).not.toBeVisible();
    toggleCorrector();
    fireEvent.click(toggle);
    expect(other).toBeVisible();
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("ignores modified and editing shortcuts and respects combined documents", () => {
    const view = render(<ExamWorkspace exam={exam} />);
    fireEvent.click(screen.getByRole("button", { name: "Punctaj manual" }));
    const score = screen.getByRole("spinbutton", { name: "Punctaj manual" });
    fireEvent.keyDown(score, { key: "b" });
    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(screen.queryByRole("separator")).toBeNull();
    view.rerender(<ExamWorkspace exam={{ ...exam, baremPdfPath: exam.examPdfPath }} />);
    fireEvent.keyDown(window, { key: "b" });
    expect(screen.queryByRole("button", { name: "Compară cu baremul" })).toBeNull();
    expect(screen.queryByRole("separator")).toBeNull();
    expect(screen.getByRole("note")).toHaveTextContent("același PDF");
    expect(screen.queryByRole("link", { name: "Barem" })).toBeNull();
  });

  it("opens the submitted photo from grading evidence even after the student reorders a new draft", async () => {
    vi.stubGlobal("Image", class {
      naturalWidth = 1200;
      naturalHeight = 1600;
      onload?: () => void;
      set src(_url: string) { queueMicrotask(() => this.onload?.()); }
    });
    const files = ["a.jpg", "b.jpg"].map((name) => new File(["page"], name, { type: "image/jpeg" }));
    vi.mocked(URL.createObjectURL).mockImplementation((file) => "blob:" + (file as File).name);
    const view = render(<ExamWorkspace exam={exam} />);
    toggleCorrector();
    const input = document.querySelector("input[multiple]")!;
    for (const file of files) fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Corectează" })).toBeEnabled());
    toggleCorrector();
    toggleCorrector();
    fireEvent.click(screen.getByRole("button", { name: "Corectează" }));
    expect(startGradingSession).toHaveBeenCalledWith(expect.objectContaining({ files }));
    gradingSessionMock.mockReturnValue({ ...saved, status: "done", imageCount: 2, files });
    view.rerender(<ExamWorkspace exam={exam} />);
    fireEvent.click(screen.getByText("2 pagini analizate"));
    fireEvent.click(screen.getByRole("button", { name: "Mută b.jpg mai sus" }));
    fireEvent.click(screen.getByText("Vezi dovezile evaluării"));
    const evidence = screen.getByRole("button", { name: "Poza 1" });
    evidence.focus();
    fireEvent.click(evidence);
    const dialog = screen.getByRole("dialog", { name: "Poza 1" });
    expect(within(dialog).getByRole("img")).toHaveAttribute("src", "blob:a.jpg");
    fireEvent.keyDown(screen.getByRole("button", { name: "Închide poza" }), { key: "b" });
    expect(screen.queryByRole("separator")).toBeNull();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(evidence).toHaveFocus();
  });

  it("saves, restores and corrects a manual score without an account or AI", () => {
    aiAccessMock.mockReturnValue({ isConfigured: false, isLocked: true, userId: null });
    window.localStorage.setItem(`exam-timer:${exam.id}`, JSON.stringify({ elapsed: 40 }));
    const first = render(<ExamWorkspace exam={exam} />);
    expect(screen.queryByRole("button", { name: "Corector AI" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Punctaj manual" }));
    const input = screen.getByRole("spinbutton", { name: "Punctaj manual" });
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: "105" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvează" }));
    expect(loadAttempts()).toEqual([]);
    fireEvent.change(input, { target: { value: "85.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvează" }));
    expect(loadAttempts()).toMatchObject([{
      source: "manual", examId: exam.id, score: 85.5, maxScore: 100, durationSec: 40,
    }]);
    first.unmount();
    render(<ExamWorkspace exam={exam} />);
    fireEvent.click(screen.getByRole("button", { name: "Punctaj manual 85.5 / 100" }));
    const restored = screen.getByRole("spinbutton", { name: "Punctaj manual" });
    expect(restored).toHaveValue(85.5);
    fireEvent.change(restored, { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvează" }));
    const savedScore = screen.getByRole("button", { name: "Punctaj manual 0 / 100" });
    expect(savedScore).toBeVisible();
    expect(savedScore).toHaveTextContent("0/100");
    expect(loadAttempts()).toMatchObject([{ source: "manual", score: 0 }]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps a mismatched paper readable without enabling the corrector", async () => {
    const id = quarantineForTest("test-reserve", "Subiectul este varianta 7, iar baremul este pentru varianta 1.");
    render(<ExamWorkspace exam={{ ...exam, id }} />);
    expect(screen.getByRole("note")).toHaveTextContent("Subiectul este varianta 7, iar baremul este pentru varianta 1.");
    expect(screen.getByRole("note")).toHaveTextContent("dezactivate");
    expect(screen.queryByRole("button", { name: "Compară cu baremul" })).toBeNull();
    expect(await screen.findByTestId("subject-viewer")).toBeVisible();
    expect(screen.getByRole("link", { name: "Barem de verificat" })).toHaveAttribute("href", `/exam/${id}/barem`);
    expect(screen.getByRole("button", { name: "Punctaj manual" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Corector AI" })).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it("saves manual points locally and remotely and restores the original image count", async () => {
    const userId = "student";
    aiAccessMock.mockReturnValue({ isConfigured: true, isLocked: false, userId });
    const requests = vi.fn<typeof fetch>(async () => Response.json({ grade: saved }));
    vi.stubGlobal("fetch", requests);
    const view = render(<ExamWorkspace exam={exam} />);
    toggleCorrector();
    const points = await screen.findByRole("spinbutton");
    expect(screen.getByText("3 pagini analizate")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Poza 1" })).toBeNull();
    fireEvent.change(points, { target: { value: "75" } });
    expect(screen.getByText("7.50")).toBeVisible();
    const adjusted = readWorkspace(exam.id, userId).grade;
    expect(adjusted?.result.breakdown[0].awardedPoints).toBe(75);
    expect(adjusted?.imageCount).toBe(3);
    const post = requests.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ examId: exam.id, grade: adjusted });

    view.unmount();
    render(<ExamWorkspace exam={exam} />);
    toggleCorrector();
    expect(await screen.findByRole("spinbutton")).toHaveValue(75);
    expect(screen.getByText("3 pagini analizate")).toBeVisible();
  });

  it("persists adjustments and resets even when a completed session still holds the raw AI result", () => {
    gradingSessionMock.mockReturnValue({ ...saved, status: "done" });
    const view = render(<ExamWorkspace exam={exam} />);
    toggleCorrector();
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "90" } });
    fireEvent.click(screen.getByRole("button", { name: "Resetează ajustările" }));
    expect(readWorkspace(exam.id, null).grade?.result).toEqual(saved.result);
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "65" } });
    view.unmount();
    render(<ExamWorkspace exam={exam} />);
    toggleCorrector();
    expect(screen.getByRole("spinbutton")).toHaveValue(65);
    expect(screen.getByText("6.50")).toBeVisible();
  });

  it("keeps the previous grade through draft edits, cancellation and failure until a successful regrade", async () => {
    vi.stubGlobal("Image", class {
      naturalWidth = 1200;
      naturalHeight = 1600;
      onload?: () => void;
      set src(_value: string) { queueMicrotask(() => this.onload?.()); }
    });
    writeWorkspace(exam.id, null, { grade: saved });
    const view = render(<ExamWorkspace exam={exam} />);
    toggleCorrector();
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "85" } });
    const files = ["a.jpg", "b.jpg"].map((name) => new File(["page"], name, { type: "image/jpeg" }));
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files } });
    await screen.findByRole("button", { name: "Corectează" });
    fireEvent.click(screen.getByRole("button", { name: "Mută b.jpg mai sus" }));
    fireEvent.click(screen.getByRole("button", { name: "Șterge a.jpg" }));
    expect(screen.getByText("Rezultat anterior · 3 pagini analizate")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Corectează" }));
    expect(startGradingSession).toHaveBeenCalledWith(expect.objectContaining({ files: [files[1]] }));
    const controller = new AbortController();
    gradingSessionMock.mockReturnValue({ status: "running", startedAt: Date.now(), imageCount: 1, controller });
    vi.mocked(stopGradingSession).mockImplementationOnce(() => controller.abort());
    view.rerender(<ExamWorkspace exam={exam} />);
    fireEvent.click(screen.getByRole("button", { name: "Oprește corectarea" }));
    expect(screen.getByRole("spinbutton")).toHaveValue(85);
    fireEvent.click(screen.getByRole("button", { name: "Corectează" }));
    gradingSessionMock.mockReturnValue({ status: "error", error: "Eroare temporară" });
    view.rerender(<ExamWorkspace exam={exam} />);
    expect(screen.getByText("Eroare temporară")).toBeVisible();
    expect(screen.getByRole("spinbutton")).toHaveValue(85);
    expect(readWorkspace(exam.id, null).grade?.result.totalScore).toBe(8.5);
    fireEvent.click(screen.getByRole("button", { name: "Corectează" }));
    gradingSessionMock.mockReturnValue({
      ...saved, status: "done", updatedAt: new Date().toISOString(), imageCount: 1, files: [files[1]],
    });
    view.rerender(<ExamWorkspace exam={exam} />);
    expect(screen.getByRole("spinbutton")).toHaveValue(80);
    expect(screen.getByText("1 pagină analizată")).toBeVisible();
  });

  it("blocks grading locally when an uploaded image is unreadable", async () => {
    render(<ExamWorkspace exam={exam} />);
    toggleCorrector();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();

    fireEvent.change(input!, {
      target: {
        files: [new File(["broken"], "page.jpg", { type: "image/jpeg" })],
      },
    });

    expect(
      await screen.findByText("Imaginea nu poate fi citită. Înlocuiește fișierul."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Corectează" })).toBeDisabled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("explains when more than eight pages were selected", async () => {
    render(<ExamWorkspace exam={exam} />);
    toggleCorrector();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    const files = Array.from(
      { length: 10 },
      (_, index) =>
        new File(["page"], `page-${index + 1}.jpg`, { type: "image/jpeg" }),
    );

    fireEvent.change(input!, { target: { files } });

    expect(
      await screen.findByText("Ai selectat 10 poze. Am păstrat primele 8."),
    ).toBeInTheDocument();
    expect(screen.getByText("8/8 pagini")).toBeInTheDocument();
  });

  it("keeps both documents visible while a guest checks access and returns focus on Escape", () => {
    aiAccessMock.mockReturnValue({
      isConfigured: true,
      isLoading: false,
      isLocked: true,
      isSignedIn: false,
    });

    render(<ExamWorkspace exam={exam} />);
    const compare = screen.getByRole("button", { name: "Compară cu baremul" });
    fireEvent.click(compare);
    const divider = screen.getByRole("separator");
    const toggle = screen.getByRole("button", { name: "Corector AI" });
    fireEvent.click(toggle);

    expect(compare).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("separator")).toBe(divider);
    expect(screen.getByText("Acces necesar: corrector")).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Corectează" })).not.toBeInTheDocument();
    fireEvent.keyDown(toggle, { key: "Escape" });
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(toggle).toHaveFocus();
    expect(screen.getByRole("separator")).toBe(divider);
  });

  it("opens platform tasks at the source and keeps screenshot grading available", () => {
    render(<ExamWorkspace exam={platformExam} />);
    toggleCorrector();

    expect(screen.queryByTestId("subject-viewer")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Compară cu baremul" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: platformExam.sessionLabel })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Rezolvă pe Kilonova" })).toHaveAttribute(
      "href",
      platformExam.platform?.url,
    );
    expect(screen.getByText("Încarcă rezultatul de pe platformă")).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).not.toBeNull();
  });

  it("opens for a running session and shows actual stages without time estimates", () => {
    const session = { status: "running", startedAt: Date.now() - 10_000, imageCount: 4 };
    gradingSessionMock.mockReturnValue({ ...session, stage: "preparing" });
    const view = render(<ExamWorkspace exam={exam} />);
    expect(screen.getByRole("button", { name: "Corector AI" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Se pregătesc fotografiile");
    gradingSessionMock.mockReturnValue({ ...session, stage: "grading" });
    view.rerender(<ExamWorkspace exam={exam} />);
    expect(screen.getByRole("status")).toHaveTextContent("Se corectează lucrarea");
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
    toggleCorrector();
    view.rerender(<ExamWorkspace exam={exam} />);
    expect(screen.queryByRole("complementary")).toBeNull();
    gradingSessionMock.mockReturnValue({ ...session, startedAt: Date.now(), stage: "preparing" });
    view.rerender(<ExamWorkspace exam={exam} />);
    expect(screen.getByRole("status")).toHaveTextContent("Se pregătesc fotografiile");
  });

  it("shows a completed grade without a save button", () => {
    gradingSessionMock.mockReturnValue({
      status: "done",
      startedAt: Date.now() - 10_000,
      imageCount: 1,
      updatedAt: "2026-07-19T10:00:00.000Z",
      result: {
        totalScore: 9.6,
        rawPoints: 96,
        confidence: 0.9,
        breakdown: [
          {
            section: "Subiectul I",
            item: "1",
            maxPoints: 5,
            awardedPoints: 5,
            feedback: "Corect.",
          },
        ],
        unclearWorkWarnings: [],
        manualReviewNotes: [],
      },
    });

    render(<ExamWorkspace exam={exam} />);
    toggleCorrector();

    expect(screen.getByRole("status")).toHaveTextContent("Rezultatul este gata");
    expect(screen.getByText("9.60")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Salvează rezultatul/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/Modificările se salvează automat/i)).toBeInTheDocument();
  });
});

describe("ExamWorkspace camera capture", () => {
  beforeEach(() => {
    aiAccessMock.mockReturnValue({
      isConfigured: true,
      isLoading: false,
      isLocked: false,
      isSignedIn: true,
    });
    window.sessionStorage.clear();
    vi.stubGlobal("localStorage", window.sessionStorage);
    gradingSessionMock.mockReturnValue(undefined);
    vi.stubGlobal("Image", UnreadableImage);
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:test"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
    vi.stubGlobal(
      "navigator",
      Object.assign(navigator, {
        mediaDevices: {
          getUserMedia: () => Promise.reject(new DOMException("", "NotAllowedError")),
        },
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("offers a camera button when the browser exposes getUserMedia", () => {
    render(<ExamWorkspace exam={exam} />);
    toggleCorrector();
    expect(
      screen.getByRole("button", { name: /Fă o poză acum/i }),
    ).toBeInTheDocument();
  });

  it("opens a camera dialog and surfaces a permission error", async () => {
    render(<ExamWorkspace exam={exam} />);
    toggleCorrector();
    fireEvent.click(screen.getByRole("button", { name: /Fă o poză acum/i }));

    const dialog = await screen.findByRole("dialog", {
      name: "Captează paginile cu camera",
    });
    expect(dialog).toBeInTheDocument();
    expect(
      await screen.findByText(/Accesul la cameră a fost respins/i),
    ).toBeInTheDocument();
  });
});
