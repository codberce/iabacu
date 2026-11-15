import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const base = "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/";
const cache = path.join(root, ".cache", "bac-2027-models");
const output = path.join(root, "public/exams/2027");
const contexts = "src/data/exam-text/official-2027";
// Explicit profiles keep filenames, subjects and shared informatics rubrics unambiguous.
const groups = [
  ["E_a_Limba_si_literatura_romana_modele", "romana", [
    ["real-tehnologic", "Real-Tehnologic", "E_a_romana_real_tehn_2027"],
    ["uman-pedagogic", "Uman-Pedagogic", "E_a_romana_uman_ped_2027"],
  ]],
  ["E_a_Limba_si_literatura_romana__pt_minoritatea_maghiara_modele", "romana", [
    ...["tehnologic", "teoretic_real", "teoretic_umanist"].map((p) => [
      `minoritatea-maghiara-${p.replaceAll("_", "-")}`,
      `Minoritatea maghiară · ${{ tehnologic: "Tehnologic", teoretic_real: "Real", teoretic_umanist: "Uman-Pedagogic" }[p]}`,
      `E_a_romana_pentru_minoritatea_maghiara_var_model_${p}_2027.pdf`,
      `E_a_romana_pentru_minoritatea_maghiara_bar_model_${p}_2027.pdf`,
    ]),
  ]],
  ["E_c_Matematica_modele", "matematica", [
    ["mate-info", "M_mate-info", "E_c_matematica_M_mate-info_2027"],
    ["stiintele-naturii", "Științele Naturii", "E_c_matematica_M_st-nat_2027"],
    ["tehnologic", "Tehnologic", "E_c_matematica_M_tehnologic_2027"],
    ["pedagogic", "Pedagogic", "E_c_matematica_M_pedagogic_2027"],
  ]],
  ["E_c_Istorie_model", "istorie", [["general", "General", "E_c_istorie_2027"]]],
  ["E_d_Anatomie_Biologie_modele", "biologie", [
    ["anatomie-fiziologie", "Anatomie și Fiziologie", "E_d_anat_fiz_gen_ec_um_2027"],
    ["vegetala-animala", "Vegetală și Animală", "E_d_bio_veg_anim_2027"],
  ]],
  ["E_d_Chimie_modele", "chimie", [
    ["anorganica", "Anorganică", "E_d_chimie_anorganica_2027"],
    ["organica", "Organică", "E_d_chimie_organica_2027"],
  ]],
  ["E_d_Fizica_modele", "fizica", [
    ["teoretic-vocational", "F_fizica_teoretic_vocational", "E_d_fizica_teoretic_vocational_2027"],
    ["tehnologic", "Tehnologic", "E_d_fizica_tehnologic_2027"],
  ]],
  ["E_d_Geografie_model", "geografie", [["general", "General", "E_d_geografie_2027"]]],
  ["E_d_Informatica_modele", "informatica", [
    ...["MI", "SN"].flatMap((p) => ["C", "Pascal"].map((lang) => [
      `${p.toLowerCase()}-${lang === "C" ? "c-cpp" : "pascal"}`,
      `${p === "MI" ? "Mate-Info (MI)" : "Științele Naturii (SN)"}, ${lang === "C" ? "C/C++" : lang}`,
      `E_d_Informatica_2027_sp_${p}_${lang}_var_model.pdf`,
      `E_d_informatica_2027_sp_${p}_bar_model.pdf`,
    ])),
  ]],
  ...["economie", "filosofie", "logica", "psihologie", "sociologie"].map((s) => [
    "E_d_Socio_umane_modele", s, [["general", "General", `E_d_${s}_2027`]],
  ]),
];
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function archive(name) {
  const target = path.join(cache, name);
  try { await readFile(target); } catch {
    const response = await fetch(`${base}probescrise/${name}`);
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    await writeFile(target, Buffer.from(await response.arrayBuffer()));
  }
  return target;
}
function entries(zip) {
  return execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).trim().split("\n");
}
function extract(zip, name) {
  const entry = entries(zip).find((e) => path.basename(e) === name);
  if (!entry) throw new Error(`Missing ${name} in ${zip}`);
  const bytes = execFileSync("unzip", ["-p", zip, entry], { maxBuffer: 20 * 1024 * 1024 });
  if (bytes.subarray(0, 5).toString() !== "%PDF-") throw new Error(`Invalid PDF: ${entry}`);
  return bytes;
}
const text = (file) => execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" })
  .replace(/\f/g, "\n\n--- page ---\n\n").trim();
