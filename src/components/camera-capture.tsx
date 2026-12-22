"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, CameraOff, X } from "lucide-react";

type CameraCaptureProps = {
  open: boolean;
  capturedCount: number;
  maxCount: number;
  onClose: () => void;
  onCapture: (file: File) => void;
  replacePage?: number;
};

export function supportsCameraCapture() {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

export function CaptureDialog({ label, closeLabel, title, onClose, children }: {
  label: string;
  closeLabel: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
    dialog.querySelector("button")?.focus();
    return () => {
      dialog.close?.();
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-modal="true"
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
        if (event.key !== "Tab") return;
        const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled");
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.target === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }}
      className="fixed inset-0 z-50 m-0 h-dvh max-h-none w-full max-w-none bg-zinc-950 p-0 text-white backdrop:bg-zinc-950"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-3 px-4 py-2">
          <p aria-live="polite" className="text-sm font-semibold">{title}</p>
          <button type="button" onClick={onClose} aria-label={closeLabel}
            className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-white/10">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function LocalPhoto({ file, alt }: { file: File; alt: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    ref.current!.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element -- Local blob URLs never leave the browser.
  return <img ref={ref} alt={alt} className="h-full w-full object-contain" />;
}

export function CameraCapture({ open, ...props }: CameraCaptureProps) {
  return open ? <CameraSession {...props} /> : null;
}

function CameraSession({
  capturedCount, maxCount, onClose, onCapture, replacePage,
}: Omit<CameraCaptureProps, "open">) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const shutterRef = useRef<HTMLButtonElement>(null);
  const replacementRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<string>();
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [preview, setPreview] = useState<File>();
  const full = !replacePage && capturedCount >= maxCount;

  useEffect(() => {
    const video = videoRef.current!;
    let stream: MediaStream | undefined;
    let cancelled = false;
    async function start() {
      try {
        const camera = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } },
          audio: false,
        });
        if (cancelled) {
          camera.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = camera;
        video.srcObject = stream;
        await video.play();
        if (!cancelled) setReady(true);
      } catch (reason) {
        if (!cancelled) {
          setError(reason instanceof DOMException && reason.name === "NotAllowedError"
            ? "Accesul la cameră a fost respins. Permite camera și reîncearcă."
            : "Camera nu a putut fi pornită. Poți încărca poza din galerie.");
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, []);

  useEffect(() => {
    if (preview) confirmRef.current?.focus();
    else if (ready) shutterRef.current?.focus();
  }, [preview, ready]);

  function capture() {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setError("Poza nu a putut fi capturată.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    setCapturing(true);
    canvas.toBlob((blob) => {
      if (!videoRef.current) return;
      setCapturing(false);
      if (!blob) {
        setError("Poza nu a putut fi capturată.");
        return;
      }
      setPreview(new File([blob], `pagina-${Date.now()}.jpg`, { type: "image/jpeg" }));
    }, "image/jpeg", 0.92);
  }

  return (
    <CaptureDialog
      label="Captează paginile cu camera"
      closeLabel="Închide camera"
      title={full ? "Ai atins limita de pagini" : `${preview ? "Verifică" : "Captează"} pagina ${replacePage ?? capturedCount + 1} din ${maxCount}`}
      onClose={onClose}
    >
      <div className="min-h-0 flex-1">
        <video ref={videoRef} playsInline muted autoPlay hidden={!!preview || !!error}
          className="h-full w-full object-contain" />
        {preview && <LocalPhoto file={preview} alt="Poza capturată" />}
        {error && (
          <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <CameraOff className="size-10" aria-hidden="true" />
            <p className="max-w-sm text-sm leading-6">{error}</p>
            {replacePage && (
              <>
                <input ref={replacementRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    onCapture(file);
                    onClose();
                  }} />
                <button type="button" onClick={() => replacementRef.current?.click()}
                  className="min-h-11 rounded-xl border border-white/30 px-4 text-sm font-semibold">
                  Alege din galerie
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {!error && (
        <div className="flex justify-center gap-3 px-4 py-5">
          {preview ? (
            <>
              <button type="button" onClick={() => setPreview(undefined)}
                className="min-h-11 rounded-xl border border-white/30 px-4 text-sm font-semibold hover:bg-white/10">
                Refă poza
              </button>
              <button type="button" ref={confirmRef} className="min-h-11 rounded-xl bg-white px-4 text-sm font-semibold text-zinc-950"
                onClick={() => {
                  onCapture(preview);
                  if (replacePage || capturedCount + 1 >= maxCount) onClose();
                  else setPreview(undefined);
                }}>
                Folosește poza
              </button>
            </>
          ) : (
            <button type="button" ref={shutterRef} onClick={capture} disabled={!ready || capturing || full}
              aria-label="Captează poza"
              className="grid size-16 place-items-center rounded-full bg-white text-emerald-700 ring-4 ring-white/30 disabled:opacity-50">
              <Camera className="size-7" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </CaptureDialog>
  );
}
