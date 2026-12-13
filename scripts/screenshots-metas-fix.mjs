// Verificação do fix do resumo de Metas: valores pareados responsivos
// (sem colisão em 360–390px) + trio do resumo de Transações.
// Requer: emuladores no ar, seed aplicado (valores longos:
// orçamento R$ 12.345,67 × gasto R$ 9.876,54), `next start -p 3100`
// com NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1 e
// NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-finansflow.
// Uso: node scripts/screenshots-metas-fix.mjs
import { chromium } from "playwright-core";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EXE =
  process.env.HOME +
  "/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = path.join(__dirname, "..", "..", "screenshots-metas-fix");
const BASE = "http://127.0.0.1:3100";
const trail = [];
const log = (s) => {
  trail.push(s);
  console.log(s);
};

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#email", "demo@finansflow.dev");
  await page.fill("#password", "demo1234");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard", { timeout: 20000 });
  await page.waitForTimeout(2500);
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name) });
  log(`shot: ${name}`);
}

async function metasAudit(page) {
  return page.evaluate(() => {
    const vals = [...document.querySelectorAll(".money-pair")];
    const [a, b] = vals.map((el) => el.getBoundingClientRect());
    const cs = getComputedStyle(vals[0]);
    return {
      texts: vals.map((el) => el.textContent.trim()),
      fontSize: cs.fontSize,
      wA: Math.round(a.width),
      wB: Math.round(b.width),
      gap: Math.round(b.left - a.right),
      overlap: b.left < a.right,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
}

async function trioAudit(page) {
  return page.evaluate(() => {
    const vals = [...document.querySelectorAll(".money-trio")];
    return {
      texts: vals.map((el) => el.textContent.trim()),
      fontSize: vals.length ? getComputedStyle(vals[0]).fontSize : null,
      widths: vals.map((el) => Math.round(el.getBoundingClientRect().width)),
      cellWidths: vals.map((el) =>
        Math.round(el.parentElement.getBoundingClientRect().width)
      ),
      overflow: vals.some(
        (el) =>
          el.getBoundingClientRect().width >
          el.parentElement.getBoundingClientRect().width - 32
      ),
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
}

const browser = await chromium.launch({ executablePath: EXE });
let consoleErrors = 0;

for (const width of [390, 360]) {
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    deviceScaleFactor: 2,
  });
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors++;
  });
  page.on("pageerror", () => consoleErrors++);
  await login(page);

  await page.goto(`${BASE}/goals`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const audit = await metasAudit(page);
  log(`metas ${width}px: ${JSON.stringify(audit)}`);
  await shot(page, `metas-resumo-${width}.png`);

  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const trio = await trioAudit(page);
  log(`trio transacoes ${width}px: ${JSON.stringify(trio)}`);
  await shot(page, `transacoes-resumo-${width}.png`);

  await page.close();
}

// Desktop: destaque pleno de 28px no par de Metas
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors++;
});
await login(page);
await page.goto(`${BASE}/goals`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);
log(`metas desktop: ${JSON.stringify(await metasAudit(page))}`);
await shot(page, "metas-resumo-desktop.png");

log(`console errors: ${consoleErrors}`);
await browser.close();
fs.writeFileSync(path.join(OUT, "verificacao.txt"), trail.join("\n") + "\n");
