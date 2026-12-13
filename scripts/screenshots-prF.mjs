// Verificação do PR F: menu inferior V2 (só ícones, botão "+" fora
// da barra encostando) + detalhes da transação em duas colunas.
// Requer: emuladores no ar, seed aplicado (incl. transferência
// "Reserva do mês"), `next start -p 3100` com
// NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1 e
// NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-finansflow.
// Uso: node scripts/screenshots-prF.mjs
import { chromium } from "playwright-core";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EXE =
  process.env.HOME +
  "/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = path.join(__dirname, "..", "..", "screenshots-menu-v2-prF");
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

async function navAudit(page) {
  return page.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="Navegação principal"]');
    const links = [...nav.querySelectorAll("a")];
    const btn = nav.querySelector('button[aria-label="Nova Transação"]');
    const navR = nav.getBoundingClientRect();
    const btnR = btn.getBoundingClientRect();
    const metasIcon = links[links.length - 1].querySelector("svg").getBoundingClientRect();
    return {
      items: links.map((a) => ({
        label: a.getAttribute("aria-label"),
        text: a.textContent.replace(/\d+\s*alertas?/g, "").trim(),
        current: a.getAttribute("aria-current"),
        w: Math.round(a.getBoundingClientRect().width),
        h: Math.round(a.getBoundingClientRect().height),
      })),
      barH: Math.round(navR.height),
      btn: { w: Math.round(btnR.width), h: Math.round(btnR.height) },
      gapBtnToBarTop: Math.round(navR.top - btnR.bottom),
      btnOverlapsMetasIcon: !(
        btnR.bottom <= metasIcon.top ||
        btnR.top >= metasIcon.bottom ||
        btnR.right <= metasIcon.left ||
        btnR.left >= metasIcon.right
      ),
    };
  });
}

async function expandByText(page, text) {
  const row = page.locator(`[role="button"][aria-label*="${text}"]`).first();
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await page.waitForTimeout(700);
}

async function detailPairs(page) {
  return page.evaluate(() => {
    const dl = document.querySelector("dl");
    if (!dl) return null;
    const cells = [...dl.children].map((c) => {
      const r = c.getBoundingClientRect();
      return {
        label: c.querySelector("dt")?.textContent.trim(),
        value: c.querySelector("dd")?.textContent.trim(),
        x: Math.round(r.x),
        y: Math.round(r.y),
      };
    });
    return { cols: new Set(cells.map((c) => c.x)).size, cells };
  });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: EXE });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 200));
  });
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));

  await login(page);

  // ── Menu V2 nas 6 páginas ──────────────────────────────
  const pages = [
    ["/dashboard", "dashboard-menu-v2-mobile.png"],
    ["/transactions", "transacoes-menu-v2-mobile.png"],
    ["/credit-cards", "cartoes-menu-v2-mobile.png"],
    ["/performance", "performance-menu-v2-mobile.png"],
    ["/goals", "metas-menu-v2-mobile.png"],
    ["/settings", "configuracoes-menu-v2-mobile.png"],
  ];
  for (const [route, name] of pages) {
    await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2200);
    await shot(page, name);
  }
  const audit = await navAudit(page);
  log(`nav: ${JSON.stringify(audit)}`);
  log(`sem rótulos visíveis: ${audit.items.every((i) => i.text === "")}`);
  log(
    `aria-labels: ${audit.items.map((i) => i.label).join(", ")}`
  );
  log(`alvos >=48px de altura: ${audit.items.every((i) => i.h >= 48)}`);
  log(`botão 56px: ${audit.btn.w === 56 && audit.btn.h === 56}`);
  log(`gap botão→barra: ${audit.gapBtnToBarTop}px (esperado 2)`);
  log(`botão não cobre ícone do Metas: ${!audit.btnOverlapsMetasIcon}`);

  // ── Detalhes em duas colunas ───────────────────────────
  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);

  await expandByText(page, "Mercado");
  let d = await detailPairs(page);
  log(`Mercado (comum): colunas=${d.cols} ${JSON.stringify(d.cells)}`);
  await shot(page, "detalhe-comum-duas-colunas-mobile.png");

  await expandByText(page, "Celular");
  d = await detailPairs(page);
  log(`Celular (parcelada): colunas=${d.cols} ${JSON.stringify(d.cells)}`);
  await shot(page, "detalhe-parcelada-duas-colunas-mobile.png");

  await expandByText(page, "Reserva do mês");
  d = await detailPairs(page);
  log(`Transferência: colunas=${d.cols} ${JSON.stringify(d.cells)}`);
  log(
    `Origem|Destino lado a lado: ${
      d.cells.find((c) => c.label === "Origem")?.y ===
      d.cells.find((c) => c.label === "Destino")?.y
    }`
  );
  await shot(page, "detalhe-transferencia-duas-colunas-mobile.png");

  await page.goto(`${BASE}/credit-cards`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  await expandByText(page, "Notebook");
  d = await detailPairs(page);
  log(`Cartão Notebook: colunas=${d.cols} ${JSON.stringify(d.cells)}`);
  await shot(page, "detalhe-cartao-duas-colunas-mobile.png");

  // ── Teclado ────────────────────────────────────────────
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const focusTrail = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(() => {
      const el = document.activeElement;
      const nav = document.querySelector('nav[aria-label="Navegação principal"]');
      if (!nav || !nav.contains(el)) return null;
      const cs = getComputedStyle(el);
      return {
        label: el.getAttribute("aria-label"),
        outline: `${cs.outlineWidth} ${cs.outlineStyle}`,
      };
    });
    if (f) focusTrail.push(f);
    if (focusTrail.length >= 6) break;
  }
  log(`foco no menu (Tab): ${JSON.stringify(focusTrail)}`);

  // Abrir formulário pelo "+" e fechar com Esc → foco volta ao "+"
  await page.click('button[aria-label="Nova Transação"]');
  await page.waitForTimeout(800);
  await shot(page, "formulario-pelo-menu-v2-mobile.png");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  const back = await page.evaluate(
    () => document.activeElement?.getAttribute("aria-label")
  );
  log(`foco após Esc: ${back}`);

  log(`erros de console: ${errors.length}${errors.length ? " " + JSON.stringify(errors.slice(0, 5)) : ""}`);
  fs.writeFileSync(path.join(OUT, "verificacao-prF.txt"), trail.join("\n") + "\n");
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
