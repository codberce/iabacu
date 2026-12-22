"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import Link from "next/link";

import { gradeAccents } from "./grade-accents";

export type ArchiveNavItem = {
  id: string;
  label: string;
  href: string;
  accent?: string;
};

export function ArchiveNavigation({
  label,
  items,
}: {
  label: "Materii" | "Clase";
  items: ArchiveNavItem[];
}) {
  const [open, setOpen] = useState(false);
  const linksId = useId();
  if (!items.length) return null;
  const grades = label === "Clase";
  const single = items.length === 1;
  const position = "absolute right-0 -top-2 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-emerald-800";

  return (
    <nav aria-label={label}>
      {!single && (
        <button
          type="button"
          className={`${position} lg:hidden`}
          aria-expanded={open}
          aria-controls={linksId}
          onClick={() => setOpen(!open)}
        >
          {label}
          <ChevronDown className={`size-4 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      )}
      <div
        id={linksId}
        className={single ? position : `mt-5 gap-2 lg:flex lg:flex-wrap ${open ? "grid" : "hidden"} ${grades ? "grid-cols-4" : "grid-cols-2"}`}
      >
        {items.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            aria-label={grades ? `Clasa ${item.label}` : undefined}
            className={`inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium transition hover:shadow-sm lg:min-h-10 ${
              grades ? gradeAccents[Number(item.id) - 5] : item.accent
            }`}
            onClick={() => setOpen(false)}
          >
            {item.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
