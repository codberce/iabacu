import { readFile } from "node:fs/promises";
import path from "node:path";
import { unstable_cache } from "next/cache";
import type { ExtractedExamContext } from "@/lib/grading";

const contextPrefix = "src/data/exam-text/";
const archiveContextPattern = /^archive\/archive-[a-z0-9-]+-(\d+)\.json$/;
const archiveContextCache = new Map<string, Promise<ExtractedExamContext>>();
const archiveContextRevalidationSeconds = 60 * 60 * 24 * 30;

async function extractRemotePdfText(url: string): Promise<string> {
  const response = await fetch(url, {
    next: { revalidate: archiveContextRevalidationSeconds },
  });
  if (!response.ok) {
    throw new Error(`PDF indisponibil (${response.status}).`);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  // PDF.js uses a fake worker in Node. Import it explicitly before the main
  // module so Next/Turbopack bundles the worker instead of leaving PDF.js to
  // resolve a relative worker chunk at runtime.
  await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({ data: bytes });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""))
        .join("")
        .trim();
      pages.push(text);
      page.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }

  if (!pages.some(Boolean)) return "";
  return pages
    .map((text, index) => index === 0 ? text : `\n\n--- page ${index + 1} ---\n\n${text}`)
    .join("");
}

async function loadArchiveContext(
  examId: string,
  archiveExamId: string,
): Promise<ExtractedExamContext> {
  const response = await fetch(
    `https://api.arhivabac.com/exams/${archiveExamId}`,
    { next: { revalidate: 60 * 60 * 24 } },
  );
  if (!response.ok) {
    throw new Error("Nu am putut încărca documentele acestui examen.");
  }

  const data = await response.json();
  const subjectUrl = data.exam?.pdfs?.find(
    (pdf: { pdfType: number; url?: string }) => pdf.pdfType === 0,
  )?.url;
  const baremUrl = data.exam?.pdfs?.find(
    (pdf: { pdfType: number; url?: string }) => pdf.pdfType === 1,
  )?.url;
  if (!subjectUrl || !baremUrl) {
    throw new Error("Subiectul sau baremul nu este disponibil.");
  }

  const [subjectText, baremText] = await Promise.all([
    extractRemotePdfText(subjectUrl),
    extractRemotePdfText(baremUrl),
  ]);
  if (!subjectText || !baremText) {
    throw new Error("Textul subiectului sau al baremului nu a putut fi extras.");
  }
  return { examId, subjectText, baremText };
}

const loadPersistentlyCachedArchiveContext = unstable_cache(
  loadArchiveContext,
  ["archive-ai-context-v2"],
  {
    revalidate: archiveContextRevalidationSeconds,
    tags: ["archive-ai-context"],
  },
);

export async function loadExamContext(
  contextPath: string,
): Promise<ExtractedExamContext> {
  if (!contextPath.startsWith(contextPrefix)) {
    throw new Error("Cale context invalidă.");
  }
  const relativePath = contextPath.slice(contextPrefix.length);
  if (relativePath.split("/").includes("..")) {
    throw new Error("Cale context invalidă.");
  }

  const archiveMatch = relativePath.match(archiveContextPattern);
  if (archiveMatch) {
    const examId = relativePath.slice("archive/".length, -".json".length);
    let context = archiveContextCache.get(examId);
    if (!context) {
      context = loadPersistentlyCachedArchiveContext(examId, archiveMatch[1]);
      archiveContextCache.set(examId, context);
      context.catch(() => archiveContextCache.delete(examId));
    }
    return context;
  }

  const absolutePath = path.join(
    process.cwd(),
    "src",
    "data",
    "exam-text",
    relativePath,
  );
  return JSON.parse(await readFile(absolutePath, "utf8"));
}
