import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as offline from "@/lib/offline-packs";
import { OfflinePackControl } from "./offline-pack-control";

vi.mock("@/lib/offline-packs", async (importOriginal) => ({
  ...await importOriginal<typeof offline>(),
  isOfflineStorageSupported: vi.fn(),
  listOfflineExamIds: vi.fn(),
  saveExamOffline: vi.fn(),
  removeExamOffline: vi.fn(),
  saveExamPackOffline: vi.fn(),
}));

const exam = { id: "model", examPdfPath: "/exams/model.pdf", baremPdfPath: "/exams/barem.pdf" };

beforeEach(() => {
  vi.mocked(offline.isOfflineStorageSupported).mockReturnValue(true);
  vi.mocked(offline.listOfflineExamIds).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("stays hidden without storage", () => {
  vi.mocked(offline.isOfflineStorageSupported).mockReturnValue(false);
  render(<OfflinePackControl exam={exam} />);
  expect(screen.queryByRole("button")).toBeNull();
  expect(offline.listOfflineExamIds).not.toHaveBeenCalled();
});

it("waits for opt-in, then reflects individual saves and removal", async () => {
  render(<OfflinePackControl exam={exam} />);
  const button = await screen.findByRole("button", { name: "Salvează offline" });
  expect(offline.saveExamOffline).not.toHaveBeenCalled();
  vi.mocked(offline.listOfflineExamIds).mockResolvedValueOnce([exam.id]);
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole("button", { name: "Salvat offline · Șterge" }));
  expect(offline.saveExamOffline).toHaveBeenCalledWith(exam);
  expect(offline.removeExamOffline).toHaveBeenCalledWith(exam.id);
  expect(await screen.findByText("Salvează offline")).toBeEnabled();
});

it("shows a single pack action and disables it once all exams are saved", async () => {
  const exams = [exam, { ...exam, id: "other" }];
  render(<OfflinePackControl packId="models" exams={exams} />);
  const button = await screen.findByRole("button", { name: "Salvează pachetul offline" });
  vi.mocked(offline.listOfflineExamIds).mockResolvedValueOnce(["model", "other"]);
  fireEvent.click(button);
  expect(offline.saveExamPackOffline).toHaveBeenCalledWith("models", exams, expect.any(Function));
  expect(await screen.findByText("Pachet salvat offline")).toBeDisabled();
});

it("permits retry after an error and hides unsupported papers", async () => {
  vi.mocked(offline.saveExamOffline).mockRejectedValueOnce(new Error("quota"));
  const view = render(<OfflinePackControl exam={exam} />);
  fireEvent.click(await screen.findByRole("button"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByText("Salvează offline")).toBeEnabled();
  view.rerender(<OfflinePackControl exam={{ ...exam, examPdfPath: "/api/private.pdf" }} />);
  expect(screen.queryByRole("button")).toBeNull();
});
