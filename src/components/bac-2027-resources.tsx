import resources from "@/data/bac-2027-resources.json";
import { resolveBacPdfPath } from "@/lib/bac-pdf-url";

export function Bac2027Resources() {
  return (
    <>
      <section className="border-t border-zinc-200 py-8" aria-labelledby="mother-tongue-title">
        <h2 id="mother-tongue-title" className="text-2xl font-semibold tracking-[-0.03em]">Limba și literatura maternă</h2>
        <p className="mt-2 text-sm text-zinc-600">Modele oficiale pentru proba E.b), cu bareme.</p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {resources.motherTongue.map((item) => (
            <li key={item.title} className="border border-zinc-200 bg-white p-5">
              <h3 className="font-semibold">{item.title}</h3>
              <div className="mt-3 flex gap-5 text-sm font-medium text-emerald-800">
                <a href={resolveBacPdfPath(item.examPdfPath)} aria-label={`Subiect ${item.title}`} className="underline underline-offset-4 hover:text-emerald-950">Subiect PDF</a>
                <a href={resolveBacPdfPath(item.baremPdfPath)} aria-label={`Barem ${item.title}`} className="underline underline-offset-4 hover:text-emerald-950">Barem PDF</a>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="border-t border-zinc-200 py-8" aria-labelledby="competencies-title">
        <h2 id="competencies-title" className="text-2xl font-semibold tracking-[-0.03em]">Competențe și probe specifice</h2>
        <p className="mt-2 text-sm text-zinc-600">Descarcă arhivele ZIP de pe site-ul Ministerului Educației și Cercetării.</p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {resources.competencies.map((item) => (
            <li key={item.url}>
              <a href={item.url} className="block h-full border border-zinc-200 bg-white p-5 text-sm font-medium text-emerald-800 transition hover:border-emerald-500 hover:text-emerald-950">
                {item.title}<span className="mt-2 block text-xs font-normal text-zinc-500">Arhivă oficială · ZIP</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
