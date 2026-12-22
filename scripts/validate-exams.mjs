import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { corrections, validatePair } from "./rubric-corrections.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifests = [
  ["src/data/exams.json", "matematica", 40],
  ["src/data/exams-romana.json", "romana", 1],
  ["src/data/exams-fizica.json", "fizica", 1],
  ["src/data/exams-informatica.json", "informatica", 1],
  ["src/data/exams-evaluare-nationala-matematica.json", "matematica", 1, "evaluare-nationala"],
  ["src/data/exams-evaluare-nationala-romana.json", "romana", 1, "evaluare-nationala"],
];
const required = [
  "id",
  "year",
  "profile",
  "language",
  "sessionType",
  "sessionLabel",
  "examPdfPath",
  "baremPdfPath",
  "contextPath",
  "sourceUrl",
  "baremSourceUrl",
  "sourceKind",
  "sha256",
];

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

let skippedOfflinePdfs = 0;

async function validatePdf(repoPath, expectedSha, examId) {
  const absolutePath = path.join(root, "public", repoPath.replace(/^\//, ""));
  let bytes;
  try {
    bytes = await readFile(absolutePath);
  } catch (error) {
    const requiredInRepo =
      repoPath.startsWith("/exams/2027/") || Object.hasOwn(corrections, examId);
    if (error?.code === "ENOENT" && !requiredInRepo) {
      skippedOfflinePdfs += 1;
      return;
    }
    throw error;
  }
  if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    throw new Error(`${examId} has an invalid PDF at ${repoPath}`);
  }
  if (sha256(bytes) !== expectedSha) {
    throw new Error(`${examId} checksum mismatch at ${repoPath}`);
  }
}

const ids = new Set();
let total = 0;

for (const [manifestPath, expectedSubject, minimum, category = "bac"] of manifests) {
  const exams = JSON.parse(await readFile(path.join(root, manifestPath), "utf8"));
  if (!Array.isArray(exams) || exams.length < minimum) {
    throw new Error(`${manifestPath}: expected at least ${minimum}, found ${exams.length}`);
  }

  const pairs = new Map();
  for (const exam of exams) {
    for (const key of required) {
      if (!(key in exam)) throw new Error(`${exam.id ?? "unknown"} missing ${key}`);
    }
    if (ids.has(exam.id)) throw new Error(`Duplicate exam id ${exam.id}`);
    ids.add(exam.id);
    if ((exam.category ?? "bac") !== category) throw new Error(`${exam.id} wrong category`);
    if ((exam.subject ?? "matematica") !== expectedSubject) {
      throw new Error(`${exam.id} wrong subject`);
    }
    if (exam.language !== "LRO") throw new Error(`${exam.id} wrong language`);
    if (!/^https?:\/\//.test(exam.sourceUrl)) throw new Error(`${exam.id} bad source`);
    if (!/^https?:\/\//.test(exam.baremSourceUrl)) throw new Error(`${exam.id} bad barem source`);
    if (!exam.sha256.exam || !exam.sha256.barem) {
      throw new Error(`${exam.id} missing checksums`);
    }

    await Promise.all([
      validatePdf(exam.examPdfPath, exam.sha256.exam, exam.id),
      validatePdf(exam.baremPdfPath, exam.sha256.barem, exam.id),
    ]);
    const context = JSON.parse(
      await readFile(path.join(root, exam.contextPath), "utf8"),
    );
    if (context.examId !== exam.id) throw new Error(`${exam.id} wrong context`);
    validatePair(exam, context);
    const key = `${exam.year}:${exam.profile}:${exam.sha256.exam}:${exam.sha256.barem}`;
    const previous = pairs.get(key);
    if (previous && previous.sessionType !== exam.sessionType) {
      throw new Error(`${exam.id} and ${previous.id} use identical documents for different sessions`);
    }
    pairs.set(key, exam);
    await stat(path.join(root, exam.contextPath));
  }

  total += exams.length;
  console.log(`Validated ${exams.length} ${category} ${expectedSubject} exams.`);
}

for (const id of Object.keys(corrections)) {
  if (!ids.has(id)) throw new Error(`Missing corrected exam ${id}`);
}

if (skippedOfflinePdfs > 0) {
  console.log(`Skipped ${skippedOfflinePdfs} optional offline PDFs not installed locally.`);
}
console.log(`Validated ${total} exams across ${manifests.length} manifests.`);
