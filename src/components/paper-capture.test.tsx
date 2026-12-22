import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteWorkDraft, loadWorkDraft, saveWorkDraft, type WorkDraft } from "@/lib/work-draft-store";
import { PaperCapture, usePaperCapture } from "./paper-capture";

vi.mock("@/lib/work-draft-store", () => ({
  loadWorkDraft: vi.fn(),
  saveWorkDraft: vi.fn(),
  deleteWorkDraft: vi.fn(),
}));

function Paper({ draftKey, maxFiles = 3 }: { draftKey?: string; maxFiles?: number }) {
  const capture = usePaperCapture({ draftKey, maxFiles });
  return (
    <>
      <PaperCapture capture={capture} />
      <button onClick={() => capture.openPhoto(2)}>Poza 2</button>
      <button disabled={capture.inspecting || capture.hasErrors}>Trimite</button>
      <output>{capture.files.map((file) => file.name).join(",")}</output>
    </>
  );
}

function file(name: string) {
  return new File(["work"], name, { type: "image/jpeg" });
}

function upload(...names: string[]) {
  const input = document.querySelector<HTMLInputElement>("input[multiple]")!;
  fireEvent.change(input, { target: { files: names.map(file) } });
}

function button(name: string) {
  return screen.getByRole("button", { name });
}

function draft(...names: string[]): WorkDraft {
  return {
    version: 1, examId: "student:exam", updatedAt: "", expiresAt: "",
    pages: names.map((name, index) => ({
      name, id: String(index), type: "image/jpeg", blob: file(name), rotation: 0, createdAt: "",
    })),
  };
}

