import type { Metadata } from "next";
import { YearArchive } from "@/components/year-archive";
import { JsonLd } from "@/components/json-ld";
import { bacExams, bacYears } from "@/lib/exams";
import {
  absoluteUrl,
  createPageMetadata,
  siteName,
  siteUrl,
} from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Arhiva bac: subiecte și bareme",
  description: "Alege anul și găsește rapid subiectele și baremele de bacalaureat, organizate pe materii și sesiuni.",
  path: "/bacalaureat",
  keywords: ["subiecte bacalaureat", "bareme bac", "arhiva bacalaureat", "subiecte bac pe ani"],
});

export default function BacalaureatPage() {
  const years = bacYears.map((year) => {
    const exams = bacExams.filter((exam) => exam.year === year);
    return {
      year,
      examCount: exams.length,
      subjectCount: new Set(exams.map((exam) => exam.subject)).size,
    };
  });

  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "CollectionPage",
            name: "Arhivă bacalaureat",
            description: "Subiecte și bareme de bacalaureat organizate pe ani.",
            url: absoluteUrl("/bacalaureat"),
            isPartOf: { "@type": "WebSite", name: siteName, url: siteUrl },
            mainEntity: {
              "@type": "ItemList",
              numberOfItems: years.length,
              itemListElement: years.map(({ year }, index) => ({
                "@type": "ListItem",
                position: index + 1,
                name: `Bacalaureat ${year}`,
                url: absoluteUrl(`/bacalaureat/${year}`),
              })),
            },
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Acasă", item: siteUrl },
              { "@type": "ListItem", position: 2, name: "Bacalaureat", item: absoluteUrl("/bacalaureat") },
            ],
          },
        ],
      }} />
      <main className="min-h-[calc(100vh-3.5rem)] bg-[#f7f8f5] text-zinc-950">
        <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
          <header className="border-b border-zinc-200/80 pb-7">
            <h1 className="text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
              Bacalaureat
            </h1>
          </header>

          <YearArchive path="/bacalaureat" years={years} />
        </div>
      </main>
    </>
  );
}
