import { gradeLabel } from "@/lib/exam-display";
import type { Metadata } from "next";
import { CompetitionArchive } from "@/components/competition-archive";
import {
  ExamGrid,
  type ExamGridNavItem,
  type ExamGridSearchParams,
} from "@/components/exam-grid";
import { JsonLd } from "@/components/json-ld";
import { OlympiadGradePicker } from "@/components/olympiad-grade-picker";
import {
  getOlympiadStage,
  olympiadArchivePath,
  olympiadExams,
  olympiadGrades,
  olympiadSessionLabels,
  olympiadSessionTypeForStage,
  type OlympiadStageSlug,
  parseOlympiadGrade,
} from "@/lib/competitions";
import {
  absoluteUrl,
  createPageMetadata,
  siteName,
  siteUrl,
} from "@/lib/seo";

const title = "Olimpiada de Matematică: subiecte și bareme";
const description =
  "Subiecte și bareme de la Olimpiada de Matematică, organizate pe ani, clase și etape.";
const path = "/olimpiade/olimpiada-de-matematica";

export const metadata: Metadata = createPageMetadata({
  title,
  description,
  path,
  keywords: [
    "olimpiada de matematica",
    "subiecte olimpiada matematica",
    "bareme olimpiada matematica",
  ],
});

function gradeNavigation(stage?: OlympiadStageSlug): ExamGridNavItem[] {
  return olympiadGrades.map((grade) => ({
    id: String(grade),
    label: gradeLabel(grade).replace("Clasa ", ""),
    href: olympiadArchivePath(grade, stage),
  }));
}

export default async function MathematicsOlympiadPage({
  searchParams,
}: {
  searchParams: Promise<ExamGridSearchParams>;
}) {
  const filters = await searchParams;
  const clasa = Array.isArray(filters.clasa) ? filters.clasa[0] : filters.clasa;
  const etapa = Array.isArray(filters.etapa) ? filters.etapa[0] : filters.etapa;
  const grade = parseOlympiadGrade(clasa);
  const stage = etapa ? getOlympiadStage(etapa) : undefined;
  if (!grade) {
    return <OlympiadGradePicker stage={stage?.slug} />;
  }

  if (stage?.slug === "locala") {
    return <CompetitionArchive stage="locala" stageName="Locală" grade={grade} />;
  }

  const initialSessionFilter = stage
    ? olympiadSessionTypeForStage(stage.slug)
    : "all";
  const exams = olympiadExams
    .filter(
      (exam) =>
        exam.olympiadSubject === "matematica" &&
        exam.profile.endsWith(`clasa a ${grade}-a`),
    )
    .map((exam) => ({
      ...exam,
      sessionLabel: exam.sessionLabel,
    }));
  const pageTitle = `Matematică · ${gradeLabel(grade)}`;

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: pageTitle,
          description,
          url: absoluteUrl(olympiadArchivePath(grade)),
          isPartOf: {
            "@type": "WebSite",
            name: siteName,
            url: siteUrl,
          },
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: exams.length,
            itemListElement: exams.map((exam, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: exam.title,
              url: absoluteUrl(`/exam/${exam.id}`),
            })),
          },
        }}
      />
      <ExamGrid
        key={`${grade ?? "all"}-${initialSessionFilter}`}
        exams={exams}
        subject="matematica"
        title={pageTitle}
        homeHref="/olimpiade"
        homeLabel="Olimpiade"
        archiveHref={olympiadArchivePath(grade, stage?.slug)}
        navItems={gradeNavigation(stage?.slug)}
        currentNavId={String(grade)}
        navigationLabel="Clase"
        searchPlaceholder="Etapă, județ sau an"
        allSessionsLabel="Toate etapele"
        emptyMessage="Nu există variante de olimpiadă pentru filtrele alese."
        sessionLabels={olympiadSessionLabels}
        initialSessionFilter={initialSessionFilter}
        initialSearchParams={filters}
        showProfilePicker={false}
      />
    </>
  );
}
