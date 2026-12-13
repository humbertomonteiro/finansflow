// Screenshots + verificação do PR D (design P3 + navegação N1).
// Requer: emuladores no ar, seed aplicado, `next start -p 3100`
// com NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1.
// Uso: node scripts/screenshots-prD.mjs
import { chromium } from "playwright-core";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EXE =
  process.env.HOME +
  "/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = path.join(__dirname, "..", "..", "screenshots-design-prD");
const BASE = "http://127.0.0.1:3100";
const trail = [];
const log = (s) => {
  trail.push(s);
  console.log(s);
};

async function login(page, email = "demo@finansflow.dev", password = "demo1234") {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard", { timeout: 20000 });
  await page.waitForTimeout(2500);
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name) });
  log(`shot: ${name}`);
}

const PAGES = [
  ["/dashboard", "dashboard"],
  ["/transactions", "transacoes"],
  ["/credit-cards", "cartoes"],
  ["/performance", "performance"],
  ["/goals", "metas"],
  ["/settings", "configuracoes"],
];

async function runPages(page, suffix) {
  for (const [route, name] of PAGES) {
    await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2200);
    await shot(page, `${name}-${suffix}.png`);
  }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: EXE });

  // ── Desktop dark ──────────────────────────────────────────
  const desktop = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  desktop.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 200));
  });
  desktop.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  await login(desktop);
  await runPages(desktop, "desktop");

  // Modal de nova transação (desktop)
  await desktop.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await desktop.waitForTimeout(1500);
  await desktop.click('button:has-text("Nova Transação")');
  await desktop.waitForTimeout(800);
  await shot(desktop, "modal-nova-transacao-desktop.png");
  await desktop.keyboard.press("Escape");
  await desktop.waitForTimeout(400);

  // ── Mobile dark ───────────────────────────────────────────
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  mobile.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 200));
  });
  mobile.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  await login(mobile);
  await runPages(mobile, "mobile");

  // FAB: visível no topo, esconde ao rolar p/ baixo, volta ao subir
  await mobile.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await mobile.waitForTimeout(2000);
  const fab = mobile.locator('button[aria-label="Nova Transação"]');
  const fabState = async () =>
    fab.evaluate((el) => ({
      opacity: getComputedStyle(el).opacity,
      ariaHidden: el.getAttribute("aria-hidden"),
      tabIndex: el.tabIndex,
    }));
  log(`FAB no topo: ${JSON.stringify(await fabState())}`);
  await shot(mobile, "fab-visivel-mobile.png");
  await mobile.evaluate(() => window.scrollTo({top: document.body.scrollHeight, behavior: 'instant'}));
  await mobile.waitForTimeout(700);
  log(`FAB após rolar p/ baixo: ${JSON.stringify(await fabState())}`);
  await shot(mobile, "transacoes-fim-da-lista-mobile.png");
  await mobile.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'}));
  await mobile.waitForTimeout(700);
  log(`FAB após voltar ao topo: ${JSON.stringify(await fabState())}`);

  // Último item livre: o fim da lista não fica atrás da barra
  const lastItemFree = await mobile.evaluate(async () => {
    window.scrollTo({top: document.body.scrollHeight, behavior: 'instant'});
    await new Promise((r) => setTimeout(r, 300));
    const items = document.querySelectorAll("main li, main [class*='rounded']");
    const last = items[items.length - 1];
    if (!last) return "sem itens";
    const rect = last.getBoundingClientRect();
    return rect.bottom <= window.innerHeight - 60
      ? `livre (bottom=${Math.round(rect.bottom)}, viewport=${window.innerHeight})`
      : `coberto (bottom=${Math.round(rect.bottom)}, viewport=${window.innerHeight})`;
  });
  log(`último item da lista: ${lastItemFree}`);

  // Teclado mobile: Tab alcança destinos e FAB; Enter abre modal
  await mobile.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await mobile.waitForTimeout(1800);
  await mobile.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'}));
  const focused = [];
  for (let i = 0; i < 40; i++) {
    await mobile.keyboard.press("Tab");
    const info = await mobile.evaluate(() => {
      const el = document.activeElement;
      if (!el) return null;
      return {
        tag: el.tagName,
        label:
          el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 30),
        href: el.getAttribute("href"),
      };
    });
    if (info) focused.push(info);
    if (info?.label === "Nova Transação") break;
  }
  const navHrefs = focused.map((f) => f.href).filter(Boolean);
  log(
    `Tab alcançou destinos: ${["/dashboard", "/transactions", "/credit-cards", "/performance", "/goals"].every((h) => navHrefs.includes(h))} (${navHrefs.join(", ")})`
  );
  const fabFocused = focused.some((f) => f.label === "Nova Transação");
  log(`Tab alcançou o FAB: ${fabFocused}`);
  if (fabFocused) {
    await mobile.keyboard.press("Enter");
    await mobile.waitForTimeout(800);
    const dialogOpen = await mobile.evaluate(
      () => !!document.querySelector('[role="dialog"]')
    );
    log(`Enter no FAB abriu o modal: ${dialogOpen}`);
    await shot(mobile, "modal-nova-transacao-mobile.png");
    // Foco preso: tabular 15x sem sair do diálogo
    let trapped = true;
    for (let i = 0; i < 15; i++) {
      await mobile.keyboard.press("Tab");
      const inside = await mobile.evaluate(() => {
        const dlg = document.querySelector('[role="dialog"]');
        return dlg ? dlg.contains(document.activeElement) : false;
      });
      if (!inside) trapped = false;
    }
    log(`foco preso no modal (15 Tabs): ${trapped}`);
    await mobile.keyboard.press("Escape");
    await mobile.waitForTimeout(400);
    const backToFab = await mobile.evaluate(
      () => document.activeElement?.getAttribute("aria-label")
    );
    log(`Esc fechou e foco voltou para: ${backToFab}`);
  }

  // Badge "Vence em breve" sem sobrepor o valor (390px)
  await mobile.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await mobile.waitForTimeout(2000);
  const badgeOverlap = await mobile.evaluate(() => {
    const badge = [...document.querySelectorAll("span")].find((el) =>
      el.textContent?.includes("Vence em breve")
    );
    if (!badge) return "badge não encontrado nesta tela";
    const li = badge.closest("li");
    const value = li?.querySelector("p.money, p[class*='font-semibold']");
    if (!value) return "valor não encontrado";
    const b = badge.getBoundingClientRect();
    const v = value.getBoundingClientRect();
    const overlap =
      b.left < v.right && b.right > v.left && b.top < v.bottom && b.bottom > v.top;
    return overlap ? "SOBREPOSTO" : "sem sobreposição";
  });
  log(`badge "Vence em breve" vs valor: ${badgeOverlap}`);

  // ── Tema claro (2 telas, desktop + mobile) ────────────────
  await desktop.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await desktop.waitForTimeout(1500);
  await desktop.click('button[aria-label="Ativar modo claro"]');
  await desktop.waitForTimeout(800);
  await shot(desktop, "claro-dashboard-desktop.png");
  await desktop.goto(`${BASE}/performance`, { waitUntil: "domcontentloaded" });
  await desktop.waitForTimeout(2200);
  await shot(desktop, "claro-performance-desktop.png");

  await mobile.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await mobile.waitForTimeout(1500);
  await mobile.click('button[aria-label="Ativar modo claro"]:visible');
  await mobile.waitForTimeout(800);
  await shot(mobile, "claro-dashboard-mobile.png");
  await mobile.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await mobile.waitForTimeout(2000);
  await shot(mobile, "claro-transacoes-mobile.png");

  log(`erros de console: ${errors.length}`);
  errors.slice(0, 10).forEach((e) => log(`  console: ${e}`));

  await browser.close();
  fs.writeFileSync(path.join(OUT, "verificacao-prD.txt"), trail.join("\n") + "\n");
  console.log("fim");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
