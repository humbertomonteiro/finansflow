// Verificação do fix da barra inferior: ancoragem ao fundo da
// viewport durante a rolagem + peso uniforme dos ícones.
// Requer: emuladores no ar, seed aplicado, `next start -p 3100`
// com NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1 e
// NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-finansflow.
// Uso: node scripts/screenshots-barra-fix.mjs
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

async function barAudit(page, label) {
  const r = await page.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="Navegação principal"]');
    const btn = nav.querySelector('button[aria-label="Nova Transação"]');
    const navR = nav.getBoundingClientRect();
    const btnR = btn.getBoundingClientRect();
    const links = [...nav.querySelectorAll("a")];
    return {
      scrollY: Math.round(window.scrollY),
      docH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
      navBottom: Math.round(navR.bottom),
      navTop: Math.round(navR.top),
      navH: Math.round(navR.height),
      gapBtnToBarTop: Math.round(navR.top - btnR.bottom),
      icons: links.map((a) => {
        const svg = a.querySelector("svg");
        return {
          label: a.getAttribute("aria-label"),
          strokeWidth: svg.getAttribute("stroke-width"),
          current: a.getAttribute("aria-current"),
        };
      }),
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  log(
    `${label}: scrollY=${r.scrollY} docH=${r.docH} innerH=${r.innerH} navBottom=${r.navBottom} navTop=${r.navTop} navH=${r.navH} gapBtn=${r.gapBtnToBarTop} overflowX=${r.overflowX}`
  );
  log(`${label} icones: ${JSON.stringify(r.icons)}`);
  return r;
}

const browser = await chromium.launch({ executablePath: EXE });
let consoleErrors = 0;
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors++;
});
page.on("pageerror", () => consoleErrors++);
await login(page);

// Página longa: Transações
await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);
await barAudit(page, "topo");
await shot(page, "barra-topo-mobile.png");

// Meio da rolagem
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
await page.waitForTimeout(600);
await barAudit(page, "meio");
await shot(page, "barra-meio-mobile.png");

// Fim da rolagem
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await page.waitForTimeout(600);
await barAudit(page, "fim");
await shot(page, "barra-fim-mobile.png");

// Metas (página do relato) rolada
await page.goto(`${BASE}/goals`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await page.waitForTimeout(600);
await barAudit(page, "metas-fim");
await shot(page, "barra-metas-fim-mobile.png");

// Close da barra com os 5 ícones (recorte inferior da tela)
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(400);
const nav = page.locator('nav[aria-label="Navegação principal"]');
await nav.screenshot({ path: path.join(OUT, "barra-icones-close.png") });
log("shot: barra-icones-close.png");

// Desktop: sidebar com os ícones (consistência de traço)
const dpage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
dpage.on("console", (m) => {
  if (m.type() === "error") consoleErrors++;
});
await login(dpage);
await dpage.goto(`${BASE}/performance`, { waitUntil: "domcontentloaded" });
await dpage.waitForTimeout(2500);
const desk = await dpage.evaluate(() => {
  const aside = document.querySelector("aside");
  return [...aside.querySelectorAll("a svg")].map((s) =>
    s.getAttribute("stroke-width")
  );
});
log(`desktop icones stroke-width: ${JSON.stringify(desk)}`);
await shot(dpage, "menu-desktop-icones.png");

log(`console errors: ${consoleErrors}`);
await browser.close();
fs.appendFileSync(
  path.join(OUT, "verificacao.txt"),
  "\n--- barra inferior + ícones ---\n" + trail.join("\n") + "\n"
);
