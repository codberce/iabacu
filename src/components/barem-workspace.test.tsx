import { quarantineForTest } from "@/test/quarantine";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BaremWorkspace } from "./barem-workspace";
import type { Exam } from "@/lib/schemas";
import { activateProgressUser, loadAttempts, recordManualAttempt } from "@/lib/attempts";
import { writeWorkspace } from "@/lib/workspace-store";
import type { PdfViewer } from "./pdf-viewer";
import { dismissBaremChatSession } from "@/lib/barem-chat-session";

vi.mock("@/components/pdf-viewer", () => ({
  PdfViewer: (props: React.ComponentProps<typeof PdfViewer>) => (
    <div data-testid="barem-viewer">{JSON.stringify(props)}</div>
  ),
}));

const { aiAccessMock } = vi.hoisted(() => ({
  aiAccessMock: vi.fn(),
}));

vi.mock("@/components/ai-feature-access", () => ({
  useAiFeatureAccess: aiAccessMock,
  AiFeatureAccessCard: ({ kind }: { kind: string }) => (
    <div>Acces necesar: {kind}</div>
  ),
  AiFeatureAccessSkeleton: () => <div>Se verifică accesul</div>,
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
  id: "olympiad:cybersecurity:2026",
  category: "olympiad",
  platform: {
    provider: "cyberedu",
    url: "https://cyberedu.ro/contest/123",
  },
};

const streamEvents = (...events: object[]) =>
  events.map((event) => `${JSON.stringify(event)}\n`).join("");

const answerEvents = (text: string) =>
  streamEvents(
    { type: "grounding", citations: [] },
    { type: "delta", text },
    { type: "done" },
  );

const requestId = "8a8d8e7f-3f03-4ca6-a4ac-38ad4c676e20";

function toggleAssistant() {
  fireEvent.click(screen.getByRole("button", { name: "Asistent barem" }));
}

describe("BaremWorkspace", () => {
  beforeEach(() => {
    aiAccessMock.mockReturnValue({
      isConfigured: true,
      isLoading: false,
      isLocked: false,
      isSignedIn: true,
    });
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    window.sessionStorage.clear();
    vi.stubGlobal("localStorage", window.sessionStorage);
    dismissBaremChatSession(exam.id);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("opens on the full barem, reveals the composer with / and keeps the draft on collapse", async () => {
    render(<BaremWorkspace exam={exam} />);
    const viewer = await screen.findByTestId("barem-viewer");
    const toggle = screen.getByRole("button", { name: "Asistent barem" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(viewer.parentElement).toHaveClass("block");
    expect(viewer.parentElement?.parentElement).not.toHaveClass("lg:grid-cols-[minmax(0,1fr)_410px]");
    fireEvent.keyDown(window, { key: "/" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const input = screen.getByLabelText("Întrebare despre barem");
    expect(input).toHaveFocus();
    expect(viewer.parentElement).toHaveClass("hidden", "lg:block");
    fireEvent.change(input, { target: { value: "Cum se punctează?" } });
    toggleAssistant();
    expect(screen.queryByLabelText("Întrebare despre barem")).toBeNull();
    toggleAssistant();
    expect(screen.getByLabelText("Întrebare despre barem")).toHaveValue("Cum se punctează?");
    expect(screen.getByTestId("barem-viewer")).toBe(viewer);
  });

  it("retains the direct subject link and barem context through comparison, exercise jumps and the slash shortcut", async () => {
    const href = "/exam/test-exam#from=%2Fmatematica";
    render(<BaremWorkspace exam={exam} subjectHref={href} exerciseItems={[
      { itemKey: "I.2", label: "I.2", subjectPage: 1, baremPage: 3 },
    ]} />);
    const nav = screen.getByRole("navigation", { name: "Navigare ierarhică" });
    expect(within(nav).getByRole("link", { name: "Matematică" })).toHaveAttribute("href", "/matematica");
    expect(within(nav).getByRole("link", { name: /^Subiect / })).toHaveAttribute("href", href);
    expect(within(nav).getByText("Barem")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Subiect" })).toHaveAttribute("href", href);
    const barem = await screen.findByTestId("barem-viewer");
    const toggle = screen.getByRole("button", { name: "Compară cu subiectul" });
    fireEvent.click(toggle);
    const subject = screen.getByRole("region", { name: "Subiect" });
    fireEvent.click(screen.getByRole("button", { name: "I.2" }));
    expect(within(nav).getByRole("link", { name: /^Subiect / })).toHaveAttribute("href", "/exam/test-exam#I.2&from=%2Fmatematica");
    expect(JSON.parse(barem.textContent!)).toMatchObject({ documentId: "barem", focusPage: 3 });
    const other = await within(subject).findByTestId("barem-viewer");
    expect(JSON.parse(other.textContent!)).toMatchObject({ documentId: "subject", focusPage: 1 });
    fireEvent.keyDown(window, { key: "/" });
    expect(screen.getByLabelText("Întrebare despre barem")).toHaveFocus();
    expect(subject).not.toBeVisible();
    expect(screen.queryByRole("separator")).toBeNull();
    toggleAssistant();
    expect(subject).toBeVisible();
    expect(barem).toBeVisible();
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(toggle);
    expect(screen.queryByRole("region", { name: "Subiect" })).toBeNull();
  });

  it("does not duplicate a combined Olympiad document", async () => {
    render(<BaremWorkspace exam={{ ...exam, baremPdfPath: exam.examPdfPath }} />);
    expect(screen.queryByRole("button", { name: "Compară cu subiectul" })).toBeNull();
    expect(screen.getByRole("note")).toHaveTextContent("același PDF");
    expect(screen.getByRole("link", { name: "Subiect" })).toHaveAttribute("href", "/exam/test-exam");
    expect(await screen.findAllByTestId("barem-viewer")).toHaveLength(1);
  });

  it("does not intercept / in a score field, and lets a visitor enter the olympiad maximum", () => {
    render(<BaremWorkspace exam={platformExam} />);
    fireEvent.click(screen.getByRole("button", { name: "Punctaj manual" }));
    const score = screen.getByRole("spinbutton", { name: "Punctaj manual" });
    fireEvent.keyDown(score, { key: "/" });
    expect(score).toHaveFocus();
    fireEvent.change(score, { target: { value: "24" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Punctaj maxim" }), { target: { value: "21" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvează" }));
    expect(screen.getByRole("alert")).toBeVisible();
    expect(loadAttempts()).toEqual([]);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Punctaj maxim" }), { target: { value: "28" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvează" }));
    const savedScore = screen.getByRole("button", { name: "Punctaj manual 24 / 28" });
    expect(savedScore).toBeVisible();
    expect(savedScore).toHaveTextContent("24/28");
    expect(loadAttempts()).toMatchObject([{ source: "manual", score: 24, maxScore: 28 }]);
  });

  it("updates a signed-in student's existing manual score using the paper maximum", () => {
    activateProgressUser("user-1");
    recordManualAttempt({ examId: exam.id, score: 22, maxScore: 28, durationSec: 100, note: "Problema 3" });
    render(<BaremWorkspace exam={{ ...exam, category: "olympiad", maxScore: 28 }} />);
    fireEvent.click(screen.getByRole("button", { name: "Punctaj manual 22 / 28" }));
    const input = screen.getByRole("spinbutton", { name: "Punctaj manual" });
    expect(input).toHaveAttribute("max", "28");
    fireEvent.keyDown(input, { key: "/" });
    expect(screen.queryByLabelText("Întrebare despre barem")).toBeNull();
    fireEvent.change(input, { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvează" }));
    expect(loadAttempts()).toMatchObject([{ score: 20, maxScore: 28, durationSec: 100, note: "Problema 3" }]);
    expect(window.localStorage.getItem("iabacu:v2:attempts:user-1")).toContain('"score":20');
  });

  it("keeps a mismatched barem readable and blocks the assistant including its shortcut", async () => {
    const id = quarantineForTest("test-model", "Baremul este pentru simulare, iar subiectul este un model.");
    render(<BaremWorkspace exam={{ ...exam, id }} />);
    expect(screen.getByRole("note")).toHaveTextContent("Baremul este pentru simulare, iar subiectul este un model.");
    expect(await screen.findByTestId("barem-viewer")).toBeVisible();
    expect(screen.getByRole("link", { name: "Subiect" })).toHaveAttribute("href", `/exam/${id}`);
    expect(screen.queryByRole("button", { name: "Asistent barem" })).toBeNull();
    fireEvent.keyDown(window, { key: "/" });
    expect(screen.queryByLabelText("Întrebare despre barem")).toBeNull();
    expect(screen.getByRole("button", { name: "Punctaj manual" })).toBeEnabled();
  });

  it("links each subject citation to its page without losing the archive or learning context", async () => {
    const context = {
      from: "/matematica?year=2026&session=model",
      learningWorkspace: "d8482dc7-0155-4a41-81f7-c05007e60955",
      learningActivity: "0aefc023-8e57-454e-abd9-30a5f4618b4c",
    };
    writeWorkspace(exam.id, null, {
      chat: {
        updatedAt: new Date().toISOString(),
        messages: [{
          role: "assistant", content: "Detalii", isComplete: true,
          grounding: { subjectPages: [2, 4], baremPages: [1] },
        }],
      },
    });
    const subjectHref = `/exam/${exam.id}#${new URLSearchParams(context)}`;
    render(<BaremWorkspace exam={exam} subjectHref={subjectHref} />);
    toggleAssistant();
    for (const page of [2, 4]) {
      const link = screen.getByRole("link", { name: `Subiect p. ${page}` });
      expect(link).toHaveAttribute("href", `${subjectHref}&page=${page}`);
    }
    const viewer = await screen.findByTestId("barem-viewer");
    expect(JSON.parse(viewer.textContent!)).toMatchObject({
      examId: exam.id, documentId: "barem", documentSha256: exam.sha256.barem,
    });
    expect(screen.getByRole("heading", { name: "Matematică · Mate-Info" })).toBeVisible();
    expect(screen.getByText("Bac 2026 · Model")).toBeVisible();
  });

  it("returns from the mobile assistant to the cited passage without a second document switch", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const citations = [{ page: 2, texts: ["punctaj"] }];
    writeWorkspace(exam.id, null, {
      chat: {
        updatedAt: new Date().toISOString(),
        messages: [{
          role: "assistant", content: "Detalii", isComplete: true,
          grounding: { subjectPages: [], baremPages: [2], citations },
        }],
      },
    });
    render(<BaremWorkspace exam={exam} />);
    const barem = await screen.findByTestId("barem-viewer");
    expect(screen.queryByRole("button", { name: "Subiect" })).toBeNull();
    expect(screen.getByRole("link", { name: "Subiect" })).toBeVisible();
    toggleAssistant();
    fireEvent.click(screen.getByRole("button", { name: "Barem p. 2" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(barem).toBeVisible();
    expect(JSON.parse(barem.textContent!)).toMatchObject({ focusPage: 2, focusCitations: citations });
  });

  it("shows a live read-only countdown until the active exam timer expires", () => {
    vi.useFakeTimers();
    const snapshot = JSON.stringify({ elapsed: 55, wasRunning: true, leftAt: Date.now() - 2000 });
    window.localStorage.setItem(`exam-timer:${exam.id}`, snapshot);
    render(<BaremWorkspace exam={{ ...exam, durationMinutes: 1 }} />);
    expect(screen.getByRole("timer")).toHaveTextContent("00:00:03");
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole("timer")).toHaveTextContent("00:00:02");
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByRole("timer")).toBeNull();
    expect(window.localStorage.getItem(`exam-timer:${exam.id}`)).toBe(snapshot);
  });

  it("ignores paused clocks and other exams", () => {
    const timer = { elapsed: 12, wasRunning: false, leftAt: Date.now() };
    window.localStorage.setItem(`exam-timer:${exam.id}`, JSON.stringify(timer));
    window.localStorage.setItem("exam-timer:other", JSON.stringify({ ...timer, wasRunning: true }));
    render(<BaremWorkspace exam={exam} />);
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("lets the server adapt the response without exposing a mode control", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        void input;
        void init;
        return new Response(answerEvents("Încearcă să factorizezi."));
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<BaremWorkspace exam={exam} />);
    toggleAssistant();

    expect(screen.queryByLabelText("Tip răspuns")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Întrebare despre barem"), {
      target: { value: "Cum încep?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Trimite" }));

    await waitFor(() => {
      expect(screen.getByText("Încearcă să factorizezi.")).toBeInTheDocument();
    }, { timeout: 5000 });
    expect(screen.getAllByText("IAbacu").length).toBeGreaterThan(0);
    const body = JSON.parse(
      String((fetchMock.mock.calls[0]?.[1] as RequestInit | undefined)?.body),
    );
    expect(body).not.toHaveProperty("mode");
  });

  it("keeps a completed answer inside the bounded conversation pane", async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(answerEvents("Explicație completă."))),
    );
    render(<BaremWorkspace exam={exam} />);
    toggleAssistant();

    fireEvent.change(screen.getByLabelText("Întrebare despre barem"), {
      target: { value: "Explică exercițiul" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Trimite" }));

    await waitFor(() =>
      expect(screen.getByText("Explicație completă.")).toBeInTheDocument(),
    );
    expect(
      screen.getByRole("log", { name: "Conversație cu asistentul" }),
    ).toHaveClass("min-h-0", "flex-1", "overflow-y-auto", "overscroll-contain");
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("continues a streamed answer after leaving and returning to the page", async () => {
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    const stream = new ReadableStream<Uint8Array>({
      start(next) {
        controller = next;
        next.enqueue(new TextEncoder().encode(streamEvents(
          { type: "grounding", citations: [] },
          { type: "delta", text: "Prima parte. " },
        )));
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(stream)));
    const first = render(<BaremWorkspace exam={exam} />);
    toggleAssistant();

    fireEvent.change(screen.getByLabelText("Întrebare despre barem"), {
      target: { value: "Continuă răspunsul" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Trimite" }));
    await waitFor(() => expect(screen.getByText("Prima parte.")).toBeInTheDocument());
    first.unmount();

    render(<BaremWorkspace exam={exam} />);
    toggleAssistant();

    await waitFor(() =>
      expect(screen.getByText("Prima parte.")).toBeInTheDocument(),
    );
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    controller?.enqueue(new TextEncoder().encode(streamEvents(
      { type: "delta", text: "A doua parte." },
      { type: "done" },
    )));
    controller?.close();

    await waitFor(() =>
      expect(screen.getByText("Prima parte. A doua parte.")).toBeInTheDocument(),
    );
  });

  it("keeps an incomplete answer and retries from its question", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(streamEvents(
          { type: "grounding", citations: [] },
          { type: "delta", text: "Răspuns parțial." },
          { type: "error", error: "Răspunsul s-a întrerupt." },
        )),
      )
      .mockResolvedValueOnce(new Response(answerEvents("Răspuns complet.")));
    vi.stubGlobal("fetch", fetchMock);
    render(<BaremWorkspace exam={exam} />);
    toggleAssistant();

    fireEvent.change(screen.getByLabelText("Întrebare despre barem"), {
      target: { value: "Explică exercițiul" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Trimite" }));

    await waitFor(() => {
      expect(screen.getByText("Răspuns parțial.")).toBeInTheDocument();
      expect(screen.getByText("Răspuns incomplet")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "Copiază răspunsul" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Încearcă din nou" }));
    await waitFor(() => expect(screen.getByText("Răspuns complet.")).toBeInTheDocument());
    expect(screen.queryByText("Răspuns parțial.")).not.toBeInTheDocument();
    expect(JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body)).messages).toEqual([
      { role: "user", content: "Explică exercițiul" },
    ]);
  });

  it("shows a serialized provider error as an error instead of an answer", async () => {
    const serializedError = JSON.stringify({
      type: "error",
      error: "Răspunsul s-a întrerupt. Încearcă din nou.",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(answerEvents(serializedError), {
          headers: { "x-ai-request-id": requestId },
        }),
      ),
    );
    render(<BaremWorkspace exam={exam} />);
    toggleAssistant();

    fireEvent.change(screen.getByLabelText("Întrebare despre barem"), {
      target: { value: "Explică exercițiul" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Trimite" }));

    await waitFor(() =>
      expect(
        screen.getByText("Răspunsul s-a întrerupt. Încearcă din nou."),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText(serializedError)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Răspuns util" })).not.toBeInTheDocument();
  });

  it("shows one clear access state instead of an unusable composer", () => {
    aiAccessMock.mockReturnValue({
      isConfigured: true,
      isLoading: false,
      isLocked: true,
      isSignedIn: false,
    });

    render(<BaremWorkspace exam={exam} />);
    const compare = screen.getByRole("button", { name: "Compară cu subiectul" });
    fireEvent.click(compare);
    const divider = screen.getByRole("separator");
    toggleAssistant();

    expect(compare).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("separator")).toBe(divider);
    expect(screen.getByText("Acces necesar: questions")).toBeInTheDocument();
    expect(screen.queryByLabelText("Întrebare despre barem")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Trimite" })).not.toBeInTheDocument();
  });

  it("replaces the barem PDF with the platform result panel", () => {
    render(<BaremWorkspace exam={platformExam} />);

    expect(screen.queryByTestId("barem-viewer")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Compară cu subiectul" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: platformExam.sessionLabel })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Verifică rezultatul pe CyberEDU" })).toHaveAttribute(
      "href",
      platformExam.platform?.url,
    );
  });
});
