// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkedPairHashes, corrections, validatePair } from "./rubric-corrections.mjs";

describe("marking scheme provenance", () => {
  it.each([
    ["Varianta 7", "Varianta 1"],
    ["Model", "Simulare"],
  ])("rejects a %s paper paired with a %s answer key", (subjectText, baremText) => {
    expect(() => validatePair({ id: "another-paper" }, { subjectText, baremText }))
      .toThrow("document labels disagree");
  });

  it("only compares unambiguous labels in the header", () => {
    expect(() => validatePair({ id: "older-paper" }, {
      subjectText: "Model", baremText: "Exemplu de simulare\n" + "\n".repeat(20) + "Varianta 1",
    })).not.toThrow();
  });

  it.each(Object.keys(corrections))("refuses a changed source or stale grading text for %s", (id) => {
    const pair = corrections[id];
    const rubric = readFileSync("public" + pair.baremPdfPath);
    const subject = readFileSync("public" + pair.baremPdfPath.replace("-barem.pdf", "-subiect.pdf"));
    expect(checkedPairHashes(id, subject, rubric)).toEqual(pair.sha256);
    expect(() => checkedPairHashes(id, subject, subject)).toThrow("source documents changed");
    expect(() => checkedPairHashes(id, rubric, rubric)).toThrow("source documents changed");
    expect(() => validatePair({ id, ...pair }, { subjectText: "", baremText: "Old text" }))
      .toThrow("extracted text changed");
  });
});
