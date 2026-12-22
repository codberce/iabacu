"use client";

import { useState, type ReactNode } from "react";
import { CalendarDays, Search, SlidersHorizontal, X } from "lucide-react";
import {
  archiveDefaultFilters,
  type ArchiveFilterValues,
} from "@/lib/archive-search";

export type ArchiveFilterOption = { value: string; label: string };

type ArchiveFiltersProps = {
  filters: ArchiveFilterValues;
  years: readonly number[];
  sessions: readonly ArchiveFilterOption[];
  profiles?: readonly ArchiveFilterOption[];
  searchPlaceholder?: string;
  allSessionsLabel?: string;
  defaultFilters?: ArchiveFilterValues;
  resultCount: number;
  onChange: (next: ArchiveFilterValues, options?: { debounce?: boolean }) => void;
};

export function ArchiveFilters({
  filters,
  years,
  sessions,
  profiles = [],
  searchPlaceholder = "Caută",
  allSessionsLabel = "Toate sesiunile",
  defaultFilters = archiveDefaultFilters,
  resultCount,
  onChange,
}: ArchiveFiltersProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  function update(patch: Partial<ArchiveFilterValues>, debounce = false) {
    onChange({ ...filters, ...patch }, { debounce });
  }

  const hasFilters = Object.keys(defaultFilters).some(
    (key) =>
      filters[key as keyof ArchiveFilterValues] !==
      defaultFilters[key as keyof ArchiveFilterValues],
  );

  // Give longer language and programming variants a full row on phones.
  const hasWideProfile = filters.profile.length > 17;

  return (
    <section
      aria-label="Filtrează arhiva"
      className="sticky top-[var(--header-height)] z-10 -mx-4 border-y border-zinc-200/80 bg-background px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
        <label className="col-span-2 flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-zinc-300 bg-white px-3 focus-within:ring-2 focus-within:ring-emerald-700 sm:col-span-1">
          <Search className="h-4 w-4 shrink-0 text-zinc-500" />
          <span className="sr-only">Caută examen</span>
          <input
            value={filters.q}
            onChange={(event) => {
              const value = event.target.value;
              update({ q: value }, true);
            }}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            placeholder={searchPlaceholder}
            type="search"
          />
        </label>

        <label className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl border focus-within:ring-2 focus-within:ring-emerald-700 border-zinc-300 bg-white px-2 sm:px-3 text-sm">
          <CalendarDays className="size-4 shrink-0 text-zinc-500" aria-hidden="true" />
          <span className="sr-only">Anul probei</span>
          <select
            value={filters.year}
            onChange={(event) => update({ year: event.target.value === "all" ? "all" : Number(event.target.value) })}
            className="min-w-0 w-full bg-transparent outline-none sm:w-28"
          >
            <option value="all">Toți anii</option>
            {years.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </label>

        <button
          type="button"
          aria-expanded={moreOpen}
          aria-controls="archive-more-filters"
          onClick={() => setMoreOpen((open) => !open)}
          className="inline-flex min-h-11 items-center justify-center gap-2 border border-zinc-300 bg-white px-3 text-sm font-semibold hover:border-zinc-500 aria-expanded:border-emerald-700 aria-expanded:text-emerald-900"
        >
          <SlidersHorizontal className="h-4 w-4" />
          Filtre
        </button>
      </div>

      <div id="archive-more-filters" hidden={!moreOpen} className="mt-3 grid max-h-[32dvh] grid-cols-2 gap-3 overflow-auto p-0.5 lg:grid-cols-4">
        <FilterSelect label="Sesiune" value={filters.session} options={[{ value: "all", label: allSessionsLabel }, ...sessions]} onChange={(session) => update({ session })} />
        <FilterSelect label="Progres" value={filters.progress} options={[
          { value: "all", label: "Tot progresul" },
          { value: "not-started", label: "Fără punctaj" },
          { value: "started", label: "Cu punctaj" },
          { value: "high", label: "Cel puțin 9" },
          { value: "needs-work", label: "Sub 7" },
        ]} onChange={(progress) => update({ progress })} />
        {profiles.length > 1 ? <FilterSelect label="Variantă" wide={hasWideProfile} value={filters.profile} options={[{ value: "all", label: "Toate variantele" }, ...profiles]} onChange={(profile) => update({ profile })} /> : null}
        <FilterSelect label="Sortează" wide={profiles.length < 2 || hasWideProfile} value={filters.sort} options={[
          { value: "newest", label: "Cele mai noi" },
          { value: "oldest", label: "Cele mai vechi" },
          { value: "unstarted", label: "Fără punctaj întâi" },
        ]} onChange={(sort) => update({ sort: sort as ArchiveFilterValues["sort"] })} />
      </div>

      <div className={hasFilters || moreOpen ? "mt-2 flex items-center justify-between gap-3 text-xs" : "sr-only"}>
        <span className="text-zinc-600" role="status">
          {resultCount} {resultCount === 1 ? "rezultat" : "rezultate"}
        </span>
        {hasFilters ? (
          <button
            type="button"
            onClick={() => onChange(defaultFilters)}
            className="inline-flex min-h-8 items-center gap-1.5 text-zinc-700 hover:text-zinc-950"
          >
            <X className="h-3.5 w-3.5" /> Resetează
          </button>
        ) : null}
      </div>
    </section>
  );
}

function FilterSelect({ label, wide, value, options, onChange }: {
  label: string;
  wide?: boolean;
  value: string;
  options: readonly ArchiveFilterOption[];
  onChange: (value: string) => void;
}) {
  return (
    <label className={`flex min-h-11 min-w-0 items-center rounded-xl border border-zinc-300 bg-white px-2 text-sm focus-within:ring-2 focus-within:ring-emerald-700 sm:px-3 ${wide ? "col-span-2 lg:col-span-1" : ""}`}>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="min-w-0 w-full bg-transparent outline-none">
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

// Platform results are paginated on the server. Keep native GET navigation
// for Enter and no-JS visits, and apply select changes immediately.
export function PlatformFilterForm({ action, children }: { action: string; children: ReactNode }) {
  return (
    <form
      method="get"
      action={action}
      aria-label="Filtrează probele"
      className="grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:items-end"
      onChange={(event) => {
        if (event.target instanceof HTMLSelectElement) event.currentTarget.requestSubmit();
      }}
    >
      {children}
    </form>
  );
}