function mockCamera() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(1600);
  vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(2200);
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
    callback(new Blob(["shot"], { type: "image/jpeg" }));
  });
  return { stop, getUserMedia, drawImage };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadWorkDraft).mockResolvedValue(null);
  vi.stubGlobal("Image", class {
    naturalWidth = 1400;
    naturalHeight = 1900;
    onload?: () => void;
    onerror?: () => void;
    set src(url: string) {
      if (url.endsWith("small.jpg")) this.naturalWidth = this.naturalHeight = 600;
      queueMicrotask(() => url.endsWith("broken.jpg") ? this.onerror?.() : this.onload?.());
    }
  });
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = vi.fn((blob: Blob) => `blob:${(blob as File).name}`);
    static revokeObjectURL = vi.fn();
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("PaperCapture", () => {
  it("appends more gallery selections up to the limit and reorders, removes and replaces only the requested page", async () => {
    render(<Paper />);
    upload("a.jpg", "b.jpg");
    upload("c.jpg", "d.jpg");
    expect(screen.getByText("Ai selectat 4 poze. Am păstrat primele 3.")).toBeVisible();
    expect(screen.getByText("a.jpg,b.jpg,c.jpg")).toBeInTheDocument();
    fireEvent.click(button("Mută c.jpg mai sus"));
    expect(screen.getByText("a.jpg,c.jpg,b.jpg")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Refă pagina 2"), { target: { files: [file("new.jpg")] } });
    expect(screen.getByText("a.jpg,new.jpg,b.jpg")).toBeInTheDocument();
    fireEvent.click(button("Șterge a.jpg"));
    upload("extra.jpg");
    expect(screen.getByText("new.jpg,b.jpg,extra.jpg")).toBeInTheDocument();
    await waitFor(() => expect(button("Trimite")).toBeEnabled());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:a.jpg");
  });

  it("opens uncropped thumbnails and external evidence in the same modal and restores the trigger on Escape", async () => {
    render(<Paper />);
    upload("first.jpg", "second.jpg");
    const trigger = button("Deschide poza 1");
    expect(within(trigger).getByRole("img")).toHaveClass("object-contain");
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Poza 1" });
    const close = button("Închide poza");
    expect(close).toHaveFocus();
    expect(within(dialog).getByRole("img")).toHaveClass("object-contain");
    expect(within(dialog).getByRole("img")).toHaveAttribute("src", "blob:first.jpg");
    fireEvent.keyDown(close, { key: "Tab" });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
    const evidence = button("Poza 2");
    evidence.focus();
    fireEvent.click(evidence);
    expect(within(screen.getByRole("dialog", { name: "Poza 2" })).getByRole("img")).toHaveAttribute("src", "blob:second.jpg");
    fireEvent.click(button("Închide poza"));
    expect(evidence).toHaveFocus();
    await waitFor(() => expect(button("Trimite")).toBeEnabled());
  });

  it("puts warnings on the relevant page and blocks only error-level images", async () => {
    render(<Paper />);
    upload("clear.jpg", "small.jpg");
    const row = button("Deschide poza 2").closest("li")!;
    expect(await within(row).findByText(/Rezoluție mică/)).toBeVisible();
    expect(button("Trimite")).toBeEnabled();
    upload("broken.jpg");
    expect(await screen.findByText(/Imaginea nu poate fi citită/)).toBeVisible();
    expect(button("Trimite")).toBeDisabled();
    fireEvent.click(button("Șterge broken.jpg"));
    expect(button("Trimite")).toBeEnabled();
  });

  it("traps camera focus, discards unconfirmed frames, then appends to gallery pages and ends the stream on Escape", async () => {
    const { stop, drawImage } = mockCamera();
    render(<Paper />);
    upload("first.jpg");
    const trigger = button("Fă o poză nouă acum");
    trigger.focus();
    fireEvent.click(trigger);
    const close = button("Închide camera");
    expect(close).toHaveFocus();
    const shutter = button("Captează poza");
    await waitFor(() => expect(shutter).toBeEnabled());
    fireEvent.keyDown(shutter, { key: "Tab" });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(shutter).toHaveFocus();
    fireEvent.click(shutter);
    expect(drawImage).toHaveBeenCalledWith(expect.any(HTMLVideoElement), 0, 0, 1600, 2200);
    expect(screen.getByRole("img", { name: "Poza capturată" })).toHaveClass("object-contain");
    expect(button("Folosește poza")).toHaveFocus();
    fireEvent.click(button("Refă poza"));
    expect(screen.queryByRole("img", { name: "Poza capturată" })).toBeNull();
    expect(screen.getByText("first.jpg")).toBeInTheDocument();
    fireEvent.click(button("Captează poza"));
    fireEvent.click(button("Folosește poza"));
    expect(screen.getByText(/^first\.jpg,pagina-\d+\.jpg$/)).toBeInTheDocument();
    fireEvent.click(button("Captează poza"));
    fireEvent.keyDown(button("Folosește poza"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(stop).toHaveBeenCalledOnce();
    expect(trigger).toHaveFocus();
    upload("last.jpg");
    expect(screen.getByText(/^first\.jpg,pagina-\d+\.jpg,last\.jpg$/)).toBeInTheDocument();
    await waitFor(() => expect(button("Trimite")).toBeEnabled());
  });

  it("can retake the middle page by camera even at the limit", async () => {
    const { stop } = mockCamera();
    render(<Paper />);
    upload("a.jpg", "b.jpg", "c.jpg");
    button("Refă pagina 2").focus();
    fireEvent.click(button("Refă pagina 2"));
    await waitFor(() => expect(button("Captează poza")).toBeEnabled());
    fireEvent.click(button("Captează poza"));
    expect(screen.getByText("a.jpg,b.jpg,c.jpg")).toBeInTheDocument();
    fireEvent.click(button("Folosește poza"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button("Refă pagina 2")).toHaveFocus();
    expect(screen.getByText(/^a\.jpg,pagina-\d+\.jpg,c\.jpg$/)).toBeInTheDocument();
    expect(stop).toHaveBeenCalledOnce();
    await waitFor(() => expect(button("Trimite")).toBeEnabled());
  });

  it("allows gallery replacement after camera denial and checks the new photo again", async () => {
    const { getUserMedia } = mockCamera();
    getUserMedia.mockRejectedValue(new DOMException("", "NotAllowedError"));
    render(<Paper maxFiles={2} />);
    upload("a.jpg", "b.jpg");
    await waitFor(() => expect(button("Trimite")).toBeEnabled());
    fireEvent.click(button("Refă pagina 2"));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByRole("button", { name: "Alege din galerie" })).toBeVisible();
    fireEvent.change(dialog.querySelector("input")!, { target: { files: [file("broken.jpg")] } });
    expect(screen.getByText("a.jpg,broken.jpg")).toBeInTheDocument();
    expect(await screen.findByText(/Imaginea nu poate fi citită/)).toBeVisible();
    expect(button("Trimite")).toBeDisabled();
  });

  it("stops a late camera stream if the dialog was dismissed while permission was pending", async () => {
    const { getUserMedia, stop } = mockCamera();
    const pending = Promise.withResolvers<MediaStream>();
    getUserMedia.mockReturnValue(pending.promise);
    render(<Paper />);
    fireEvent.click(button("Fă o poză acum"));
    fireEvent.keyDown(button("Închide camera"), { key: "Escape" });
    await act(async () => pending.resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream));
    expect(stop).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("restores an ordered draft without saving an empty paper, saves edits, and deletes the final page", async () => {
    vi.mocked(loadWorkDraft).mockResolvedValue(draft("z.jpg", "a.jpg"));
    render(<Paper draftKey="student:exam" />);
    expect(await screen.findByText("z.jpg,a.jpg")).toBeInTheDocument();
    expect(loadWorkDraft).toHaveBeenCalledWith("student:exam");
    expect(saveWorkDraft).not.toHaveBeenCalled();
    expect(deleteWorkDraft).not.toHaveBeenCalled();
    fireEvent.click(button("Mută z.jpg mai jos"));
    await waitFor(() => expect(saveWorkDraft).toHaveBeenCalledWith("student:exam", [
      expect.objectContaining({ name: "a.jpg", blob: expect.any(File) }),
      expect.objectContaining({ name: "z.jpg" }),
    ]));
    fireEvent.click(button("Șterge z.jpg"));
    fireEvent.click(button("Șterge a.jpg"));
    await waitFor(() => expect(deleteWorkDraft).toHaveBeenCalledWith("student:exam"));
  });

  it("ignores stale restores after edits and does not share photos between draft keys", async () => {
    const pending = Promise.withResolvers<WorkDraft | null>();
    vi.mocked(loadWorkDraft).mockReturnValueOnce(pending.promise);
    const view = render(<Paper draftKey="student:exam" />);
    await waitFor(() => expect(loadWorkDraft).toHaveBeenCalledOnce());
    upload("fresh.jpg");
    await act(async () => pending.resolve(draft("stale.jpg")));
    expect(screen.getByText("fresh.jpg")).toBeInTheDocument();
    view.rerender(<Paper draftKey="other:exam" />);
    expect(screen.queryByRole("img")).toBeNull();
    await waitFor(() => expect(loadWorkDraft).toHaveBeenLastCalledWith("other:exam"));
    expect(saveWorkDraft).toHaveBeenCalledOnce();
  });

  it("keeps taking pages when private storage rejects both reads and writes", async () => {
    vi.mocked(loadWorkDraft).mockRejectedValue(new Error("blocked"));
    vi.mocked(saveWorkDraft).mockRejectedValue(new Error("quota"));
    render(<Paper draftKey="student:exam" />);
    await waitFor(() => expect(loadWorkDraft).toHaveBeenCalledOnce());
    upload("first.jpg");
    await waitFor(() => expect(saveWorkDraft).toHaveBeenCalledOnce());
    upload("next.jpg");
    await waitFor(() => expect(button("Trimite")).toBeEnabled());
    expect(screen.getByText("first.jpg,next.jpg")).toBeInTheDocument();
  });
});
