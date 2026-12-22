import { gradeLabel } from "@/lib/exam-display";
import Link from "next/link";
import { MapPin, Trophy } from "lucide-react";
import {
  olympiadCounties,
  olympiadCountySlug,
  getOlympiadArchiveAvailability,
  olympiadYears,
  type OlympiadGrade,
  type OlympiadStageSlug,
} from "@/lib/competitions";

type CompetitionArchiveProps = {
  stage: OlympiadStageSlug;
  stageName: string;
  grade: OlympiadGrade;
};

function documentLabel(count: number) {
  return count === 1 ? "1 document" : `${count} documente`;
}

export function CompetitionArchive({
  stage,
  stageName,
  grade,
}: CompetitionArchiveProps) {
  const isLocal = stage === "locala";
  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-[#f7f8f5] text-zinc-950">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <header className="border-b border-zinc-200 pb-5">
          <div>
            <Link
              href="/olimpiade"
              className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800 hover:text-emerald-950"
            >
              Olimpiade
            </Link>
            <h1 className="mt-2 text-balance text-2xl font-semibold min-[360px]:text-3xl tracking-[-0.04em] sm:text-4xl">
              Matematică · {stageName} · {gradeLabel(grade)}
            </h1>
          </div>
        </header>

        <div className="flex flex-col gap-8">
          {olympiadYears.map((year) => {
            const { documentCount, hasWorkspace } = getOlympiadArchiveAvailability(stage, grade, year);
            const counties = isLocal
              ? olympiadCounties.map((county) => ({
                  county,
                  ...getOlympiadArchiveAvailability(stage, grade, year, county),
                }))
              : [];
            const missing = counties.filter((item) => !item.hasWorkspace);
            const stageContent = !isLocal && (
              <>
                <span className="flex items-start justify-between gap-3">
                  <span className="text-lg font-semibold">
                    Etapa {stageName.toLocaleLowerCase("ro")}
                  </span>
                  <Trophy className="h-5 w-5 opacity-70" />
                </span>
                <span className="mt-1 block text-xs opacity-70">
                  {hasWorkspace ? documentLabel(documentCount) : "Indisponibil"}
                </span>
              </>
            );

            return (
              <section key={year} className="flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
                  <h2 className="text-2xl font-semibold">{year}</h2>
                  <span className="text-sm text-zinc-600">
                    {isLocal
                      ? `${counties.filter((item) => item.hasWorkspace).length}/${olympiadCounties.length} județe`
                      : documentLabel(documentCount)}
                  </span>
                </div>

                {isLocal ? (
                  <>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                      {counties.filter((item) => item.hasWorkspace).map(({ county, documentCount, shared }) => (
                        <Link
                          key={county}
                          prefetch={false}
                          href={`/olimpiade/olimpiada-de-matematica/${stage}/${year}/${olympiadCountySlug(county)}?clasa=${grade}`}
                          className="flex min-h-24 flex-col justify-between gap-4 border border-zinc-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-zinc-400 hover:shadow-md sm:min-h-28"
                        >
                          <MapPin className="size-5 text-zinc-500" aria-hidden="true" />
                          <div>
                            <h3 className="font-semibold">{county}</h3>
                            <span className="mt-1 block text-sm text-zinc-600">{shared ? "Material comun" : documentLabel(documentCount)}</span>
                          </div>
                        </Link>
                      ))}
                    </div>
                    {missing.length > 0 && (
                      <details className="text-sm text-zinc-600">
                        <summary className="cursor-pointer">Județe fără documente ({missing.length})</summary>
                        <p className="mt-2">{missing.map(({ county }) => county).join(", ")}</p>
                      </details>
                    )}
                  </>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {hasWorkspace ? (
                      <Link
                        href={`/olimpiade/olimpiada-de-matematica/${stage}/${year}?clasa=${grade}`}
                        className="group flex min-h-28 flex-col justify-between border border-zinc-200 bg-white p-4 text-zinc-950 shadow-sm transition duration-200 hover:border-emerald-700 sm:min-h-36"
                      >
                        {stageContent}
                      </Link>
                    ) : (
                      <article className="flex min-h-28 flex-col justify-between border border-zinc-200 bg-zinc-100 p-4 text-zinc-500 sm:min-h-36">
                        {stageContent}
                      </article>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}
