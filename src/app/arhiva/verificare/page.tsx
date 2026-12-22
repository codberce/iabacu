import Link from "next/link";
import { getOlympiadStage, olympiadArchivePath } from "@/lib/competitions";
import { getOlympiadSubject } from "@/lib/olympiad-subjects";
import type { Exam } from "@/lib/schemas";
import { createPageMetadata, currentBacYear, examPagePath, subjectSeo } from "@/lib/seo";
import { buildArchivalContributionUrl, getVerificationBacklog } from "@/lib/verification-backlog";

const title = "Registru de verificare a arhivei";
export const metadata = createPageMetadata({
  title,
  description: "Perechi verificate de subiecte și bareme, surse lipsă și contribuții la arhiva de Bacalaureat, Evaluare Națională și olimpiade.",
  path: "/arhiva/verificare",
});

const linkStyle = "font-medium text-emerald-800 underline decoration-emerald-800/30 underline-offset-4 hover:text-emerald-950 hover:decoration-current";
const tableStyle = "w-full text-right text-sm tabular-nums [&_th]:font-medium [&_th:first-child]:text-left [&_th]:px-2 [&_td]:px-2 [&_th]:py-3 [&_tr]:border-b [&_tr]:border-zinc-200";
const heading = "text-2xl font-semibold tracking-[-0.03em]";

function PaperContribution({ exam, reason }: { exam: Exam; reason?: string }) {
  const category = exam.category === "evaluare-nationala" ? "Evaluarea Națională" : "Bacalaureat";
  const subject = subjectSeo[exam.subject].shortName;
  const href = buildArchivalContributionUrl({
    category, subject, examId: exam.id, year: exam.year, session: exam.sessionLabel,
    profile: exam.profile, issue: reason ?? "Verificare SHA-256",
  });
  const label = `${subject} · ${exam.year} · ${exam.sessionLabel}`;
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-zinc-200 py-3">
      <div>
        <Link prefetch={false} href={examPagePath(exam)} className={linkStyle}>
          {reason && `${category} · `}{label}
        </Link>
        {reason && <p className="mt-1 text-zinc-600">{reason}</p>}
      </div>
      <a href={href} className={linkStyle} aria-label={`Propune o sursă pentru ${label}`}>Propune o sursă</a>
    </li>
  );
}

