// Verificação do PR de raios: escala única de border-radius
// (card 20 · modal 24 · control 14 · inner 12) + faixa de fundo
// nos cabeçalhos de dia das transações.
// Requer: emuladores no ar, seed aplicado, `next start -p 3100`
// buildado com NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1 e
// NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-finansflow.
// Uso: node scripts/screenshots-raios.mjs
import { chromium } from "playwright-core";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EXE =
  process.env.HOME +
  "/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = path.join(__dirname, "..", "..", "screenshots-raios-dias");
const BASE = "http://127.0.0.1:3100";
const trail = [];
const log = (s) => {
  trail.push(s);
  console.log(s);
};

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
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

// Mede o border-radius computado de elementos representativos.
async function radii(page, selectors) {
  return page.evaluate((sels) => {
    const out = {};
    for (const [name, sel] of Object.entries(sels)) {
      const el = document.querySelector(sel);
      out[name] = el
        ? getComputedStyle(el).borderTopLeftRadius
        : "(não encontrado)";
    }
    return out;
  }, selectors);
}

// Contraste WCAG entre a cor do texto e o fundo da faixa de dia.
function lum(r, g, b) {
  const f = (c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function parseRgb(s) {
  const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return m ? [+m[1], +m[2], +m[3]] : null;
}
function ratio(fg, bg) {
  const a = parseRgb(fg);
  const b = parseRgb(bg);
  if (!a || !b) return null;
  const l1 = lum(...a);
  const l2 = lum(...b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return ((hi + 0.05) / (lo + 0.05)).toFixed(2);
}

async function dayHeaderAudit(page) {
  const data = await page.evaluate(() => {
    const groups = [...document.querySelectorAll("[data-date-group]")];
    const first = groups[0];
    if (!first) return null;
    const header = first.firstElementChild;
    const h3 = header.querySelector("h3");
    const total = header.querySelector("span");
    const cs = getComputedStyle(header);
    return {
      groups: groups.length,
      radius: cs.borderTopLeftRadius,
      bg: cs.backgroundColor,
      dateColor: getComputedStyle(h3).color,
      totalColor: getComputedStyle(total).color,
      pageBg: getComputedStyle(document.body).backgroundColor,
    };
  });
  if (!data) return null;
  return {
    ...data,
    contrastDate: ratio(data.dateColor, data.bg),
    contrastTotal: ratio(data.totalColor, data.bg),
  };
}

const browser = await chromium.launch({ executablePath: EXE });
const errors = [];

// ── Mobile ────────────────────────────────────────────────────
const mobile = await browser.newPage({
  viewport: { width: 390, height: 844 },
});
mobile.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
mobile.on("pageerror", (e) => errors.push(String(e)));
await login(mobile);

await shot(mobile, "dashboard-mobile.png");
log(
  "raios dashboard: " +
    JSON.stringify(
      await radii(mobile, {
        cardMetrica: '[role="button"][aria-label*="detalhes"]',
        chipIcone: '[role="button"][aria-label*="detalhes"] .w-9',
        widgetCartao: ".rounded-xl.p-5",
      })
    )
);

await mobile.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
await mobile.waitForTimeout(2500);
await mobile.locator("[data-date-group]").first().scrollIntoViewIfNeeded();
await mobile.waitForTimeout(600);
await shot(mobile, "transacoes-dias-mobile.png");
log("faixa de dia (dark): " + JSON.stringify(await dayHeaderAudit(mobile)));
log(
  "raios transacoes: " +
    JSON.stringify(
      await radii(mobile, {
        faixaDia: "[data-date-group] > div",
        trio: ".grid-cols-3",
        linhaTx: '[role="button"][aria-label*="detalhes de"]',
      })
    )
);
// Um dia expandido
const row = mobile.locator('[role="button"][aria-label*="detalhes de"]').first();
await row.scrollIntoViewIfNeeded();
await mobile.evaluate(() => window.scrollBy(0, -260));
await mobile.waitForTimeout(400);
await row.click();
await mobile.waitForTimeout(800);
await mobile.evaluate(() => window.scrollBy(0, 160));
await mobile.waitForTimeout(400);
await shot(mobile, "transacoes-dia-expandido-mobile.png");

// Formulário (modal em tela cheia) + raio dos inputs
await mobile.click('button[aria-label="Nova Transação"]');
await mobile.waitForTimeout(900);
await shot(mobile, "formulario-mobile.png");
log(
  "raios formulario: " +
    JSON.stringify(
      await radii(mobile, {
        inputValor: "#tx-amount",
        inputData: 'input[type="date"]',
        botaoPrimario: 'button[type="submit"]',
        seletorTipo: ".button-type-selector",
      })
    )
);
await mobile.keyboard.press("Escape");
await mobile.waitForTimeout(500);

for (const [route, name] of [
  ["/credit-cards", "cartoes-mobile.png"],
  ["/performance", "performance-mobile.png"],
  ["/goals", "metas-mobile.png"],
  ["/settings", "configuracoes-mobile.png"],
]) {
  await mobile.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
  await mobile.waitForTimeout(2200);
  await shot(mobile, name);
}
log(
  "raios metas: " +
    JSON.stringify(
      await radii(mobile, { resumo: ".rounded-xl.p-4", cardMeta: ".rounded-xl.p-5, .rounded-xl.p-4" })
    )
);

// Modal (detalhes de card do Dashboard)
await mobile.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
await mobile.waitForTimeout(2200);
await mobile.locator('[role="button"][aria-label*="detalhes"]').first().click();
await mobile.waitForTimeout(900);
await shot(mobile, "modal-detalhes-mobile.png");
log(
  "raios modal: " +
    JSON.stringify(
      await radii(mobile, {
        modal: '[role="dialog"]',
        caixaInterna: '[role="dialog"] .rounded-sm',
        botaoFechar: '[role="dialog"] button',
      })
    )
);
await mobile.keyboard.press("Escape");

// Tema claro: Transações + Dashboard
await mobile.evaluate(() => localStorage.setItem("theme", "light"));
await mobile.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
await mobile.waitForTimeout(2500);
await mobile.locator("[data-date-group]").first().scrollIntoViewIfNeeded();
await mobile.waitForTimeout(600);
await shot(mobile, "transacoes-dias-claro-mobile.png");
log("faixa de dia (claro): " + JSON.stringify(await dayHeaderAudit(mobile)));
await mobile.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
await mobile.waitForTimeout(2200);
await shot(mobile, "dashboard-claro-mobile.png");
await mobile.evaluate(() => localStorage.setItem("theme", "dark"));

// ── Desktop ───────────────────────────────────────────────────
const desktop = await browser.newPage({
  viewport: { width: 1280, height: 800 },
});
desktop.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
desktop.on("pageerror", (e) => errors.push(String(e)));
await login(desktop);
await shot(desktop, "dashboard-desktop.png");
await desktop.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
await desktop.waitForTimeout(2500);
await desktop.locator("[data-date-group]").first().scrollIntoViewIfNeeded();
await desktop.waitForTimeout(600);
await shot(desktop, "transacoes-dias-desktop.png");
log("faixa de dia desktop: " + JSON.stringify(await dayHeaderAudit(desktop)));
await desktop.goto(`${BASE}/credit-cards`, { waitUntil: "domcontentloaded" });
await desktop.waitForTimeout(2200);
await shot(desktop, "cartoes-desktop.png");
await desktop.goto(`${BASE}/goals`, { waitUntil: "domcontentloaded" });
await desktop.waitForTimeout(2200);
await shot(desktop, "metas-desktop.png");

log(`erros de console: ${errors.length}`);
for (const e of errors.slice(0, 10)) log(`  erro: ${e}`);
fs.writeFileSync(path.join(OUT, "verificacao.txt"), trail.join("\n") + "\n");
await browser.close();
log("fim");