await Promise.all([cache, output, path.join(root, contexts)].map((dir) => mkdir(dir, { recursive: true })));
const manifests = new Map();
let order = 0;
for (const [group, subject, profiles] of groups) {
  const zipName = `Bac_2027_${group}.zip`;
  const zip = await archive(zipName);
  for (const [slug, profile, filename, rubric] of profiles) {
    const id = `${subject}-2027-model-${slug}`;
    const exam = rubric ? filename : `${filename}_var_model.pdf`;
    const barem = rubric ?? `${filename}_bar_model.pdf`;
    const examBytes = extract(zip, exam);
    const baremBytes = extract(zip, barem);
    const examPath = `/exams/2027/${id}-subiect.pdf`;
    const baremPath = `/exams/2027/${id}-barem.pdf`;
    await writeFile(path.join(root, "public", examPath), examBytes);
    await writeFile(path.join(root, "public", baremPath), baremBytes);
    const subjectText = text(path.join(root, "public", examPath));
    const baremText = text(path.join(root, "public", baremPath));
    if (![subjectText, baremText].every((t) => t.includes("2027"))) throw new Error(`Wrong year: ${id}`);
    const contextPath = `${contexts}/${id}.json`;
    await writeFile(path.join(root, contextPath), `${JSON.stringify({ examId: id, subjectText, baremText }, null, 2)}\n`);
    const primary = { romana: "real-tehnologic", matematica: "mate-info", fizica: "teoretic-vocational", informatica: "mi-c-cpp" }[subject] === slug;
    const manifestPath = primary ? `src/data/${subject === "matematica" ? "exams" : `exams-${subject}`}.json` : `src/data/archive-${subject}.json`;
    if (!manifests.has(manifestPath)) manifests.set(manifestPath, JSON.parse(await readFile(path.join(root, manifestPath), "utf8")));
    const manifest = manifests.get(manifestPath);
    const record = {
      id, subject, year: 2027, order: order++, profile, language: "LRO", sessionType: "model",
      sessionLabel: "Model oficial", dateLabel: "1 noiembrie 2026", title: `Model oficial 2027 · ${profile}`,
      examPdfPath: examPath, baremPdfPath: baremPath, contextPath, sourceKind: "ministry",
      sourceUrl: `${base}probescrise/${zipName}#${exam}`, baremSourceUrl: `${base}probescrise/${zipName}#${barem}`,
      sha256: { exam: hash(examBytes), barem: hash(baremBytes) },
      verification: { subject: "official-source", barem: "official-source" },
    };
    const previous = manifest.findIndex((r) => r.id === id);
    if (previous < 0) manifest.unshift(record); else manifest[previous] = record;
    console.log(`Imported ${id}`);
  }
}
const routeIdsPath = path.join(root, "src/data/exam-route-ids.json");
const routeIds = new Set(JSON.parse(await readFile(routeIdsPath, "utf8")));
for (const records of manifests.values()) for (const record of records) routeIds.add(record.id);
await writeFile(routeIdsPath, `${JSON.stringify([...routeIds].toSorted(), null, 2)}\n`);
for (const [file, records] of manifests) await writeFile(path.join(root, file), `${JSON.stringify(records, null, 2)}\n`);

const nativeZipName = "Bac_2027_E_b_Limbi_materne_modele.zip";
const nativeZip = await archive(nativeZipName);
const nativeNames = { croata: "Croată", germana: "Germană", italiana: "Italiană", maghiara: "Maghiară", sarba: "Sârbă", slovaca: "Slovacă", turca: "Turcă", ucraineana: "Ucraineană" };
const motherTongue = [];
for (const entry of entries(nativeZip).filter((e) => e.endsWith("_var_model.pdf"))) {
  const filename = path.basename(entry);
  const stem = filename.replace("_var_model.pdf", "");
  const language = filename.split("_")[2];
  const title = `${nativeNames[language]}${filename.includes("real_tehn") ? " · Real-Tehnologic" : filename.includes("uman_ped") ? " · Uman-Pedagogic" : ""}`;
  const examPdfPath = `/exams/2027/${stem}-subiect.pdf`;
  const baremPdfPath = `/exams/2027/${stem}-barem.pdf`;
  const examBytes = extract(nativeZip, filename);
  const baremBytes = extract(nativeZip, filename.replace("_var_", "_bar_"));
  await writeFile(path.join(root, "public", examPdfPath), examBytes);
  await writeFile(path.join(root, "public", baremPdfPath), baremBytes);
  motherTongue.push({ title, examPdfPath, baremPdfPath, sourceUrl: `${base}probescrise/${nativeZipName}`, sha256: { exam: hash(examBytes), barem: hash(baremBytes) } });
}
const competencies = [
  {
    "title": "A Competențe lingvistice limba română",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_A_Limba_romana_oral_model.zip"
  },
  {
    "title": "B Competențe lingvistice limba maternă",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_B_Limba_materna_oral_model.zip"
  },
  {
    "title": "C Competențe lingvistice limba chineză modernă",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_C_competente_lingvistice_model_limba_chineza.zip"
  },
  {
    "title": "C Competențe lingvistice limba ebraică modernă",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_C_Competente_lingvistice_model_limba_ebraica.zip"
  },
  {
    "title": "C Competențe lingvistice limba engleză",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_C_Competente_lingvistice_model_limba_engleza.zip"
  },
  {
    "title": "C Competențe lingvistice limba franceză",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_C_Competente_lingvistice_model_limba_franceza.zip"
  },
  {
    "title": "C Competențe lingvistice limba germană modernă",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_C_Competente_lingvistice_model_limba_germana_moderna.zip"
  },
  {
    "title": "C Competențe lingvistice limba italiană",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_C_Competente_lingvistice_model_limba_italiana.zip"
  },
  {
    "title": "C Competențe lingvistice limba japoneză",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_C_Competente_lingvistice_model_limba_japoneza.zip"
  },
  {
    "title": "C Competențe lingvistice limba portugheză",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_C_Competente_lingvistice_model_limba_portugheza.zip"
  },
  {
    "title": "C Competențe lingvistice limba rusă modernă",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_C_Competente_lingvistice_model_limba_rusa.zip"
  },
  {
    "title": "C Competențe lingvistice limba spaniolă",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_C_Competente_lingvistice_model_limba_spaniola.zip"
  },
  {
    "title": "D Competențe digitale",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_2027_D_Competente_digitale_model.zip"
  },
  {
    "title": "Bacalaureat Școli speciale de limbă germană",
    "url": "https://subiecte.edu.ro/2027/bacalaureat/modeledesubiecte/certificarecompetente/Bac_GE-RO_2027_modele.zip"
  }
];
await writeFile(path.join(root, "src/data/bac-2027-resources.json"), `${JSON.stringify({ motherTongue, competencies }, null, 2)}\n`);
console.log(`Imported ${order} subject models, ${motherTongue.length} mother-tongue models and ${competencies.length} competency archives.`);
