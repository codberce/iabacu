"use client";

import { useState } from "react";
import {
  adjustLedgerRow,
  clarifyLedgerRow,
  type ScoringLedger as Ledger,
  type ScoringLedgerRow,
} from "@/lib/scoring-ledger";

type Props = {
  ledger: Ledger;
  onChangeLedger: (ledger: Ledger) => void;
  onInspectPhoto?: (photoIndex: number) => void;
  onInspectBarem?: (itemLabel: string) => void;
};

const provenance = {
  ai: "Estimare AI",
  "student-adjusted": "Ajustat de tine",
  "student-confirmed": "Confirmat de tine",
  "official-automatic": "Din oficiu",
};

const number = new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 2 });
const action =
  "min-h-9 font-medium underline decoration-zinc-300 underline-offset-4 hover:decoration-current";

function PointsInput({ row, onChange }: { row: ScoringLedgerRow; onChange: (points: number) => void }) {
  const [draft, setDraft] = useState<string>();
  return (
    <input
      className="w-16 rounded-md border border-zinc-300 px-1 py-1.5 text-right"
      aria-label={`Punctaj pentru ${row.label}`}
      type="number"
      inputMode="decimal"
      min={0}
      max={row.maxPoints}
      step="0.01"
      value={draft ?? row.effectivePoints}
      onChange={({ currentTarget }) => {
        setDraft(currentTarget.value);
        if (currentTarget.value && currentTarget.validity.valid) onChange(currentTarget.valueAsNumber);
      }}
      onBlur={() => setDraft(undefined)}
    />
  );
}

export function ScoringLedger({ ledger, onChangeLedger, onInspectPhoto, onInspectBarem }: Props) {
  const { confirmedMinPoints: min, confirmedMaxPoints: max } = ledger;
  return (
    <section aria-label="Punctaj pe criterii" className="text-sm text-zinc-900">
      <div aria-live="polite" className="space-y-1 tabular-nums">
        <p className="flex flex-wrap justify-between gap-2 font-semibold">
          <span>
            {ledger.reviewRequired ? "Total provizoriu" : "Total"} {number.format(ledger.totalPoints)} p
          </span>
          {ledger.grade10 != null && <span>Nota {number.format(ledger.grade10)}</span>}
        </p>
        {min !== max && (
          <p>
            Interval posibil între {number.format(min)} și {number.format(max)} p
          </p>
        )}
      </div>
      {ledger.reviewReasons.map((reason) => (
        <p className="mt-1 text-amber-900" key={reason}>
          {reason}
        </p>
      ))}
      <ul className="mt-3 divide-y divide-zinc-200 border-t border-zinc-200">
        {ledger.rows.map((row) => {
          const automatic = row.provenance === "official-automatic";
          return (
            <li key={row.id} className="space-y-1 py-3 wrap-anywhere">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{row.label}</h3>
                  <p className="text-xs text-zinc-600">
                    {provenance[row.provenance]}
                    {row.studentOverridePoints != null &&
                      ` · AI a acordat ${number.format(row.aiAwardedPoints)} p`}
                  </p>
                </div>
                <div className="shrink-0 tabular-nums">
                  {automatic ? (
                    number.format(row.effectivePoints)
                  ) : (
                    <PointsInput
                      row={row}
                      onChange={(points) => onChangeLedger(adjustLedgerRow(ledger, row.id, points))}
                    />
                  )}{" "}
                  / {number.format(row.maxPoints)} p
                </div>
              </div>
              {!automatic && (
                <details className="text-zinc-700">
                  <summary className="cursor-pointer py-1 font-medium">Barem și lucrare</summary>
                  <dl className="space-y-1">
                    <dt className="font-medium">
                      Criteriul din barem{row.rubricEvidenceRef && ` · pagina ${row.rubricEvidenceRef.page}`}
                    </dt>
                    <dd>{row.baremEvidence ?? "Criteriu neprecizat."}</dd>
                    <dt className="font-medium">În lucrare</dt>
                    <dd>{row.workEvidence ?? "Lipsește fragmentul din lucrare."}</dd>
                  </dl>
                  {row.confidence != null && (
                    <p className="mt-1 text-xs text-zinc-600">
                      Încredere în citirea lucrării · {number.format(row.confidence * 100)}%
                    </p>
                  )}
                  <p className="mt-2">{row.feedback}</p>
                  <div className="flex flex-wrap gap-x-4">
                    {onInspectPhoto &&
                      row.photoRefs.map((index) => (
                        <button
                          type="button"
                          className={action}
                          key={index}
                          onClick={() => onInspectPhoto(index)}
                        >
                          Poza {index}
                        </button>
                      ))}
                    {onInspectBarem && (
                      <button type="button" className={action} onClick={() => onInspectBarem(row.label)}>
                        Vezi în barem
                      </button>
                    )}
                  </div>
                </details>
              )}
              {row.reviewReasons.map((reason) => (
                <p className="text-amber-900" key={reason}>
                  {reason}
                </p>
              ))}
              {row.clarification && !row.clarification.answer && (
                <fieldset className="text-sm" aria-label={`Clarificare pentru ${row.label}`}>
                  <legend className="text-amber-900">Scris neclar. Verifică răspunsul · 0 unități AI</legend>
                  <div className="flex flex-wrap gap-x-4">
                    <button
                      type="button"
                      className={action}
                      onClick={() => onChangeLedger(clarifyLedgerRow(ledger, row.id, "correct"))}
                    >
                      Confirmă varianta corectă ({number.format(row.maxPoints)} p)
                    </button>
                    <button
                      type="button"
                      className={action}
                      onClick={() => onChangeLedger(clarifyLedgerRow(ledger, row.id, "incorrect"))}
                    >
                      Confirmă eroarea (0 p)
                    </button>
                  </div>
                </fieldset>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
