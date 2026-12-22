import { onTestFinished } from "vitest";
import { KNOWN_RUBRIC_MISMATCHES } from "@/lib/document-integrity";

// Keep negative coverage independent of the current list of unresolved pairs.
export function quarantineForTest(id = "test-mismatch", reason = "Barem nepotrivit.") {
  const registry = KNOWN_RUBRIC_MISMATCHES as Map<string, string>;
  const previous = registry.get(id);
  registry.set(id, reason);
  onTestFinished(() => {
    if (previous === undefined) registry.delete(id);
    else registry.set(id, previous);
  });
  return id;
}
