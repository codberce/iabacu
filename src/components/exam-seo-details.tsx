import Link from "next/link";
import { Download, ExternalLink } from "lucide-react";
import { OfflinePackControl } from "@/components/offline-pack-control";
import { SubjectToolsPanel } from "@/components/subject-tools-panel";
import { getCnpeeEvidenceForExam } from "@/lib/cnpee-evidence";
import { getExamVariants } from "@/lib/exam-variants";
import { gradeLabel, nationalEvaluationLevel, olympiadGradeNumber } from "@/lib/exam-display";
import type { Exam } from "@/lib/schemas";

type ExamSeoDetailsProps = {
  exam: Exam;
  documentKind: "subject" | "barem";
  yearHubPath?: string;
};

export function ExamSeoDetails({
  exam,
  documentKind,
  yearHubPath,
}: ExamSeoDetailsProps) {
  if (exam.platform) return null;
  const variants = getExamVariants(exam);
  const grade = olympiadGradeNumber(exam);
  const level = grade ? gradeLabel(grade) : exam.category === "evaluare-nationala" ? nationalEvaluationLevel(exam)
    : variants.length === 1 ? variants[0] : exam.profile;
  const isSubject = documentKind === "subject";
  const pdfPath = isSubject ? exam.examPdfPath : exam.baremPdfPath;
  const sourceUrl = isSubject ? exam.sourceUrl : exam.baremSourceUrl;
  const cnpeeEvidence = getCnpeeEvidenceForExam(exam.id);

  return (
    <section className="border-t border-zinc-200 bg-white text-zinc-950">
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
          <div>
            <h2 className="text-2xl font-semibold tracking-[-0.03em]">
              {isSubject ? "Subiect" : "Barem"}
            </h2>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <a
                href={pdfPath}
                className="inline-flex min-h-11 items-center gap-2 bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-800"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Descarcă
              </a>
              {sourceUrl ? (
                <a
                  href={sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-900 transition hover:border-zinc-950"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  {exam.sourceKind === "ministry" ? "Sursă oficială" : "Sursa documentului"}
                </a>
              ) : null}
              <OfflinePackControl exam={exam} />
            </div>

            {isSubject ? <SubjectToolsPanel exam={exam} /> : null}

            {cnpeeEvidence.length > 0 ? (
              <div className="mt-6 border-t border-zinc-200 pt-5 text-sm text-zinc-700">
                <p className="font-semibold text-zinc-950">Analiză oficială CNPEE</p>
                {cnpeeEvidence.map((entry) => (
                  <div key={`${entry.reportYear}-${entry.pageRef}`} className="mt-2 space-y-1.5">
                    <p>
                      <a
                        href={entry.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-emerald-800 hover:text-emerald-950"
                      >
                        {entry.reportTitle}
                      </a>{" "}
                      <span className="text-zinc-500">({entry.pageRef})</span>
                    </p>
                    <p className="text-xs text-zinc-600">{entry.scopeNote}</p>
                    <ul className="list-disc space-y-1 pl-5 text-xs leading-5">
                      {entry.findings.map((finding) => (
                        <li key={finding}>{finding}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <aside className="text-sm">
            <dl className="divide-y divide-zinc-200">
              {level !== "General" && <div className="flex justify-between gap-4 py-2.5"><dt className="text-zinc-600">{grade || exam.category === "evaluare-nationala" ? "Nivel" : "Profil"}</dt><dd className="text-right font-semibold">{level}</dd></div>}
              {exam.dateLabel !== String(exam.year) ? (
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-zinc-600">{exam.sessionType === "model" ? "Data publicării" : "Data probei"}</dt>
                  <dd className="text-right font-semibold">{exam.dateLabel}</dd>
                </div>
              ) : null}
            </dl>
            {yearHubPath && <Link href={yearHubPath} className="mt-2 inline-flex min-h-10 items-center font-semibold text-emerald-800 hover:underline">Toate probele din {exam.year}</Link>}
          </aside>
        </div>
      </div>
    </section>
  );
}
