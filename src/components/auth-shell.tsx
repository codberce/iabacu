"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { subjectSeo } from "@/lib/seo";

export function AccountControl() {
  return null;
}

const primaryLinks = [
  { href: "/bacalaureat", label: "Bacalaureat" },
  { href: "/evaluare-nationala", label: "Evaluarea Națională" },
  { href: "/olimpiade", label: "Olimpiade" },
  { href: "/despre", label: "Despre" },
];

function activeSection(pathname: string) {
  if (pathname.startsWith("/exam/en-")) return "/evaluare-nationala";
  if (pathname.startsWith("/exam/olimpiada-")) return "/olimpiade";
  const section = pathname.split("/")[1];
  if (!section || section === "exam" || section === "bacalaureat" || Object.hasOwn(subjectSeo, section)) {
    return "/bacalaureat";
  }
  return `/${section}`;
}

function PrimaryLinks({ onNavigate }: { onNavigate?: () => void }) {
  const active = activeSection(usePathname() ?? "/");
  return primaryLinks.map(({ href, label }) => (
    <Link
      key={href}
      href={href}
      onClick={onNavigate}
      aria-current={active === href ? "page" : undefined}
      className="hover:text-emerald-800 aria-[current=page]:text-emerald-800 aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-4"
    >
      {label}
    </Link>
  ));
}

function MobileMenu() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (panel) {
      const firstLink = panel.querySelector("a");
      firstLink?.focus();
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
        return;
      }
      if (event.key === "Tab") {
        const panelEl = panelRef.current;
        if (!panelEl) return;
        const focusable = panelEl.querySelectorAll<HTMLElement>(
          'a, button, [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey) {
          if (document.activeElement === first) {
            event.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    const closeOutside = (event: Event) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);

  return (
    <div className="flex items-center lg:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-label={open ? "Închide navigarea" : "Deschide navigarea"}
        aria-expanded={open}
        aria-controls="mobile-navigation"
        onClick={() => setOpen((value) => !value)}
        className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded text-zinc-700 hover:text-emerald-800 focus:outline-none focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-emerald-700"
      >
        <span className="sr-only">{open ? "Închide navigarea" : "Deschide navigarea"}</span>
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div
          ref={panelRef}
          id="mobile-navigation"
          className="absolute inset-x-0 top-[var(--header-height)] z-40 border-b border-zinc-200 bg-white px-4 py-3 text-sm font-semibold text-zinc-800 shadow-lg"
        >
          <nav aria-label="Navigare principală" className="flex flex-col [&_a]:py-3">
            <PrimaryLinks onNavigate={() => setOpen(false)} />
          </nav>
        </div>
      )}
    </div>
  );
}

function SkipLink() {
  return (
    <a
      href="#main-content"
      onClick={(event) => {
        const content = document.getElementById("main-content");
        if (!content) return;
        // Keep the document's navigation fragment while moving keyboard focus.
        event.preventDefault();
        content.focus({ preventScroll: true });
        content.scrollIntoView({ block: "start" });
      }}
      className="fixed left-3 z-[60] -translate-y-full rounded-b bg-zinc-950 px-4 py-2 text-sm font-semibold text-white shadow-lg transition-transform focus-visible:translate-y-0"
    >
      Sari la conținut
    </a>
  );
}

function SiteBar() {
  const pathname = usePathname();
  return (
    <>
      <SkipLink />
      <header className="fixed inset-x-0 top-0 z-50 flex h-[var(--header-height)] items-center justify-between border-b border-zinc-200 bg-white px-4 text-zinc-950 shadow-sm sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-6">
          <Link
            href="/"
            className="shrink-0 text-xs font-bold uppercase tracking-[0.16em] text-emerald-800 transition hover:text-emerald-950"
          >
            iabacu
          </Link>
          <nav aria-label="Navigare principală" className="hidden items-center gap-4 text-sm font-semibold text-zinc-700 lg:flex">
            <PrimaryLinks />
          </nav>
        </div>
        <MobileMenu key={pathname} />
      </header>
      <div className="h-[var(--header-height)] shrink-0" aria-hidden="true" />
    </>
  );
}

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteBar />
      <div id="main-content" tabIndex={-1}>{children}</div>
    </>
  );
}
