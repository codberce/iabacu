// @vitest-environment node
import { quarantineForTest } from "@/test/quarantine";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearOfflinePacks, isExamSavedOffline, isOfflineStorageSupported, listOfflineExamIds,
  removeExamOffline, saveExamOffline, saveExamPackOffline,
} from "./offline-packs";

const origin = "https://www.iabacu.ro";
const exam = { id: "model", examPdfPath: "/exams/model.pdf", baremPdfPath: "/exams/barem.pdf" };
const externalPdf = "https://pub-assets.r2.dev/olympiad/pdf/test.pdf";

function browser() {
  const saved = new Map<string, Response>();
  const cache = {
    addAll: async (requests: Request[]) => {
      for (const request of requests) saved.set(new URL(request.url).pathname, new Response("reader"));
    },
    match: async (url: string) => saved.get(url)?.clone(),
    put: async (url: string, value: Response) => { saved.set(url, value); },
    delete: async (url: string) => saved.delete(url),
  };
  const caches = {
    open: vi.fn(async () => cache),
    delete: vi.fn(async () => saved.clear()),
  };
  const fetch = vi.fn(async (url: string) => url === "/pdfjs/assets.json" ? Response.json(["/pdfjs/pdf.min.mjs"]) : new Response("public", {
    headers: { "content-type": url.endsWith(".pdf") ? "application/pdf" : "text/html; charset=utf-8" },
  }));
  const register = vi.fn();
  vi.stubGlobal("window", { location: { origin }, caches });
  vi.stubGlobal("navigator", { serviceWorker: { register } });
  vi.stubGlobal("fetch", fetch);
  return { saved, caches, fetch, register };
}

afterEach(() => vi.unstubAllGlobals());

describe("offline packs", () => {
  it("is safe during SSR or when browser storage is blocked", async () => {
    expect(isOfflineStorageSupported()).toBe(false);
    expect(await listOfflineExamIds()).toEqual([]);
    await expect(saveExamOffline(exam)).rejects.toThrow();
    await clearOfflinePacks();
  });

  it("registers on demand, saves the standalone reader and both PDFs without credentials and deletes only this cache", async () => {
    const { fetch, register, caches, saved } = browser();
    expect(await isExamSavedOffline(exam.id)).toBe(false);
    expect(register).not.toHaveBeenCalled();
    await saveExamOffline(exam);
    expect(register).toHaveBeenCalledWith("/sw.js");
    expect(caches.open).toHaveBeenCalledWith("iabacu-offline-v1");
    expect(await isExamSavedOffline(exam.id)).toBe(true);
    expect(saved.has("/offline.html")).toBe(true);
    expect(saved.has("/pdfjs/pdf.min.mjs")).toBe(true);
    expect(saved.has(origin + "/exam/model")).toBe(false);
    for (const path of [exam.examPdfPath, exam.baremPdfPath]) {
      expect(saved.has(origin + path)).toBe(true);
      expect(fetch).toHaveBeenCalledWith(origin + path, expect.objectContaining({ credentials: "omit", redirect: "error" }));
    }
    await saveExamOffline(exam);
    expect(fetch).toHaveBeenCalledTimes(3);
    await clearOfflinePacks();
    expect(caches.delete).toHaveBeenCalledWith("iabacu-offline-v1");
    expect(await listOfflineExamIds()).toEqual([]);
  });

  it("reports progress, deduplicates shared PDFs and preserves other exams on removal", async () => {
    const { saved, fetch } = browser();
    const second = { ...exam, id: "other", examPdfPath: externalPdf };
    const progress = vi.fn();
    await saveExamPackOffline("models", [exam, second, exam], progress);
    expect(progress.mock.calls).toEqual([[1, 2], [2, 2]]);
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(await listOfflineExamIds()).toEqual(["model", "other"]);
    await removeExamOffline(exam.id);
    expect(await listOfflineExamIds()).toEqual(["other"]);
    expect(saved.has(origin + exam.examPdfPath)).toBe(false);
    expect(saved.has(origin + exam.baremPdfPath)).toBe(true);
    expect(saved.has(externalPdf)).toBe(true);
  });

  it("rolls back a failed download without discarding previously saved exams", async () => {
    const { saved, fetch } = browser();
    await saveExamOffline(exam);
    const before = [...saved.keys()];
    fetch.mockResolvedValueOnce(new Response("public", { headers: { "Content-Type": "application/pdf" } }))
      .mockResolvedValueOnce(new Response("session", { headers: { "Content-Type": "text/html", "Cache-Control": "private" } }));
    await expect(saveExamOffline({ ...exam, id: "other", examPdfPath: "/exams/b.pdf", baremPdfPath: "/exams/c.pdf" })).rejects.toThrow();
    expect([...saved.keys()]).toEqual(before);
    expect(await listOfflineExamIds()).toEqual(["model"]);
  });

  it("never bundles a quarantined rubric with a paper", async () => {
    const { register } = browser();
    await expect(saveExamOffline({ ...exam, id: quarantineForTest() })).rejects.toThrow();
    expect(register).not.toHaveBeenCalled();
  });

  it("serializes concurrent saves and removes superseded URLs without deleting shared files", async () => {
    const { saved } = browser();
    await Promise.all([
      saveExamOffline(exam),
      saveExamOffline({ ...exam, id: "other", examPdfPath: externalPdf }),
    ]);
    expect(await listOfflineExamIds()).toEqual(["model", "other"]);
    await saveExamOffline({ ...exam, examPdfPath: "/exams/corrected.pdf" });
    expect(saved.has(origin + exam.examPdfPath)).toBe(false);
    expect(saved.has(origin + "/exams/corrected.pdf")).toBe(true);
    expect(saved.has(origin + exam.baremPdfPath)).toBe(true);
  });

  it.each([
    "/api/archive-pdf/123/subject.pdf", "/invata-private/work.pdf", "/exams/../api/private.pdf",
    "/exams/file.pdf?session=abc", "blob:https://www.iabacu.ro/a", "https://clerk.iabacu.ro/exams/a.pdf",
    "https://store.private.blob.vercel-storage.com/exams/test.pdf", "https://external.test/exams/test.pdf",
  ])("rejects %s before registering or fetching any part of the pack", async (examPdfPath) => {
    const { fetch, register } = browser();
    await expect(saveExamPackOffline("mixed", [exam, { ...exam, id: "bad", examPdfPath }])).rejects.toThrow();
    expect(register).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});

function worker() {
  const handlers = new Map<string, (event: object) => void>();
  const caches = {
    match: vi.fn().mockResolvedValue(undefined),
    keys: vi.fn().mockResolvedValue(["other-cache", "iabacu-offline-v0", "iabacu-offline-v1"]),
    delete: vi.fn(),
  };
  const fetch = vi.fn().mockResolvedValue("network");
  const self = {
    clients: { claim: vi.fn() }, location: { origin },
    addEventListener: handlers.set.bind(handlers),
  };
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, URL, caches, fetch });
  const request = (path: string, init?: RequestInit) => {
    const respondWith = vi.fn();
    handlers.get("fetch")!({ request: new Request(new URL(path, origin), init), respondWith });
    return respondWith.mock.calls[0]?.[0];
  };
  return { handlers, caches, fetch, request };
}

