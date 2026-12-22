import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SubjectToolsPanel } from "./subject-tools-panel";

afterEach(cleanup);

function open() {
  const trigger = screen.getByText("Verifică rezultatul");
  expect(trigger.closest("details")).not.toHaveAttribute("open");
  fireEvent.click(trigger);
  expect(screen.queryByText(/unități AI/)).toBeNull();
}

function enter(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

it("adds no action to unsupported subjects", () => {
  const { container } = render(<SubjectToolsPanel exam={{ subject: "istorie" }} />);
  expect(container).toBeEmptyDOMElement();
});

it("shows only the pseudocode runner and its bounded trace", () => {
  render(<SubjectToolsPanel exam={{ subject: "informatica" }} />);
  open();
  expect(screen.queryByText("Compară")).not.toBeInTheDocument();
  enter("Pseudocod cu blocuri indentate", "citește a,b\nscrie a+b");
  enter("Date de intrare", "11,2");
  fireEvent.click(screen.getByText("Rulează"));
  expect(screen.getByText("13")).toBeVisible();
  fireEvent.click(screen.getByText(/Urmărește execuția/));
  expect(screen.getByRole("table")).toBeVisible();
  enter("Pseudocod cu blocuri indentate", "scrie 1/0");
  fireEvent.click(screen.getByText("Rulează"));
  expect(screen.getByText(/Împărțire la zero/)).toBeVisible();
});

it("compares only within the domain and replaces stale results on change", () => {
  render(<SubjectToolsPanel exam={{ subject: "matematica" }} />);
  open();
  enter("Răspunsul tău", "abs(x)");
  enter("Răspunsul din barem", "x");
  fireEvent.click(screen.getByText("Compară"));
  expect(screen.getByText(/x = -1/)).toBeVisible();
  enter("Domeniu (opțional)", "x > 0");
  expect(screen.queryByText(/x = -1/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Compară"));
  expect(screen.getByText(/puncte testate/)).toBeVisible();
  expect(screen.getByText(/alte metode corecte/)).toBeVisible();
});

it("checks SI answers and grid entries without math fields", () => {
  render(<SubjectToolsPanel exam={{ subject: "fizica" }} />);
  open();
  expect(screen.queryByText("Domeniu (opțional)")).not.toBeInTheDocument();
  enter("Răspunsul tău", "1 kN");
  enter("Răspunsul din barem", "1000 N");
  fireEvent.click(screen.getByText("Compară"));
  expect(screen.getByText(/se încadrează/)).toBeVisible();
  enter("Răspunsul tău", "ABC");
  enter("Răspunsul din barem", "ADC");
  fireEvent.click(screen.getByText("Compară"));
  expect(screen.getByText(/pozițiile 2/)).toBeVisible();
});

it("renders a self-check at 400 words only for the Bac essay", () => {
  const { rerender } = render(<SubjectToolsPanel exam={{ subject: "romana" }} />);
  open();
  enter("Eseu · Subiectul III", "Cuvânt ".repeat(400));
  expect(screen.getByText(/400 cuvinte · 1 paragraf · Prag atins/)).toBeVisible();
  expect(screen.getByRole("group", { name: "Conținut · 18 p" })).toBeVisible();
  expect(screen.getByRole("group", { name: "Redactare · 12 p" })).toBeVisible();
  const spelling = screen.getByRole("checkbox", { name: /Ortografie/ });
  expect(spelling).not.toBeChecked();
  fireEvent.click(spelling);
  expect(spelling).toBeChecked();
  rerender(<SubjectToolsPanel exam={{ subject: "romana", category: "evaluare-nationala" }} />);
  open();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.queryByText(/400/)).not.toBeInTheDocument();
});
