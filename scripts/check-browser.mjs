// Run against an already-built, running instance. No accounts or external writes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { corrections } from "./rubric-corrections.mjs";

const baseURL = process.env.BASE_URL ?? "http://localhost:3000";
const output = process.env.SCREENSHOT_DIR;
if (output) await mkdir(output, { recursive: true });
const model = "/exam/matematica-2027-model-mate-info";
const en = "/exam/en-matematica-2026-simulation-nationala-martie";
const platform = "/exam/olimpiada-informatica-locala-2026-5-4098";
const olympiad = "/olimpiade/olimpiada-de-matematica";
const documentId = "nationala-2026-clasa-10-clasa-a-10-a-subiecte-si-solutii-288d2a54";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
  args: process.env.CDN_IP ? [`--host-resolver-rules=MAP cdn.iabacu.ro ${process.env.CDN_IP}`] : [],
});

async function check(mobile) {
  const size = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const ctx = await browser.newContext({ baseURL, viewport: size, isMobile: mobile, hasTouch: mobile });
  ctx.setDefaultTimeout(15000);
  const errors = [];
  ctx.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));
  ctx.on("console", (msg) => {
    if (/hydration|ChunkLoadError|standardFontDataUrl|interest-cohort/i.test(msg.text())) errors.push(msg.text());
  });
  ctx.on("response", (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
    if (response.request().resourceType() === "script" && /clerk/i.test(response.url())) errors.push(response.url());
  });
  const page = await ctx.newPage();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const shot = async (target, key) => {
    assert(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${key} overflows`);
    if (output) await target.screenshot({ path: `${output}/${mobile ? "m" : "d"}${key}.png` });
  };

  await page.goto("/", { waitUntil: "networkidle" });
  const search = page.getByRole("combobox", { name: "Caută în arhivă" });
  const years = page.getByRole("link", { name: "Toți anii" });
  const searchBox = await search.boundingBox();
  const yearBox = await years.boundingBox();
  assert(searchBox && yearBox);
  assert(mobile
    ? searchBox.y >= yearBox.y + yearBox.height
    : searchBox.x >= yearBox.x + yearBox.width && Math.abs(searchBox.y - yearBox.y) < 3);
  await page.keyboard.press("/");
  assert(await search.evaluate((el) => el === document.activeElement));
  await search.fill("mate 2026");
  await page.getByRole("option").first().waitFor();
  await shot(page, "home-search");
  await search.press("Escape");
  assert.equal(await search.getAttribute("aria-expanded"), "false");
  if (mobile) {
    await button("Deschide navigarea").click();
    // The content column has a 16px gutter. Tap there to dismiss without
    // activating a link beneath the disclosure.
    await page.touchscreen.tap(3, size.height - 34);
    await button("Deschide navigarea").waitFor();
    await button("Deschide navigarea").click();
    await page.locator("#mobile-navigation").getByText("Olimpiade").click();
    await page.waitForURL("**/olimpiade");
    await button("Deschide navigarea").waitFor();
  }
  await page.goto("/matematica", { waitUntil: "networkidle" });
  if (mobile) {
    const menu = button("Materii");
    await menu.click();
    await page.getByRole("navigation", { name: "Materii" }).getByText("Română").waitFor();
    await menu.click();
    assert.equal(await menu.getAttribute("aria-expanded"), "false");
  }
  await button("Filtre").click();
  if (mobile) {
    const area = await page.getByLabel("Filtrează arhiva").boundingBox();
    assert(area && area.height < size.height / 3, "Expanded filters crowd out results");
  }
  await page.locator("#archive-more-filters select").nth(2).selectOption("Mate-Info");
  await button("Filtre").click();
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForFunction(() => document.querySelector('[aria-label="Filtrează arhiva"]').getBoundingClientRect().top === 56);

  const card = await page.locator('a[href^="/exam/"]').evaluateAll((links) =>
    links.find((link) => link.getBoundingClientRect().top > 250)?.getAttribute("href"));
  assert(card);
  await page.locator(`a[href="${card}"]`).first().click();
  await page.getByLabel("Înapoi la lista de examene").waitFor();
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await page.getByLabel("Înapoi la lista de examene").click();
  await page.waitForFunction(() => window.scrollY === 900 && location.search.includes("profile=Mate-Info"));
  assert.equal(await page.locator("#archive-more-filters select").nth(2).inputValue(), "Mate-Info");

  for (const [prefix, path] of [["subject", model], ["rubric", model + "/barem"], ["platform", platform]]) {
    await page.goto(path);
    const trigger = button("Punctaj manual");
    if (mobile && path !== platform) {
      assert(!await trigger.isVisible());
      assert(!await page.getByRole("group", { name: "Exerciții" }).isVisible());
      await button("Instrumente").click();
      await page.getByLabel("Deschide PDF").waitFor();
    }
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Punctaj manual" });
    const box = await dialog.boundingBox();
    assert(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height);
    await shot(page, prefix + "-score");
    await page.keyboard.press("Escape");
    assert(await trigger.evaluate((el) => document.activeElement === el));
    if (path === platform) {
      assert.equal(await page.locator('a[href*="/barem"]').count(), 0);
      assert.doesNotMatch(await page.locator("main").innerText(), /captură|încarcă/i);
    } else {
      if (mobile) {
        await button("Instrumente").click();
        assert(!await trigger.isVisible());
      }
      const reader = page.getByRole("region", { name: path === model ? "Subiect" : "Barem", exact: true });
      const firstPage = reader.locator('[data-pdf-page="1"]');
      await firstPage.locator("canvas").waitFor();
      const bounds = await firstPage.boundingBox();
      assert(bounds && bounds.y < size.height / 3, "Toolbar crowds out the document");
      const width = (await reader.boundingBox()).width;
      const toggle = button(path === model ? "Corector AI" : "Asistent barem");
      await toggle.click();
      await page.locator("#workspace-ai-panel").getByText("Conectare").waitFor();
      assert.equal((await reader.boundingBox()).width, width, "Guest prompt narrowed the document");
      await page.keyboard.press("Escape");
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      assert(await toggle.evaluate((el) => document.activeElement === el));
    }
  }

  for (const [id, pair] of Object.entries(corrections)) {
    const details = await (await ctx.request.get(`/api/v1/exams/${id}`)).json();
    assert(details.capabilities.canCompare && details.capabilities.canGrade && details.capabilities.canBaremChat);
    assert(!details.rubricMismatchReason);
    const legacy = {
      "informatica-2025-reserve-rezerva-iunie-iulie": "archive-informatica-1244",
      "bac-2022-autumn-sesiunea-august": "archive-matematica-153",
    }[id];
    const path = `/exam/${legacy ?? id}`;
    for (const suffix of ["", "/barem"]) {
      await page.goto(path + suffix);
      assert.equal(new URL(page.url()).pathname, `/exam/${id}${suffix}`);
      await page.locator('[data-pdf-page="1"] canvas').first().waitFor();
      assert.equal(await page.getByRole("note").count(), 0);
      assert(await button(suffix ? "Asistent barem" : "Corector AI").isVisible());
      if (!mobile && !suffix) {
        await button("Compară cu baremul").click();
        await page.locator('[aria-label="Barem"] canvas').first().waitFor();
      }
    }
    const files = [[details.baremPdfPath, pair.sha256.barem]];
    if (pair.examPdfPath) files.push([details.examPdfPath, pair.sha256.exam]);
    if (legacy) {
      const prefix = `/api/archive-pdf/${legacy.split("-").at(-1)}`;
      files.push([prefix + "/barem.pdf", pair.sha256.barem]);
      if (pair.examPdfPath) files.push([prefix + "/subject.pdf", pair.sha256.exam]);
    }
    for (const [url, expected] of files) {
      const pdf = await ctx.request.get(url);
      assert.equal(pdf.status(), 200);
      assert.equal(createHash("sha256").update(await pdf.body()).digest("hex"), expected);
    }
  }

  async function checkPage(kind, number) {
    await page.waitForFunction(({ kind, number }) => {
      const pane = document.querySelector(`section[aria-label="${kind}"]:not([hidden])`);
      const target = pane?.querySelector(`[data-pdf-page="${number}"]`);
      if (!target?.querySelector("canvas") || !target.querySelector(".pdf-text-layer span")) return false;
      const view = target.parentElement.parentElement;
      const offset = target.getBoundingClientRect().top - view.getBoundingClientRect().top;
      return Math.abs(offset) < 12 || (offset >= 0 && offset < view.clientHeight / 2 &&
        view.scrollHeight - view.clientHeight - view.scrollTop < 2);
    }, { kind, number });
    assert(await page.locator("h1").evaluate((h) => h.getBoundingClientRect().top >= 56));
  }
  await page.goto(en + "#III.6.b");
  await checkPage("Subiect", 9);
  if (!mobile) {
    await button("Compară cu baremul").click();
    await checkPage("Barem", 2);
  }
  const strip = page.getByRole("group", { name: "Exerciții" });
  await strip.getByText("I.1", { exact: true }).click();
  await checkPage("Subiect", 2);
  await strip.getByText("III.6.b", { exact: true }).click();
  await checkPage("Subiect", 9);
  if (!mobile) await checkPage("Barem", 2);
  await shot(page, "jump");
  if (mobile) {
    const links = async () => Promise.all(["Descarcă", "Sursă"].map((text) =>
      page.locator("main a").filter({ hasText: text }).first().getAttribute("href")));
    const original = await links();
    await page.getByRole("link", { name: "Barem", exact: true }).click();
    await page.waitForURL((url) => url.pathname === en + "/barem");
    await checkPage("Barem", 2);
    const paired = await links();
    assert(paired.every((url, index) => url && url !== original[index]));
    assert(await page.getByLabel("Deschide PDF").isVisible());
    assert.equal(paired[0], await page.getByLabel("Deschide PDF").getAttribute("href"));
    assert.equal(await page.locator('main [aria-current="page"]').innerText(), "Barem");
    assert.equal(await page.getByRole("group", { name: "Document afișat" }).count(), 0);
    await page.getByRole("link", { name: "Subiect", exact: true }).click();
    await checkPage("Subiect", 9);
    assert.deepEqual(await links(), original);
  }

  for (const path of ["/nationala/2026", "/document/" + documentId]) {
    await page.goto(olympiad + path);
    if (path === "/nationala/2026") await page.locator('a[href$="/nationala/2026?clasa=10"]').click();
    await page.waitForURL(`**/exam/olimpiada-10-${documentId}`);
  }
  await page.goto(olympiad + "/locala/2026/iasi");
  await page.locator('a[href$="/locala/2026/iasi?clasa=10"]').click();
  await page.waitForURL(/\/exam\/olimpiada-10-locala-2026-iasi/);
  assert.deepEqual(errors, []);
  await ctx.close();

  // Save in an isolated profile. No prior request for the paired route.
  const cold = await browser.newContext({ baseURL, viewport: size, isMobile: mobile, hasTouch: mobile });
  cold.setDefaultTimeout(20000);
  cold.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  cold.on("page", (tab) => tab.on("pageerror", (error) => errors.push(error.message)));
  const save = await cold.newPage();
  await save.goto(model);
  await save.getByText("Salvează offline", { exact: true }).click();
  await save.getByText("Salvat offline · Șterge", { exact: true }).waitFor();
  await save.close();
  await cold.setOffline(true);
  for (const suffix of ["/barem", ""]) {
    const tab = await cold.newPage();
    await tab.goto(model + suffix, { waitUntil: "domcontentloaded" });
    await tab.locator("canvas").first().waitFor();
    assert.match(await tab.getByRole("status").innerText(), suffix ? /^Barem/ : /^Subiect/);
    await tab.waitForFunction(() => {
      const canvas = document.querySelector("canvas");
      return canvas?.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data
        .some((value, i, data) => i % 4 === 0 && value < 100 && data[i + 3] > 0);
    });
    await shot(tab, suffix ? "offline-barem" : "offline");
    await tab.close();
  }
  await cold.close();
  assert.deepEqual(errors, []);
  console.log(`Passed browser checks at ${size.width}×${size.height}`);
}

try {
  await check(true);
  await check(false);
} finally {
  await browser.close();
}