export default function VerificationPage() {
  const { bac, nationalEvaluation, quarantined, olympiads } = getVerificationBacklog();
  const missingModels = nationalEvaluation.subjects.filter(({ needsModel }) => needsModel);

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-[#f7f8f5] text-zinc-950">
      <article className="mx-auto max-w-5xl space-y-10 px-4 py-10 text-sm leading-6 sm:px-6 lg:px-8">
        <header>
          <h1 className="text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">{title}</h1>
          <p className="mt-3 max-w-3xl text-zinc-700">
            Vezi <Link className={linkStyle} href="/metodologie">cum verificăm documentele</Link>.
            Propune pe GitHub doar surse publice, fără date despre elevi.
          </p>
        </header>

        <section aria-labelledby="bac-title">
          <h2 className={heading} id="bac-title">Bacalaureat</h2>
          <p className="mt-2 max-w-3xl text-zinc-700">
            Verificăm amprentele SHA-256 ale subiectului și baremului. Excludem din perechile verificate fișierele identice și baremele nepotrivite.
            La copiile din alte arhive, numărăm o singură dată fiecare variantă cu amprente lipsă.
          </p>
          <p className="mt-3 text-xs text-zinc-600 sm:hidden">Glisează tabelul pentru toate coloanele →</p>
          <div className="mt-2 overflow-x-auto sm:mt-4" role="region" aria-labelledby="bac-title" tabIndex={0}>
            <table className={`${tableStyle} max-sm:[&_th:first-child]:sticky max-sm:[&_th:first-child]:left-0 max-sm:[&_th:first-child]:bg-background`}>
              <caption className="sr-only">Verificarea variantelor de Bacalaureat pe materii</caption>
              <thead className="text-zinc-600">
                <tr>
                  <th scope="col">Materie</th><th scope="col">Variante</th><th scope="col">Perechi verificate</th>
                  <th scope="col">Amprente lipsă</th>
                  {bac.quarantined > 0 && <th scope="col">Bareme nepotrivite</th>}
                </tr>
              </thead>
              <tbody>
                {bac.subjects.map((row) => (
                  <tr key={row.subject}>
                    <th scope="row">{subjectSeo[row.subject].shortName}</th>
                    <td>{row.total}</td><td>{row.verifiedPairs}</td><td>{row.pendingHashes}</td>
                    {bac.quarantined > 0 && <td>{row.quarantined}</td>}
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-zinc-100 font-semibold">
                <tr><th scope="row">Total</th><td>{bac.total}</td><td>{bac.verifiedPairs}</td><td>{bac.pendingHashes}</td>{bac.quarantined > 0 && <td>{bac.quarantined}</td>}</tr>
              </tfoot>
            </table>
          </div>
          {bac.pendingHashes > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer font-medium">Exemple de variante neverificate</summary>
              <ul>{bac.subjects.map(({ subject, example }) => example && <PaperContribution key={subject} exam={example} />)}</ul>
            </details>
          )}
        </section>

        <section aria-labelledby="en-title">
          <h2 className={heading} id="en-title">Evaluarea Națională</h2>
          <p className="mt-2 text-zinc-700">
            Arhiva acoperă anii {nationalEvaluation.firstYear}–{nationalEvaluation.lastYear} și include {nationalEvaluation.total} de variante
            {" "}({nationalEvaluation.subjects.map(({ subject, total }) =>
              `${total} la ${subjectSeo[subject].shortName.toLocaleLowerCase("ro")}`).join(" și ")}).
          </p>
          {missingModels.length > 0 && (
            <div className="mt-3">
              <p>Poți propune pentru import modelele oficiale EN {currentBacYear} și baremele lor.</p>
              <ul className="mt-1 flex flex-wrap gap-x-6">
                {missingModels.map(({ subject }) => (
                  <li key={subject}>
                    <a className={linkStyle} href={buildArchivalContributionUrl({
                      category: "Evaluarea Națională", subject: subjectSeo[subject].shortName,
                      year: currentBacYear, session: "Model", profile: "Clasa a VIII-a", issue: "Import subiect și barem",
                    })}>Propune modelul de {subjectSeo[subject].shortName.toLocaleLowerCase("ro")}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {quarantined.length > 0 && (
          <section aria-labelledby="mismatch-title">
            <h2 className={heading} id="mismatch-title" style={{ scrollMarginTop: "5rem" }}>Bareme nepotrivite</h2>
            <p className="mt-2 text-zinc-700">Fișierele pot fi consultate separat. Compararea și corectarea sunt dezactivate.</p>
            <ul className="mt-2">
              {quarantined.map(({ exam, reason }) => <PaperContribution key={exam.id} exam={exam} reason={reason} />)}
            </ul>
          </section>
        )}

        <section aria-labelledby="olympiads-title">
          <h2 className={heading} id="olympiads-title">Olimpiade</h2>
          <p className="mt-2 text-zinc-700">
            Indexul acoperă {olympiads.cataloguedStages} din {olympiads.totalStages} combinații de disciplină și etapă.
            Arhiva cuprinde {olympiads.documents} de documente și {olympiads.platformExams} probe pe platforme externe.
          </p>
          <details className="mt-4 border-y border-zinc-200 py-4">
            <summary className="cursor-pointer font-medium">Lacune și limite documentate ({olympiads.gaps.length})</summary>
            <ul className="mt-2 divide-y divide-zinc-200">
              {olympiads.gaps.map((gap) => {
                const subject = getOlympiadSubject(gap.olympiadSubject)?.name ?? gap.olympiadSubject;
                const stage = gap.stage ? getOlympiadStage(gap.stage)?.name : undefined;
                const excluded = gap.olympiadSubject === "memoria-holocaustului" && gap.stage === "locala";
                return (
                  <li key={gap.sourceId ?? `${gap.olympiadSubject}-${gap.stage}`} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3">
                    <div>
                      <p className="font-medium">{subject}{stage && ` · ${stage}`}</p>
                      <p className="text-zinc-600">
                        {gap.sourceUrl ? <>Niciun document identificat la <a className={linkStyle} href={gap.sourceUrl}>sursa verificată</a>.</> : gap.reason}
                      </p>
                    </div>
                    {!excluded && (
                      <a className={linkStyle} aria-label={`Propune o sursă pentru ${subject} ${stage ?? ""}`} href={buildArchivalContributionUrl({
                        category: "Olimpiade", subject, session: stage, issue: "Sursă de documente",
                      })}>Propune o sursă</a>
                    )}
                  </li>
                );
              })}
            </ul>
          </details>
          <details className="border-b border-zinc-200 py-4">
            <summary className="cursor-pointer font-medium">Matematică · etapa locală pe județe</summary>
            <p className="mt-3 max-w-3xl text-zinc-700">
              Numărăm separat fiecare clasă din fiecare județ și din București ({olympiads.grades} clase × {olympiads.counties} unități teritoriale).
              Un material comun poate acoperi mai multe județe. Vezi{" "}
              <Link className={linkStyle} href={olympiadArchivePath(undefined, "locala")}>disponibilitatea pe clase și județe</Link>{" "}
              sau <a className={linkStyle} href={buildArchivalContributionUrl({
                category: "Olimpiade", subject: "Matematică", session: "Locală", issue: "Subiect și soluții pentru un județ",
              })}>propune un subiect local</a>.
            </p>
            <table className={`${tableStyle} [overflow-wrap:anywhere]`}>
              <caption className="sr-only">Disponibilitatea subiectelor cu soluții pentru fiecare combinație de clasă și județ</caption>
              <thead className="text-zinc-600">
                <tr><th scope="col">An</th><th scope="col">Pereche proprie</th><th scope="col">Material comun</th><th scope="col">Fără pereche</th></tr>
              </thead>
              <tbody>
                {olympiads.countyCoverage.map((row) => (
                  <tr key={row.year}><th scope="row">{row.year}</th><td>{row.specific}</td><td>{row.shared}</td><td>{row.missing}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
      </article>
    </main>
  );
}
