"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Camera, RotateCcw, Upload, X } from "lucide-react";
import { CameraCapture, CaptureDialog, LocalPhoto, supportsCameraCapture } from "@/components/camera-capture";
import { deleteWorkDraft, loadWorkDraft, saveWorkDraft } from "@/lib/work-draft-store";
import { workImageQualityIssues, type WorkImageQualityIssue } from "@/lib/work-image-quality";

type Page = { id: string; file: File };
type Paper = { key?: string; pages: Page[]; edited: boolean };
type Photo = { file: File; number: number };

function newPage(file: File): Page {
  return { id: crypto.randomUUID(), file };
}

// Keep the paper outside the collapsible panel, even if IndexedDB is disabled.
export function usePaperCapture({ draftKey, maxFiles, onEdit }: {
  draftKey?: string;
  maxFiles: number;
  onEdit?: () => void;
}) {
  const [paper, setPaper] = useState<Paper>({ key: draftKey, pages: [], edited: false });
  const [checks, setChecks] = useState(() => new Map<Page, WorkImageQualityIssue[]>());
  const [notice, setNotice] = useState("");
  const [photo, setPhoto] = useState<Photo>();
  const writes = useRef(Promise.resolve());
  if (paper.key !== draftKey) {
    setPaper({ key: draftKey, pages: [], edited: false });
    setChecks(new Map());
    setPhoto(undefined);
    setNotice("");
  }

  useEffect(() => {
    if (!draftKey) return;
    let cancelled = false;
    async function restore(key: string) {
      try {
        await writes.current;
        const draft = await loadWorkDraft(key);
        if (!draft || cancelled || draft.examId !== key) return;
        const pages = draft.pages.slice(0, maxFiles).map(({ id, blob, name, type }) => ({
          id, file: new File([blob], name, { type }),
        }));
        // A stale read must never replace a new selection.
        setPaper((current) => current.edited ? current : { key: draftKey, pages, edited: false });
      } catch {
        // Private browsing may disable local drafts.
      }
    }
    void restore(draftKey);
    return () => { cancelled = true; };
  }, [draftKey, maxFiles]);

  useEffect(() => {
    const { key, pages, edited } = paper;
    if (!key || !edited) return;
    // Serialize writes so a slow save cannot undo a later removal or reorder.
    writes.current = writes.current.then(async () => {
      if (!pages.length) await deleteWorkDraft(key);
      else await saveWorkDraft(key, pages.map(({ file, id }) => ({
        id, name: file.name, type: file.type, blob: file, rotation: 0,
        createdAt: new Date(file.lastModified).toISOString(),
      })));
    }).catch(() => { /* Keep the editable in-memory paper on quota errors. */ });
  }, [paper]);

  const { pages } = paper;
  const files = pages.map(({ file }) => file);
  const inspected = useCallback((page: Page, issues: WorkImageQualityIssue[]) => {
    setChecks((current) => new Map(current).set(page, issues));
  }, []);

  function edit(next: Page[], message = "") {
    onEdit?.();
    setNotice(message);
    setChecks((current) => new Map([...current].filter(([page]) => next.includes(page))));
    setPaper({ key: draftKey, pages: next, edited: true });
  }

  function add(incoming: File[], replace?: number) {
    if (!incoming.length) return;
    if (replace != null) {
      edit(pages.map((page, index) => index === replace ? { ...page, file: incoming[0] } : page));
      return;
    }
    const accepted = incoming.slice(0, Math.max(0, maxFiles - pages.length));
    const total = pages.length + incoming.length;
    edit([...pages, ...accepted.map(newPage)], total > maxFiles
      ? `Ai selectat ${total} poze. Am păstrat primele ${maxFiles}.` : "");
  }

  function move(index: number, direction: -1 | 1) {
    const next = [...pages];
    const target = index + direction;
    if (!next[target]) return;
    [next[index], next[target]] = [next[target], next[index]];
    edit(next);
  }

  function openPhoto(number: number, source = files) {
    const file = source[number - 1];
    if (file) setPhoto({ file, number });
  }

  return {
    pages, files, checks, inspected, notice, maxFiles, add, move, photo, openPhoto,
    closePhoto: () => setPhoto(undefined),
    remove: (index: number) => edit(pages.filter((_, position) => position !== index)),
    inspecting: pages.some((page) => !checks.has(page)),
    hasErrors: pages.some((page) => checks.get(page)?.some((issue) => issue.severity === "error")),
  };
}

type Capture = ReturnType<typeof usePaperCapture>;

