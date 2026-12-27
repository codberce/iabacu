import {
  formatExamWorkspaceHeading,
  nationalEvaluationLevel,
  olympiadGradeNumber,
} from "@/lib/exam-display";
import { getOlympiadSubject, type OlympiadSubjectId } from "@/lib/olympiad-subjects";
import type { Exam } from "@/lib/schemas";
import {
  absoluteUrl,
  bacExamTitle,
  baremPagePath,
  createPageMetadata,
  examPagePath,
  hasDistinctBaremPage,
  siteName,
  siteUrl,
  subjectSeo,
} from "@/lib/seo";

const olympiadGrades = [5, 6, 7, 8, 9, 10, 11, 12] as const;

function parseOlympiadGrade(value?: string) {
  const grade = Number(value);
  return olympiadGrades.find((item) => item === grade);
}

function olympiadArchivePathForSubject(olympiadSubject: OlympiadSubjectId, grade?: number) {
  const subject = getOlympiadSubject(olympiadSubject);
  if (!subject) return "/olimpiade";
  const searchParams = new URLSearchParams();
  if (grade) searchParams.set("clasa", String(grade));
  const query = searchParams.toString();
  return `${subject.path}${query ? `?${query}` : ""}`;
}

type CollectionCategory = "bac" | "evaluare-nationala" | "olympiad-document" | "olympiad-platform";

export function resolveExamCollectionMeta(exam: Exam, kind: "subject" | "barem" = "subject") {
  const subject = subjectSeo[exam.subject];
  const competition = getOlympiadSubject(exam.olympiadSubject ?? "");
  const grade = parseOlympiadGrade(olympiadGradeNumber(exam));
  const category: CollectionCategory = exam.platform ? "olympiad-platform"
    : competition ? "olympiad-document"
    : exam.category === "evaluare-nationala" ? "evaluare-nationala" : "bac";
  const isEN = category === "evaluare-nationala";
  const collectionName = competition?.olympiadName ?? (isEN ? "Evaluarea Națională" : subject.name);
  const collectionPath = competition
    ? olympiadArchivePathForSubject(competition.id, grade)
    : isEN ? `/evaluare-nationala/${exam.subject}` : subject.path;
  const yearKey = exam.platform ? "an" : "year";
  const yearHubPath = `${collectionPath}${collectionPath.includes("?") ? "&" : "?"}${yearKey}=${exam.year}`;

  const isBarem = kind === "barem";
  const path = isBarem ? baremPagePath(exam) : examPagePath(exam);
  const subjectLabel = exam.platform ? "Probă" : "Subiect";
  const resultLabel = exam.platform ? "Rezultat" : "Barem";
  const label = isBarem ? resultLabel : subjectLabel;
  const heading = formatExamWorkspaceHeading(exam);
  const level = competition ? `Clasa a ${grade}-a` : isEN ? nationalEvaluationLevel(exam) : "Liceu";
  const identity = competition
    ? `${collectionName} ${exam.year} – ${level.toLocaleLowerCase("ro")}, ${exam.sessionLabel}`
    : `${heading.primary} · ${heading.secondary}`;
  const title = category === "bac" ? bacExamTitle(exam, kind) : `${label} ${identity}`;
  const platformName = competition?.mode === "platform" ? competition.platformName : undefined;
  const description = platformName
    ? isBarem
      ? `Verifică rezultatul și punctajul pe ${platformName} pentru ${identity}.`
      : `${identity}, probă pe ${platformName}.`
    : `${identity}. ${isBarem ? "Consultă baremul în format PDF." : "Consultă subiectul și baremul în format PDF."}`;
  const keywords = [
    `${label} ${category === "bac" ? "bac " : ""}${competition?.olympiadName ?? subject.shortName}`.toLocaleLowerCase("ro"),
    `${category === "bac" ? "bac" : collectionName.toLocaleLowerCase("ro")} ${exam.year}`,
    exam.sessionLabel,
    ...(platformName ? [platformName] : []),
    ...(category === "bac" ? [] : [level]),
  ];
  const metadata = createPageMetadata({ title, description, path, keywords });
  // The site-wide defaults include Bac-specific keywords.
  if (category !== "bac") metadata.keywords = [siteName, ...keywords];
  if (isBarem && !hasDistinctBaremPage(exam)) {
    // The alternate workspace shows the same document (or platform task).
    // Keep it usable for students, but consolidate indexing signals with the
    // main exam rather than excluding the duplicate via noindex.
    metadata.alternates = { canonical: examPagePath(exam) };
  }

  const breadcrumbs = [
    { name: "Acasă", href: "/" },
    { name: collectionName, href: collectionPath },
    { name: `${subjectLabel} ${identity}`, href: examPagePath(exam) },
  ];
  if (isBarem) breadcrumbs.push({ name: resultLabel, href: path });

  const page = { name: title, description, url: absoluteUrl(path), inLanguage: "ro-RO" };
  const resource = {
    ...page,
    about: collectionName,
    isBasedOn: isBarem ? exam.baremSourceUrl : exam.sourceUrl,
  };
  const pdf = (name: string, href: string) => ({
    "@type": "DigitalDocument",
    name,
    encodingFormat: "application/pdf",
    url: absoluteUrl(href),
  });
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        ...page,
        isPartOf: { "@type": "WebSite", name: siteName, url: siteUrl },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: breadcrumbs.map(({ name, href }, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name,
          item: absoluteUrl(href),
        })),
      },
      isBarem && !exam.platform
        ? { ...resource, ...pdf(title, exam.baremPdfPath) }
        : {
            "@type": "LearningResource",
            ...resource,
            educationalLevel: level,
            learningResourceType: isBarem ? "Rezultat" : "Exam",
            hasPart: exam.platform ? undefined : [
              pdf(`Subiect ${identity}`, exam.examPdfPath),
              pdf(`Barem ${identity}`, exam.baremPdfPath),
            ],
          },
    ] as const,
  };

  return {
    category,
    collectionName,
    collectionPath,
    yearHubPath,
    title,
    description,
    breadcrumbs,
    metadata,
    jsonLd,
  };
}
