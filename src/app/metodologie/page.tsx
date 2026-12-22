import type { Metadata } from "next";
import Link from "next/link";
import { evalSummary } from "@/lib/eval-summary";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Metodologie",
  description: "Sursele și verificarea documentelor pentru Bacalaureat, Evaluarea Națională și olimpiade.",
  path: "/metodologie",
  keywords: ["metodologie iabacu", "verificare subiecte bac", "selectare documente"],
});

export default function MethodologyPage() {
  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-[#f7f8f5] text-zinc-950">
      <article className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">Metodologie</h1>

        <div className="mt-7 space-y-7">
          <section>
            <h2 className="text-xl font-semibold">Surse și asocierea documentelor</h2>
            <p className="mt-3 leading-7 text-zinc-700">
              Folosim documente publicate de organizatori și copii din alte arhive.
              Asociem subiectul cu baremul după materie, an, sesiune și variantă.
              La olimpiade ținem cont și de clasă și etapă. Unele PDF-uri includ și soluțiile.
            </p>
          </section>
          <section>
            <h2 className="text-xl font-semibold">Verificarea fișierelor</h2>
            <p className="mt-3 leading-7 text-zinc-700">
              Comparăm amprentele SHA-256 pentru a detecta modificările fișierelor.
              O amprentă validă nu garantează că baremul corespunde subiectului.
              Verificarea unor variante mai vechi este în curs. Vezi{" "}
              <Link href="/arhiva/verificare" className="font-semibold text-emerald-800 hover:text-emerald-950">
                registrul de verificare
              </Link>{" "}
              sau consultă{" "}
              <Link href="/api/v1/archive" prefetch={false} className="font-semibold text-emerald-800 hover:text-emerald-950">
                API-ul public
              </Link>
              .
            </p>
          </section>
          <section>
            <h2 className="text-xl font-semibold">Documentele oficiale și explicațiile AI</h2>
            <p className="mt-3 leading-7 text-zinc-700">
              iabacu este independent de organizatori. Explicațiile și punctajele generate
              de AI sunt orientative. Dacă apar diferențe, au prioritate subiectul și baremul
              oficial în format PDF. Pentru probele de pe platforme externe, verifică punctajul
              direct pe platforma de concurs.
            </p>
          </section>
          <section>
            <details>
              <summary className="cursor-pointer font-semibold">Cum testăm instrumentele de corectare</summary>
              <ul className="mt-4 space-y-2 text-zinc-700">
                {evalSummary.layers.map((layer) => (
                  <li key={layer.id} className="leading-6">
                    <strong className="font-semibold text-zinc-950">{layer.title} ·</strong>{" "}
                    {layer.description}
                  </li>
                ))}
              </ul>
            </details>
            <div className="mt-5 rounded-xl border border-zinc-200 bg-white p-4 text-sm text-zinc-700">
              <p className="font-semibold text-zinc-950">Limite cunoscute</p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-6">
                {evalSummary.limitations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </section>
          <section>
            <h2 className="text-xl font-semibold">Erori și actualizări</h2>
            <p className="mt-3 leading-7 text-zinc-700">Folosește Feedback pe pagina documentului sau trimite adresa paginii pe <a href="https://github.com/codberce/iabacu/issues" rel="noreferrer" className="font-semibold text-emerald-800 hover:text-emerald-950">GitHub</a>.</p>
          </section>
          <details>
            <summary className="cursor-pointer font-semibold">Bacalaureat 2030</summary>
            <p className="mt-2 leading-7 text-zinc-700">
              Modelele pentru 2027–2029 urmează structura actuală. Pentru generația intrată în clasa a IX-a în 2026,
              vezi <a className="font-semibold text-emerald-800" href="https://edu.ro/bacalaureat_2030">probele aprobate pentru 2030</a>.
            </p>
          </details>
        </div>

        <p className="mt-10 border-t border-zinc-200 pt-8 leading-7 text-zinc-700"><Link href="/despre" className="font-semibold text-emerald-800 hover:text-emerald-950">Despre proiect</Link></p>
      </article>
    </main>
  );
}
