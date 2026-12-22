import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ArchiveSearchIndex } from "@/lib/cross-archive-search";
import { QuickArchiveSearch } from "./quick-archive-search";

const index: ArchiveSearchIndex = {
  courses: [{ archive: "bac", subject: "matematica", title: "Matematică · Mate-Info", profile: "Mate-Info" }],
  papers: [
    ["model", 2027, 0, "model", "Model oficial"],
    ["final", 2026, 0, "final", "Sesiunea iunie"],
  ],
  exercises: { model: [["III.2.b", 2, "matricea este inversabila"]] },
};

function mockIndex() {
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => index });
  vi.stubGlobal("fetch", request);
  return request;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("QuickArchiveSearch", () => {
  it("only requests the index on first focus and ignores slash inside editable fields", async () => {
    const request = mockIndex();
    render(<><input aria-label="Alt câmp" /><textarea /><QuickArchiveSearch /></>);
    const input = screen.getByRole("combobox");
    for (const field of screen.getAllByRole("textbox")) {
      field.focus();
      fireEvent.keyDown(field, { key: "/" });
      expect(field).toHaveFocus();
    }
    fireEvent.keyDown(document, { key: "/", ctrlKey: true });
    expect(request).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "/" });
    expect(input).toHaveFocus();
    expect(request).toHaveBeenCalledWith("/search/archive-search-index.json");
    fireEvent.change(input, { target: { value: "mate" } });
    expect(await screen.findAllByRole("option", undefined, { timeout: 3000 })).toHaveLength(2);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("keeps keyboard selection and the opened URL in sync, then clears with Escape", async () => {
    mockIndex();
    render(<QuickArchiveSearch />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "mate" } });
    const [first, second] = await screen.findAllByRole("option", undefined, { timeout: 3000 });
    expect(first).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveAttribute("aria-activedescendant", second.id);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", first.id);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(second).toHaveAttribute("href", "/exam/final");
    const open = vi.fn((event: Event) => event.preventDefault());
    second.addEventListener("click", open);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(open).toHaveBeenCalledOnce();
    fireEvent.change(input, { target: { value: "matrice inversabilă" } });
    const exercise = screen.getByRole("option");
    expect(exercise).toHaveAttribute("href", "/exam/model#III.2.b");
    expect(exercise).toHaveTextContent("III.2.b · pag. 2");
    expect(exercise).toHaveTextContent("matricea este inversabila");
    expect(exercise).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("recovers from a failed fetch and closes the list when focus leaves", async () => {
    const request = mockIndex().mockResolvedValueOnce({ ok: false });
    render(<QuickArchiveSearch />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "mate" } });
    expect(await screen.findByText(/nu s-a încărcat/)).toBeInTheDocument();
    fireEvent.blur(input);
    fireEvent.focus(input);
    expect(request).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
    fireEvent.blur(input);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
