"use client";

import { useEffect, useState } from "react";
import {
  canSaveExamOffline,
  isOfflineStorageSupported,
  listOfflineExamIds,
  removeExamOffline,
  saveExamOffline,
  saveExamPackOffline,
  type OfflineExam,
} from "@/lib/offline-packs";

type Props = { exam: OfflineExam } | { packId: string; exams: readonly OfflineExam[] };

export function OfflinePackControl(props: Props) {
  const exams = "exam" in props ? [props.exam] : props.exams;
  const [saved, setSaved] = useState<Set<string>>();
  const [progress, setProgress] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isOfflineStorageSupported()) return;
    let active = true;
    listOfflineExamIds().then((ids) => {
      if (active) setSaved(new Set(ids));
    }).catch(() => {
      // Storage may be disabled even if the API is present.
    });
    return () => { active = false; };
  }, []);

  if (!saved || !exams.length || !exams.every(canSaveExamOffline)) return null;
  const complete = exams.every((exam) => saved.has(exam.id));
  const label = "exam" in props
    ? complete ? "Salvat offline · Șterge" : "Salvează offline"
    : complete ? "Pachet salvat offline" : "Salvează pachetul offline";

  async function handleClick() {
    setFailed(false);
    setProgress("Se salvează…");
    try {
      if ("exam" in props) {
        if (complete) {
          setProgress("Se șterge…");
          await removeExamOffline(props.exam.id);
        } else {
          await saveExamOffline(props.exam);
        }
      } else {
        await saveExamPackOffline(props.packId, props.exams, (done, total) => {
          setProgress(`Se salvează ${done}/${total}…`);
        });
      }
      setSaved(new Set(await listOfflineExamIds()));
    } catch {
      setFailed(true);
    } finally {
      setProgress("");
    }
  }

  return (
    <>
      <button
        type="button"
        className="inline-flex min-h-11 items-center gap-2 border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-900 transition hover:border-zinc-950 disabled:opacity-60"
        disabled={!!progress || ("packId" in props && complete)}
        onClick={handleClick}
        aria-live="polite"
      >
        {progress || label}
      </button>
      {failed && <span role="alert" className="text-sm text-red-800">Operația a eșuat. Încearcă din nou.</span>}
    </>
  );
}
