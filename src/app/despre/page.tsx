import type { Metadata } from "next";
import Link from "next/link";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Despre iabacu",
  description: "Arhivă pentru Bacalaureat, Evaluarea Națională și olimpiade, cu documente PDF și probe pe platforme externe.",
  path: "/despre",
  keywords: ["iabacu", "despre iabacu", "pregatire bac online"],
});

export default function AboutPage() {
  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-[#f7f8f5] text-zinc-950">
      <article className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <h1 className="max-w-3xl text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
          Despre iabacu
        </h1>
        <p className="mt-3 max-w-3xl text-lg leading-8 text-zinc-700">
          iabacu este o arhivă independentă, cu cod sursă deschis, pentru Bacalaureat,
          Evaluarea Națională și olimpiade.
        </p>

        <section className="mt-8 max-w-3xl space-y-4 border-t border-zinc-200 pt-8 leading-7 text-zinc-700">
          <p>
            Poți consulta subiectele și baremele PDF fără cont. Unele probe de olimpiadă
            se rezolvă și se evaluează pe platforme externe, precum Kilonova, MLCompete și CyberEDU.
          </p>
          <p>
            Progresul și conversațiile se păstrează local în browser, fără cont.
            Verifică explicațiile AI cu baremul oficial sau cu rezultatul de pe platforma de concurs.
          </p>
          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-emerald-800">
            <Link href="/metodologie" className="hover:text-emerald-950">
              Metodologie
            </Link>
            <Link href="/arhiva/verificare" className="hover:text-emerald-950">
              Registrul de verificare
            </Link>
            <a
              href="https://github.com/codberce/iabacu"
              rel="noreferrer"
              className="hover:text-emerald-950"
            >
              Cod sursă
            </a>
          </div>
        </section>
      </article>
    </main>
  );
}
