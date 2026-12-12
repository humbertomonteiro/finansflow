// Screenshots + verificação funcional do PR C (Etapa 3).
// Requer: emuladores no ar, seed aplicado, `next start -p 3100`.
// Uso: node scripts/screenshots-prC.mjs antes|depois
import { chromium } from "playwright-core";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EXE =
  process.env.HOME +
  "/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = path.join(__dirname, "..", "..", "screenshots-etapa3-prC");
const BASE = "http://127.0.0.1:3100";
const PHASE = process.argv[2] ?? "depois";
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
  await page.screenshot({ path: path.join(OUT, `${PHASE}-${name}`) });
  log(`shot: ${PHASE}-${name}`);
}

async function run(viewport, suffix) {
  const browser = await chromium.launch({ executablePath: EXE });
  const page = await browser.newPage({ viewport });
  const consoleErrors = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200));
  });
  page.on("pageerror", (e) => consoleErrors.push(String(e).slice(0, 200)));

  await login(page);
  await shot(page, `dashboard-${suffix}.png`);

  // Menu: Cartões presente e navegável
  const cardsLink = page.locator('a[href="/credit-cards"]').first();
  log(`menu Cartões visível (${suffix}): ${(await cardsLink.count()) > 0}`);

  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  await shot(page, `transacoes-${suffix}.png`);

  await page.goto(`${BASE}/performance`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  await shot(page, `performance-${suffix}.png`);

  await page.goto(`${BASE}/goals`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  await shot(page, `metas-${suffix}.png`);

  await page.goto(`${BASE}/credit-cards`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  await shot(page, `cartoes-${suffix}.png`);
  const current = await page
    .locator('a[href="/credit-cards"][aria-current="page"]')
    .count();
  log(`aria-current em Cartões (${suffix}): ${current > 0 ? "ok" : "AUSENTE"}`);

  await page.goto(`${BASE}/settings`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  await shot(page, `configuracoes-${suffix}.png`);

  if (suffix === "desktop" && PHASE === "depois") {
    // ── Verificação funcional das áreas dos warnings ──
    // 1) Dashboard: trocar de mês
    await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
    const monthBefore = await page
      .locator("h1, h2")
      .first()
      .textContent()
      .catch(() => "");
    const prevBtn = page.getByRole("button", { name: /mês anterior/i }).first();
    if ((await prevBtn.count()) > 0) {
      await prevBtn.click();
      await page.waitForTimeout(1500);
      log("dashboard: clique em mês anterior executado");
    } else {
      log("dashboard: botão mês anterior não encontrado por nome acessível");
    }
    await shot(page, "dashboard-mes-anterior-desktop.png");
    void monthBefore;

    // 2) Transações: filtrar/ordenar + abrir detalhes e editar
    await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2200);
    const sortValor = page.getByRole("button", { name: /^Valor/ }).first();
    if ((await sortValor.count()) > 0) {
      await sortValor.click();
      await page.waitForTimeout(800);
      log("transações: ordenação por valor aplicada");
    }
    const despesasChip = page.getByRole("button", { name: /Despesas/ }).first();
    if ((await despesasChip.count()) > 0) {
      await despesasChip.click();
      await page.waitForTimeout(800);
      log("transações: filtro Despesas aplicado");
    }
    await shot(page, "transacoes-filtrada-desktop.png");

    // abrir detalhes da primeira transação (botão expandir)
    const expand = page
      .getByRole("button", { name: /expandir|detalhes/i })
      .first();
    if ((await expand.count()) > 0) {
      await expand.click();
      await page.waitForTimeout(1200);
      await shot(page, "transacao-detalhes-desktop.png");
      log("transações: detalhes abertos");
      const editBtn = page.getByRole("button", { name: /editar/i }).first();
      if ((await editBtn.count()) > 0) {
        await editBtn.click();
        await page.waitForTimeout(1200);
        await shot(page, "transacao-editar-desktop.png");
        log("transações: edição aberta (formulário inicializado)");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(600);
      }
    } else {
      log("transações: botão de detalhes não encontrado");
    }

    // 3) Teclado no menu: Tab até Cartões, foco visível, Enter navega
    await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1800);
    let reached = false;
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      const href = await page.evaluate(
        () => document.activeElement?.getAttribute?.("href") ?? ""
      );
      if (href === "/credit-cards") {
        reached = true;
        break;
      }
    }
    log(`teclado: Tab alcança Cartões no menu: ${reached ? "ok" : "FALHOU"}`);
    if (reached) {
      await shot(page, "menu-foco-cartoes-desktop.png");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(1800);
      log(`teclado: Enter navegou para ${page.url()}`);
    }
  }

  log(
    `erros de console (${suffix}): ${consoleErrors.length ? JSON.stringify(consoleErrors.slice(0, 5)) : "nenhum"}`
  );
  await browser.close();
}

async function emptyStates() {
  // Usuário novo sem dados → estados vazios (cadastro pela UI cria o perfil)
  const browser = await chromium.launch({ executablePath: EXE });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(`${BASE}/register`, { waitUntil: "domcontentloaded" });
    await page.fill("#name", "Usuária Vazia");
    const emptyEmail = `vazio-${Date.now()}@finansflow.dev`;
    await page.fill("#email", emptyEmail);
    await page.fill("#password", "vazio1234");
    const confirm = page.locator("#confirmPassword");
    if ((await confirm.count()) > 0) await confirm.fill("vazio1234");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/login", { timeout: 20000 });
    await login(page, emptyEmail, "vazio1234");
    await shot(page, "vazio-dashboard-desktop.png");
    await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
    await shot(page, "vazio-transacoes-desktop.png");
    await page.goto(`${BASE}/goals`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
    await shot(page, "vazio-metas-desktop.png");
    log("empty: screenshots de estado vazio capturados");
  } catch (e) {
    log(`empty: FALHOU (${String(e).slice(0, 160)})`);
  }
  await browser.close();
}

fs.mkdirSync(OUT, { recursive: true });
await run({ width: 1280, height: 800 }, "desktop");
await run({ width: 390, height: 844 }, "mobile");
await emptyStates();
fs.writeFileSync(
  path.join(OUT, `verificacao-prC-${PHASE}.txt`),
  trail.join("\n") + "\n"
);
console.log("done", PHASE);
