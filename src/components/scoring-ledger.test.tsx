import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import exams from "@/data/exams.json";
import { examSchema } from "@/lib/schemas";
import { buildScoringLedger } from "@/lib/scoring-ledger";
import { ScoringLedger } from "./scoring-ledger";

afterEach(cleanup);

const initial = buildScoringLedger(
  examSchema.parse(exams[0]),
  {
    totalScore: 8,
    rawPoints: 80,
    confidence: 0.9,
    unclearWorkWarnings: [],
    manualReviewNotes: [],
    breakdown: ["Subiectul I", "Subiectul II", "Subiectul III", "Subiectul III", "Oficiu"].map(
      (section, i) => ({
        section,
        item: String(i + 1),
        maxPoints: [30, 30, 15, 15, 10][i],
        awardedPoints: [10, 30, 15, 15, 10][i],
        feedback: "Calcul.",
        confidence: i === 0 ? 0.3 : 1,
        studentEvidence: i === 0 ? "Poza 2 și Poza 99, x=1" : "Poza 1",
        rubricEvidence: "Egalitate.",
      }),
    ),
  },
  { imageCount: 2 },
);

it("opens only valid photo references and jumps to the matching criterion", () => {
  const photo = vi.fn();
  const barem = vi.fn();
  render(
    <ScoringLedger ledger={initial} onChangeLedger={vi.fn()} onInspectPhoto={photo} onInspectBarem={barem} />,
  );
  fireEvent.click(screen.getAllByText("Barem și lucrare")[0]);
  expect(screen.getAllByText("Egalitate.")[0]).toBeVisible();
  expect(screen.getByText(/x=1/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Poza 2" }));
  expect(screen.queryByRole("button", { name: "Poza 99" })).not.toBeInTheDocument();
  fireEvent.click(screen.getAllByRole("button", { name: "Vezi în barem" })[0]);
  expect(photo).toHaveBeenCalledWith(2);
  expect(barem).toHaveBeenCalledWith("Subiectul I 1");
});

it("renders controlled adjustments and the original AI award without unlocking automatic points", () => {
  function Controlled() {
    const [ledger, setLedger] = useState(initial);
    return <ScoringLedger ledger={ledger} onChangeLedger={setLedger} />;
  }
  render(<Controlled />);
  expect(screen.getAllByRole("spinbutton")).toHaveLength(4);
  expect(screen.getByText(/0 unități AI/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Confirmă varianta corectă/ }));
  expect(screen.getByText(/Confirmat de tine · AI a acordat 10 p/)).toBeVisible();
  expect(screen.getByText("Nota 10")).toBeVisible();
  const input = screen.getByLabelText("Punctaj pentru Subiectul I 1");
  fireEvent.change(input, { target: { value: "12.5" } });
  expect(screen.getByText(/Ajustat de tine/)).toBeVisible();
  expect(screen.getByText("Nota 8,25")).toBeVisible();
  expect(screen.getByText(/care nu face parte/)).toBeVisible();
});
