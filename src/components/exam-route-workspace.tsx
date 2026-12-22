"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type ComponentType } from "react";
import { ExamWorkspaceShell } from "@/components/exam-workspace-shell";
import type { ExerciseItem } from "@/components/paired-exam-desk";
import { safeReturnPath, withExamContext } from "@/lib/return-path";
import type { Exam } from "@/lib/schemas";

type ExamWorkspaceComponent = ComponentType<{
  exam: Exam;
  exerciseItems?: readonly ExerciseItem[];
  backHref?: string;
  baremHref?: string;
  learningContext?: { workspaceId: string; activityId: string };
}>;

type BaremWorkspaceComponent = ComponentType<{
  exam: Exam;
  exerciseItems?: readonly ExerciseItem[];
  backHref?: string;
  subjectHref?: string;
}>;

let cachedExamWorkspace: ExamWorkspaceComponent | null = null;
let cachedBaremWorkspace: BaremWorkspaceComponent | null = null;

type Props = { exam: Exam; collectionPath: string; exerciseItems?: readonly ExerciseItem[] };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}

function useExamContext() {
  const query = useSearchParams();
  // Next treats the navigation context as a fragment and can carry the
  // archive's scroll offset into the new workspace. PDF jumps are pane-local.
  useLayoutEffect(() => {
    if (window.scrollY && window.location.hash) window.scrollTo(0, 0);
  }, []);
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash, () => "");
  // Keep old in-app links usable while the server redirects bookmarked queries.
  return hash ? new URLSearchParams(hash.slice(1)) : query;
}

function documentLink(path: string, query: Pick<URLSearchParams, "toString">, returnPath: string) {
  const context = new URLSearchParams(query.toString());
  context.set("from", returnPath);
  return withExamContext(path, context);
}

// Navigation context belongs to the browser, so it never varies cached exam HTML.
export function ExamRouteWorkspace({ exam, collectionPath, exerciseItems }: Props) {
  const [Workspace, setWorkspace] = useState<ExamWorkspaceComponent | null>(() => cachedExamWorkspace);
  const query = useExamContext();

  useEffect(() => {
    if (Workspace) return;
    let active = true;
    void import("@/components/exam-workspace").then((mod) => {
      cachedExamWorkspace = mod.ExamWorkspace;
      if (active) setWorkspace(() => mod.ExamWorkspace);
    });
    return () => {
      active = false;
    };
  }, [Workspace]);

  if (!Workspace) {
    return <ExamWorkspaceShell exam={exam} kind="subject" collectionPath={collectionPath} />;
  }

  const returnPath = safeReturnPath(query.get("from") ?? undefined, collectionPath);
  const workspaceId = query.getAll("learningWorkspace").length === 1
    ? query.get("learningWorkspace") ?? ""
    : "";
  const activityId = query.getAll("learningActivity").length === 1
    ? query.get("learningActivity") ?? ""
    : "";
  const learningContext = uuidPattern.test(workspaceId) && uuidPattern.test(activityId)
    ? { workspaceId, activityId }
    : undefined;

  return (
    <Workspace
      exam={exam}
      exerciseItems={exerciseItems}
      backHref={returnPath}
      baremHref={documentLink(`/exam/${exam.id}/barem`, query, returnPath)}
      learningContext={learningContext}
    />
  );
}

export function BaremRouteWorkspace({ exam, collectionPath, exerciseItems }: Props) {
  const [Workspace, setWorkspace] = useState<BaremWorkspaceComponent | null>(() => cachedBaremWorkspace);
  const query = useExamContext();

  useEffect(() => {
    if (Workspace) return;
    let active = true;
    void import("@/components/barem-workspace").then((mod) => {
      cachedBaremWorkspace = mod.BaremWorkspace;
      if (active) setWorkspace(() => mod.BaremWorkspace);
    });
    return () => {
      active = false;
    };
  }, [Workspace]);

  if (!Workspace) {
    return <ExamWorkspaceShell exam={exam} kind="barem" collectionPath={collectionPath} />;
  }

  const returnPath = safeReturnPath(query.get("from") ?? undefined, collectionPath);

  return (
    <Workspace
      exam={exam}
      exerciseItems={exerciseItems}
      backHref={returnPath}
      subjectHref={documentLink(`/exam/${exam.id}`, query, returnPath)}
    />
  );
}
