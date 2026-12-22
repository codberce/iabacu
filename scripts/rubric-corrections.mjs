import { createHash } from "node:crypto";
import corrections from "../src/data/rubric-corrections.json" with { type: "json" };

export { corrections };

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

// The original mirrors supplied valid PDFs for a different session. Check
// both files before an import can overwrite a manually verified pair.
export function checkedPairHashes(id, subjectBytes, rubricBytes) {
  const pair = { exam: sha256(subjectBytes), barem: sha256(rubricBytes) };
  const expected = corrections[id]?.sha256;
  if (expected && (expected.exam !== pair.exam || expected.barem !== pair.barem)) {
    throw new Error(`${id}: source documents changed, verify the pair before importing`);
  }
  return pair;
}

// Only compare explicit header lines. Some older papers have no printed
// variant, and the body of an exercise can also contain the word "model".
function headerLabel(text) {
  return text.split("\n", 20)
    .map((line) => line.trim().toLowerCase().replace(/\s+/g, " "))
    .find((line) => /^(?:varianta \d+|simulare|model)$/.test(line));
}

export function validatePair(exam, context) {
  const subject = headerLabel(context.subjectText);
  const rubric = headerLabel(context.baremText);
  if (subject && rubric && subject !== rubric) {
    throw new Error(`${exam.id}: document labels disagree (${subject} / ${rubric})`);
  }

  const expected = corrections[exam.id];
  if (!expected) return;
  if (exam.sha256.exam !== expected.sha256.exam || exam.sha256.barem !== expected.sha256.barem ||
      exam.sourceUrl !== expected.sourceUrl || exam.baremSourceUrl !== expected.baremSourceUrl ||
      exam.baremPdfPath !== expected.baremPdfPath ||
      (expected.examPdfPath && exam.examPdfPath !== expected.examPdfPath) ||
      (expected.subjectTextSha256 && sha256(context.subjectText.replace(/\s+/g, " ").trim()) !== expected.subjectTextSha256) ||
      sha256(context.baremText.replace(/\s+/g, " ").trim()) !== expected.baremTextSha256) {
    throw new Error(`${exam.id}: corrected documents, source or extracted text changed`);
  }
}
