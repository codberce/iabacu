import { copyFileSync, cpSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const source = dirname(fileURLToPath(import.meta.resolve("pdfjs-dist/package.json")));
const target = "public/pdfjs";
mkdirSync(target, { recursive: true });
const scripts = ["pdf.min.mjs", "pdf.worker.min.mjs"];
for (const name of scripts) copyFileSync(join(source, "build", name), join(target, name));
const fonts = join(source, "standard_fonts");
cpSync(fonts, join(target, "standard_fonts"), { recursive: true });
const files = [...scripts, ...readdirSync(fonts).filter((name) => /\.(ttf|pfb)$/.test(name))
  .map((name) => `standard_fonts/${name}`)];
writeFileSync(join(target, "assets.json"), JSON.stringify(files.map((file) => `/pdfjs/${file}`)));