describe("offline service worker", () => {
  it("bypasses every private, unrelated, RSC or non-GET request before consulting Cache Storage", () => {
    const { request, caches, fetch } = worker();
    for (const url of [
      "/api/v1/archive", "/api/archive-pdf/1/subject.pdf", "/invata", "/invata/abc", "/invata-test",
      "/exam/test?learningWorkspace=private", "/__clerk", "blob:https://www.iabacu.ro/abc",
      "https://img.clerk.com/exams/a.pdf", "https://clerk.iabacu.ro/exams/a.pdf",
      "https://a.clerk.accounts.dev/exams/a.pdf", "https://store.private.blob.vercel-storage.com/exams/a.pdf",
      "/__iabacu_offline_manifest__", "/other", "https://example.test/exam/test",
    ]) expect(request(url)).toBeUndefined();
    expect(request("/exam/test", { method: "POST" })).toBeUndefined();
    expect(request("/exam/test", { headers: { RSC: "1" } })).toBeUndefined();
    expect(request("/exam/test", { headers: { authorization: "Bearer secret" } })).toBeUndefined();
    expect(caches.match).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("only reads the dedicated cache, falls back without saving and cleans old versions", async () => {
    const { request, handlers, caches, fetch } = worker();
    for (const url of ["/exam/model", "/exam/model/barem", "/exams/model.pdf", externalPdf]) {
      caches.match.mockResolvedValueOnce("saved");
      expect(await request(url)).toBe("saved");
      expect(caches.match).toHaveBeenLastCalledWith(expect.any(Request), { cacheName: "iabacu-offline-v1" });
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(await request("/exam/unsaved")).toBe("network");
    const waitUntil = vi.fn();
    handlers.get("activate")!({ waitUntil });
    await waitUntil.mock.calls[0][0];
    expect(caches.delete.mock.calls).toEqual([["iabacu-offline-v0"]]);
  });
});
