import { getRubricMismatchReason } from "@/lib/document-integrity";
import type { Exam } from "@/lib/schemas";

export type OfflineExam = Pick<Exam, "id" | "examPdfPath" | "baremPdfPath" | "platform">;

const CACHE = "iabacu-offline-v1";
const MANIFEST = "/__iabacu_offline_manifest__";
type Entry = { urls: string[]; packIds: string[] };
type Manifest = Map<string, Entry>;

export function isOfflineStorageSupported(): boolean {
  try {
    return typeof window !== "undefined" && !!window.caches?.open && !!navigator.serviceWorker?.register;
  } catch {
    return false;
  }
}

// The worker implements the same public path allowlist. Resolve before checking
// paths so an absolute URL or a normalized ".." cannot bypass the boundary.
function publicPdf(path: string) {
  const url = new URL(path, window.location.origin);
  if (url.search || url.hash || url.username || url.password ||
      /(^|\.)(clerk\.|clerk[^.]*\.com$|blob\.)/i.test(url.hostname) ||
      !/^\/(?:exams|archive|bac\/pdf|olympiad\/pdf|olimpiade|olimpiada-matematica)\/[\w./-]+\.pdf$/.test(url.pathname)) {
    throw new Error("Document indisponibil offline.");
  }
  if (url.origin !== window.location.origin) {
    const bases = [
      process.env.NEXT_PUBLIC_R2_BASE_URL,
      process.env.NEXT_PUBLIC_BAC_R2_PUBLIC_URL,
      process.env.NEXT_PUBLIC_OLYMPIAD_R2_PUBLIC_URL,
      process.env.NEXT_PUBLIC_BAC_ASSET_BASE_URL,
    ];
    const configured = bases.some((base) => base && URL.canParse(base) && new URL(base).origin === url.origin);
    if (url.protocol !== "https:" || !(configured || url.hostname.endsWith(".r2.dev"))) {
      throw new Error("Sursă indisponibilă offline.");
    }
  }
  return url.href;
}

function examUrls(exam: OfflineExam) {
  if (!/^[\w-]+$/.test(exam.id) || exam.platform || getRubricMismatchReason(exam.id)) throw new Error("Probă indisponibilă offline.");
  return [...new Set([publicPdf(exam.examPdfPath), publicPdf(exam.baremPdfPath)])];
}

export function canSaveExamOffline(exam: OfflineExam) {
  try {
    examUrls(exam);
    return true;
  } catch {
    return false;
  }
}

// Keep the manifest in the same Cache Storage bucket as the documents, so
// clearing site data cannot leave stale saved flags in a different store.
async function readManifest(cache: Cache): Promise<Manifest> {
  const response = await cache.match(MANIFEST);
  return new Map(response ? await response.json() : []);
}

async function writeManifest(cache: Cache, manifest: Manifest) {
  await cache.put(MANIFEST, Response.json([...manifest]));
}

async function removeUnused(cache: Cache, manifest: Manifest, urls: string[]) {
  const retained = new Set([...manifest.values()].flatMap((item) => item.urls));
  await Promise.all(urls.filter((url) => !retained.has(url)).map((url) => cache.delete(url)));
}

// Serialize manifest changes across tabs when Web Locks are available.
let pending = Promise.resolve();
function update(operation: () => Promise<void>) {
  if (navigator.locks) return navigator.locks.request(CACHE, operation);
  const result = pending.then(operation);
  pending = result.catch(() => {});
  return result;
}

async function save(exams: readonly OfflineExam[], packId?: string, onProgress?: (done: number, total: number) => void) {
  if (!isOfflineStorageSupported()) throw new Error("Stocarea offline nu este disponibilă.");
  const entries = new Map(exams.map((exam) => [exam.id, examUrls(exam)]));
  if (!entries.size) return;
  await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  await update(async () => {
    const cache = await window.caches.open(CACHE);
    // A Next.js HTML response alone cannot start offline. Cache the standalone
    // reader and its entire runtime atomically before declaring any exam saved.
    if (!await cache.match("/offline.html")) {
      const response = await fetch("/pdfjs/assets.json", { credentials: "omit", redirect: "error" });
      if (!response.ok) throw new Error("Cititorul offline nu este disponibil.");
      const files: string[] = await response.json();
      if (!files.every((path) => /^\/pdfjs\/(?:standard_fonts\/)?[\w.-]+\.(mjs|ttf|pfb)$/.test(path))) {
        throw new Error("Fișiere nevalide pentru cititorul offline.");
      }
      await cache.addAll(["/offline.html", "/offline.mjs", ...files].map((path) =>
        new Request(new URL(path, window.location.origin), { credentials: "omit", redirect: "error" })));
    }
    const manifest = await readManifest(cache);
    let done = 0;
    for (const [id, urls] of entries) {
      const previous = manifest.get(id);
      const added: string[] = [];
      try {
        for (const url of urls) {
          if (await cache.match(url)) continue;
          const response = await fetch(url, { credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
          if (response.status !== 200 || response.redirected ||
              response.headers.get("content-type")?.split(";")[0] !== "application/pdf" ||
              /private|no-store/i.test(response.headers.get("cache-control") ?? "")) {
            throw new Error("Documentul nu a putut fi salvat.");
          }
          await cache.put(url, response);
          added.push(url);
        }
        const packIds = new Set(previous?.packIds);
        if (packId) packIds.add(packId);
        manifest.set(id, { urls, packIds: [...packIds] });
        await writeManifest(cache, manifest);
      } catch (error) {
        // A failed download or quota error must not strand half a new exam.
        await Promise.all(added.map((url) => cache.delete(url)));
        throw error;
      }
      if (previous) await removeUnused(cache, manifest, previous.urls);
      onProgress?.(++done, entries.size);
    }
  });
}

export function saveExamOffline(exam: OfflineExam) {
  return save([exam]);
}

export function saveExamPackOffline(
  packId: string,
  exams: readonly OfflineExam[],
  onProgress?: (done: number, total: number) => void,
) {
  return save(exams, packId, onProgress);
}

export async function listOfflineExamIds(): Promise<string[]> {
  if (!isOfflineStorageSupported()) return [];
  const cache = await window.caches.open(CACHE);
  // A legacy pack may contain stale Next.js HTML and no reader. Let the
  // student refresh it in place, reusing any PDFs already in the cache.
  if (!await cache.match("/offline.html")) return [];
  return [...(await readManifest(cache)).keys()];
}

export async function isExamSavedOffline(examId: string) {
  return (await listOfflineExamIds()).includes(examId);
}

export async function removeExamOffline(examId: string) {
  if (!isOfflineStorageSupported()) return;
  await update(async () => {
    const cache = await window.caches.open(CACHE);
    const manifest = await readManifest(cache);
    const entry = manifest.get(examId);
    if (!entry) return;
    manifest.delete(examId);
    await writeManifest(cache, manifest);
    await removeUnused(cache, manifest, entry.urls);
  });
}

export async function clearOfflinePacks() {
  if (!isOfflineStorageSupported()) return;
  await update(async () => { await window.caches.delete(CACHE); });
}