function PageQuality({ page, issues, inspected }: {
  page: Page;
  issues?: WorkImageQualityIssue[];
  inspected: Capture["inspected"];
}) {
  useEffect(() => {
    if (issues) return;
    const { file } = page;
    const url = URL.createObjectURL(file);
    const image = new Image();
    const check = (width: number, height: number) => inspected(page, workImageQualityIssues({
      width, height, mimeType: file.type, sizeBytes: file.size,
    }));
    image.onload = () => check(image.naturalWidth, image.naturalHeight);
    image.onerror = () => check(0, 0);
    image.src = url;
    return () => {
      image.onload = image.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [page, issues, inspected]);

  return (
    <div aria-live="polite" className="space-y-1 text-xs leading-5">
      {!issues && <p className="text-zinc-500">Verificăm poza…</p>}
      {issues?.map((issue) => (
        <p key={issue.code} className={issue.severity === "error" ? "text-red-800" : "text-amber-800"}>
          {issue.message}
        </p>
      ))}
    </div>
  );
}

export function PhotoLightbox({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const label = `Poza ${photo.number}`;
  return (
    <CaptureDialog label={label} title={label} closeLabel="Închide poza" onClose={onClose}>
      <div className="min-h-0 flex-1 pb-3">
        <LocalPhoto file={photo.file} alt={label} />
      </div>
    </CaptureDialog>
  );
}

const accept = "image/jpeg,image/png,image/webp";
const actionClass = "grid min-h-10 place-items-center rounded-lg text-zinc-700 hover:bg-zinc-100 disabled:opacity-30";
const uploadClass = "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-zinc-200 px-3 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 focus-within:outline-2 focus-within:outline-emerald-700";

export function PaperCapture({ capture, platform = false, analyzedLabel }: {
  capture: Capture;
  platform?: boolean;
  analyzedLabel?: string;
}) {
  const { pages, maxFiles, add, move, remove, notice, photo, openPhoto, closePhoto } = capture;
  const [camera, setCamera] = useState<{ replace?: number }>();
  const cameraSupported = supportsCameraCapture();
  const full = pages.length >= maxFiles;
  const uploadLabel = pages.length ? "Adaugă poze" : platform
    ? "Încarcă rezultatul de pe platformă" : "Încarcă paginile lucrării";

  const editor = (
    <div className="space-y-3">
      {!full && (
        <div className="grid gap-2">
          <label className={uploadClass}>
            <Upload className="size-4" aria-hidden="true" />
            {uploadLabel}
            <input type="file" accept={accept} multiple className="sr-only"
              onChange={(event) => {
                add(Array.from(event.target.files ?? []));
                event.target.value = "";
              }} />
          </label>
          {cameraSupported && (
            <button type="button" className={uploadClass} onClick={() => setCamera({})}>
              <Camera className="size-4" aria-hidden="true" />
              {pages.length ? "Fă o poză nouă acum" : "Fă o poză acum"}
            </button>
          )}
          {!pages.length && (
            <p className="text-xs leading-5 text-zinc-600">
              {platform ? "Include platforma și punctajul." : "Fotografiază paginile în ordine, cu tot scrisul la vedere."} Fără nume sau alte date personale.
            </p>
          )}
        </div>
      )}
      {notice && <p role="status" className="text-sm text-amber-800">{notice}</p>}
      {pages.length > 0 && (
        <ol className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2">
          {pages.map((page, index) => {
            const number = index + 1;
            const label = `Refă pagina ${number}`;
            return (
              <li key={page.id} className="flex min-w-0 flex-col gap-1 rounded-xl border border-zinc-200 p-2 text-sm">
                <button type="button" onClick={() => openPhoto(number)} aria-haspopup="dialog"
                  aria-label={`Deschide poza ${number}`} className="h-28 cursor-zoom-in bg-zinc-50">
                  <LocalPhoto file={page.file} alt={`Pagina ${number} din lucrare`} />
                </button>
                <span className="truncate text-xs text-zinc-600" title={page.file.name}>{number}. {page.file.name}</span>
                <PageQuality page={page} inspected={capture.inspected} issues={capture.checks.get(page)} />
                <div className="mt-auto grid grid-cols-4 border-t border-zinc-100">
                  <button type="button" className={actionClass} disabled={index === 0} onClick={() => move(index, -1)}
                    aria-label={`Mută ${page.file.name} mai sus`} title="Mută mai sus">
                    <ArrowUp className="size-4" />
                  </button>
                  <button type="button" className={actionClass} disabled={number === pages.length} onClick={() => move(index, 1)}
                    aria-label={`Mută ${page.file.name} mai jos`} title="Mută mai jos">
                    <ArrowDown className="size-4" />
                  </button>
                  {cameraSupported ? (
                    <button type="button" className={actionClass} onClick={() => setCamera({ replace: index })}
                      aria-label={label} title={label}>
                      <RotateCcw className="size-4" />
                    </button>
                  ) : (
                    <label className={`${actionClass} cursor-pointer focus-within:outline-2`} title={label}>
                      <RotateCcw className="size-4" />
                      <input type="file" accept={accept} aria-label={label} className="sr-only"
                        onChange={(event) => {
                          add(Array.from(event.target.files ?? []), index);
                          event.target.value = "";
                        }} />
                    </label>
                  )}
                  <button type="button" className={actionClass} onClick={() => remove(index)}
                    aria-label={`Șterge ${page.file.name}`} title="Șterge">
                    <X className="size-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );

  return (
    <>
      {analyzedLabel ? (
        <details className="group">
          <summary className="mb-2 cursor-pointer rounded-xl border border-zinc-200 px-3 py-3 text-sm font-semibold text-zinc-800">
            {analyzedLabel}
            <span className="float-right font-medium text-emerald-800 group-open:hidden">Schimbă</span>
          </summary>
          {editor}
        </details>
      ) : editor}
      {photo && <PhotoLightbox photo={photo} onClose={closePhoto} />}
      {camera && (
        <CameraCapture open capturedCount={pages.length} maxCount={maxFiles}
          replacePage={camera.replace == null ? undefined : camera.replace + 1}
          onCapture={(file) => add([file], camera.replace)} onClose={() => setCamera(undefined)} />
      )}
    </>
  );
}
