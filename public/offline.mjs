import { getDocument, GlobalWorkerOptions } from "/pdfjs/pdf.min.mjs";

GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
const status = document.querySelector("[role=status]");
const main = document.querySelector("main");
const link = document.querySelector("nav a");
const [, , id, kind] = location.pathname.split("/");
const barem = kind === "barem";

async function openSavedExam() {
  const cache = await caches.open("iabacu-offline-v1");
  const manifest = await cache.match("/__iabacu_offline_manifest__");
  const entry = new Map(await manifest.json()).get(id);
  const documents = entry.urls.filter((url) => url.endsWith(".pdf"));
  const file = await cache.match(documents[barem && documents.length > 1 ? 1 : 0]);
  const pdf = await getDocument({
    data: await file.arrayBuffer(),
    standardFontDataUrl: new URL("/pdfjs/standard_fonts/", location.origin).href,
  }).promise;
  if (documents.length > 1) {
    link.href = `/exam/${encodeURIComponent(id)}${barem ? "" : "/barem"}`;
    link.textContent = barem ? "Subiect" : "Barem";
    link.hidden = false;
  }
  const label = documents.length === 1 ? "Subiect și soluții" : barem ? "Barem" : "Subiect";
  document.title = `${label} · Offline · iabacu`;
  status.textContent = `${label} · ${pdf.numPages === 1 ? "O pagină" : `${pdf.numPages} pagini`}`;
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const canvas = document.createElement("canvas");
    const viewport = page.getViewport({ scale: 1440 / page.getViewport({ scale: 1 }).width });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    canvas.setAttribute("aria-label", `${label}, pagina ${number}`);
    main.append(canvas);
    await page.render({ canvas, viewport }).promise;
    page.cleanup();
  }
}

openSavedExam().catch(() => {
  status.textContent = "Documentul salvat nu se poate deschide. Reconectează-te la internet și salvează-l din nou.";
});
