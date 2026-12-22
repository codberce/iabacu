"use client";

import { Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { createArchiveSearch } from "@/lib/cross-archive-search";

type SearchArchive = ReturnType<typeof createArchiveSearch>;

async function loadSearch() {
  const [{ createArchiveSearch }, response] = await Promise.all([
    import("@/lib/cross-archive-search"),
    fetch("/search/archive-search-index.json"),
  ]);
  if (!response.ok) throw new Error("Index indisponibil");
  return createArchiveSearch(await response.json());
}

export function QuickArchiveSearch() {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const links = useRef<(HTMLAnchorElement | null)[]>([]);
  const pending = useRef(false);
  const [search, setSearch] = useState<SearchArchive>();
  const [failed, setFailed] = useState(false);
  const [focused, setFocused] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const open = focused && !!query.trim();
  const results = useMemo(() => open && search ? search(query) : [], [open, query, search]);

  function prepareSearch() {
    if (search || pending.current) return;
    pending.current = true;
    setFailed(false);
    loadSearch()
      .then((run) => setSearch(() => run))
      .catch(() => setFailed(true))
      .finally(() => { pending.current = false; });
  }

  useEffect(() => {
    function focusSearch(event: globalThis.KeyboardEvent) {
      if (event.key !== "/" || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey ||
          event.isComposing || (event.target instanceof Element &&
          event.target.closest('input, textarea, select, [contenteditable], [role="textbox"]'))) return;
      event.preventDefault();
      input.current?.focus();
    }
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, []);

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setQuery("");
      setActive(0);
    }
    if (!results.length) return;
    if (event.key === "Enter") {
      event.preventDefault();
      links.current[active]?.click();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const next = (active + direction + results.length) % results.length;
      setActive(next);
      links.current[next]?.scrollIntoView({ block: "nearest" });
    }
  }

  return (
    <div className="relative w-full max-w-xl" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    }}>
      <div className="flex items-center gap-3 rounded-lg border border-zinc-300 bg-white px-3 transition focus-within:border-emerald-800 focus-within:ring-2 focus-within:ring-emerald-800/15">
        <Search className="size-4 shrink-0 text-zinc-500" aria-hidden="true" />
        <input
          ref={input}
          role="combobox"
          aria-label="Caută în arhivă"
          aria-autocomplete="list"
          aria-expanded={results.length > 0}
          aria-controls={results.length ? id : undefined}
          aria-activedescendant={results.length ? `${id}-${active}` : undefined}
          autoComplete="off"
          placeholder="Materie, an sau exercițiu"
          className="h-11 min-w-0 flex-1 outline-none focus-visible:outline-none placeholder:text-zinc-500 sm:text-sm"
          value={query}
          onFocus={() => { setFocused(true); prepareSearch(); }}
          onChange={(event) => {
            prepareSearch();
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={navigate}
        />
        {!focused && <kbd className="hidden text-sm text-zinc-500 sm:block" aria-hidden="true">/</kbd>}
      </div>
      {open && (
        <div className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-[min(50dvh,24rem)] overflow-y-auto overscroll-contain rounded-lg border border-zinc-200 bg-white shadow-lg shadow-zinc-950/10">
          {results.length ? (
            <div role="listbox" id={id} aria-label="Rezultate">
              {results.map((result, index) => (
                <a
                  key={result.href}
                  ref={(link) => { links.current[index] = link; }}
                  id={`${id}-${index}`}
                  role="option"
                  aria-selected={active === index}
                  tabIndex={-1}
                  href={result.href}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setActive(index)}
                  className="block border-b border-zinc-100 px-4 py-2.5 text-sm last:border-0 aria-selected:bg-emerald-50"
                >
                  <span className="block font-medium">{result.title}</span>
                  <span className="text-xs text-zinc-600">{result.detail}</span>
                </a>
              ))}
            </div>
          ) : (
            <p role="status" className="px-4 py-3 text-sm text-zinc-600">
              {failed ? "Arhiva nu s-a încărcat. Încearcă din nou." :
                search ? "Niciun rezultat." : "Se caută…"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
