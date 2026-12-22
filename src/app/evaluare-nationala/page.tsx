import type { Metadata } from "next";
import { YearArchive } from "@/components/year-archive";
import { JsonLd } from "@/components/json-ld";
import { nationalEvaluationExams, nationalEvaluationYears } from "@/lib/exams";
import { absoluteUrl, createPageMetadata, siteName, siteUrl } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Evaluarea Națională: subiecte și bareme",
  description: "Subiecte și bareme pentru Evaluarea Națională, clasa a VIII-a, la Română și Matematică.",
  path: "/evaluare-nationala",
  keywords: ["evaluarea nationala", "subiecte evaluare nationala", "bareme clasa a 8-a"],
});

export default function NationalEvaluationPage() {
  const years = nationalEvaluationYears.map((year) => ({
    year,
    examCount: nationalEvaluationExams.filter((exam) => exam.year === year).length,
  }));
  return <>
    <JsonLd data={{ "@context": "https://schema.org", "@type": "CollectionPage", name: "Evaluarea Națională", url: absoluteUrl("/evaluare-nationala"), isPartOf: { "@type": "WebSite", name: siteName, url: siteUrl } }} />
    <main className="min-h-[calc(100vh-3.5rem)] bg-[#f7f8f5] text-zinc-950">
      <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <header className="border-b border-zinc-200/80 pb-7">
          <h1 className="text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">Evaluarea Națională</h1>
        </header>
        <YearArchive path="/evaluare-nationala" years={years} />
      </div>
    </main>
  </>;
}
