import type { Metadata } from "next";
import { getPrerenderedExamParams } from "@/lib/exam-prerender";
import { Suspense } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { BaremRouteWorkspace } from "@/components/exam-route-workspace";
import { ExamSeoDetails } from "@/components/exam-seo-details";
import { ExamWorkspaceShell } from "@/components/exam-workspace-shell";
import { JsonLd } from "@/components/json-ld";
import { getOlympiadWorkspaceByExamId } from "@/lib/competitions";
import { resolveExamCollectionMeta } from "@/lib/exam-collection-meta";
import { getExamExerciseGraph } from "@/lib/exercise-graph";
import { exams, getExamById } from "@/lib/exams";

type BaremPageProps = {
  params: Promise<{ examId: string }>;
};

// Keep deployment output bounded; older documents are cached on first access.
// Per-visitor navigation lives in URL fragments, outside server rendering.
export const dynamic = "force-static";
export const dynamicParams = true;
export const revalidate = false;

export function generateStaticParams() {
  return getPrerenderedExamParams(exams);
}

function routeExam(examId: string) {
  const exam = getExamById(examId) ?? getOlympiadWorkspaceByExamId(examId)?.exam;
  if (!exam) notFound();
  return exam;
}

export async function generateMetadata({ params }: BaremPageProps): Promise<Metadata> {
  const { examId } = await params;
  return resolveExamCollectionMeta(routeExam(examId), "barem").metadata;
}

export default async function BaremPage({ params }: BaremPageProps) {
  const { examId } = await params;
  const exam = routeExam(examId);
  if (exam.id !== examId) permanentRedirect(`/exam/${exam.id}/barem`);
  const { collectionPath, yearHubPath, jsonLd } = resolveExamCollectionMeta(exam, "barem");
  const exerciseItems = getExamExerciseGraph(exam.id).map((item) => ({
    itemKey: item.itemKey,
    label: item.label,
    subjectPage: item.subjectPage,
    baremPage: item.baremPage,
    rubricExcerpt: item.rubricExcerpt,
    points: item.points,
  }));

  return (
    <>
      <JsonLd data={jsonLd} />
      <main>
        <Suspense fallback={<ExamWorkspaceShell exam={exam} kind="barem" collectionPath={collectionPath} />}>
          <BaremRouteWorkspace
            key={exam.id}
            exam={exam}
            collectionPath={collectionPath}
            exerciseItems={exerciseItems.length > 0 ? exerciseItems : undefined}
          />
        </Suspense>
        <ExamSeoDetails exam={exam} documentKind="barem" yearHubPath={yearHubPath} />
      </main>
    </>
  );
}
