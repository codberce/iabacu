import { OlympiadGradePicker } from "@/components/olympiad-grade-picker";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import {
  getOlympiadWorkspace,
  olympiadGrades,
  parseOlympiadGrade,
} from "@/lib/competitions";
import { createPageMetadata } from "@/lib/seo";

type DocumentPageProps = {
  params: Promise<{ documentId: string }>;
  searchParams: Promise<{ clasa?: string }>;
};

export const revalidate = 86400;

export async function generateMetadata({
  params,
  searchParams,
}: DocumentPageProps): Promise<Metadata> {
  const grade = parseOlympiadGrade((await searchParams).clasa);
  if (!grade) return {};
  const workspace = getOlympiadWorkspace((await params).documentId, grade);
  if (!workspace) notFound();
  return createPageMetadata({
    title: workspace.exam.title,
    description: `${workspace.exam.sessionLabel}, cu subiect PDF, barem și spațiu de corectare.`,
    path: `/exam/${workspace.exam.id}`,
  });
}

export default async function OlympiadDocumentPage({
  params,
  searchParams,
}: DocumentPageProps) {
  const { documentId } = await params;
  let grade = parseOlympiadGrade((await searchParams).clasa);
  if (!grade) {
    const grades = olympiadGrades.filter((candidate) => getOlympiadWorkspace(documentId, candidate));
    if (!grades.length) notFound();
    if (grades.length > 1) {
      const first = getOlympiadWorkspace(documentId, grades[0])!;
      return <OlympiadGradePicker selection={{
        path: `/olimpiade/olimpiada-de-matematica/document/${encodeURIComponent(documentId)}`,
        label: `${first.exam.sessionLabel} · ${first.exam.year}`,
        grades,
      }} />;
    }
    grade = grades[0];
  }

  const workspace = getOlympiadWorkspace(documentId, grade);
  if (!workspace) notFound();
  redirect(`/exam/${workspace.exam.id}`);
}
