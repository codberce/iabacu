"use client";

import { useEffect } from "react";

// One return per tab, scoped to the exact filters and grade. Avoid persisting
// searches or overriding explicit fragment navigation on unrelated visits.
export function ArchivePosition({ path }: { path: string }) {
  useEffect(() => {
    const key = "iabacu:archive-position";
    let frame = 0;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (saved?.path === path && !location.hash && Number.isFinite(saved.y)) {
        frame = requestAnimationFrame(() => {
          window.scrollTo(0, saved.y);
          sessionStorage.removeItem(key);
        });
      }
    } catch { /* Storage is optional. */ }

    function remember(event: MouseEvent) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      if (!(event.target instanceof Element) || !event.target.closest('a[href^="/exam/"]')) return;
      try {
        sessionStorage.setItem(key, JSON.stringify({ path, y: window.scrollY }));
      } catch { /* Browser history still works with storage disabled. */ }
    }
    document.addEventListener("click", remember, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("click", remember, true);
    };
  }, [path]);
  return null;
}
