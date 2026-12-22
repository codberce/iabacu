import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 py-16 flex-col items-center justify-center px-4 text-center">
      <span
        className="mb-4 select-none text-4xl font-semibold tracking-tight text-zinc-500"
        aria-hidden="true"
      >
        404
      </span>
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
        Pagina nu există
      </h1>
      <p className="mt-2 max-w-sm text-balance text-sm leading-relaxed text-zinc-600">
        Verifică adresa sau caută proba în arhivă.
      </p>
      <Link href="/" className="mt-5 py-3 font-semibold text-emerald-800 hover:underline">Caută în arhivă</Link>
    </main>
  );
}
