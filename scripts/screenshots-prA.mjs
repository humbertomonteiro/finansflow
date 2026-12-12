// Screenshots + verificação de teclado do PR A (Etapa 3).
// Requer: emuladores no ar, seed aplicado, `next start -p 3100`.
import { chromium } from "playwright-core";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EXE =
  process.env.HOME +
  "/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = path.join(__dirname, "..", "..", "screenshots-etapa3-prA");
const BASE = "http://127.0.0.1:3100";

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#email", "demo@finansflow.dev");
  await page.fill("#password", "demo1234");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard", { timeout: 20000 });
  await page.waitForTimeout(2500);
}

async function shot(page, name) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, fullPage: false });
  console.log("shot:", name);
}

async function run(viewport, suffix) {
  const browser = await chromium.launch({ executablePath: EXE });
  const page = await browser.newPage({ viewport });
  const results = {};

  // Login (pública)
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await shot(page, `login-${suffix}.png`);

  await login(page);
  await shot(page, `dashboard-${suffix}.png`);

  // Transações + modal de nova transação
  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  await shot(page, `transacoes-${suffix}.png`);

  // Cartões
  await page.goto(`${BASE}/credit-cards`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  await shot(page, `cartoes-${suffix}.png`);

  // Configurações
  await page.goto(`${BASE}/settings`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await shot(page, `configuracoes-${suffix}.png`);

  await browser.close();
  return results;
}

async function keyboardCheck() {
  const browser = await chromium.launch({ executablePath: EXE });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const log = [];
  await login(page);
  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);

  // Abre o modal pelo teclado: foca o botão e pressiona Enter.
  const opener = page.getByRole("button", { name: "Nova Transação" }).first();
  await opener.focus();
  const openerLabel = await page.evaluate(
    () => document.activeElement?.textContent?.trim()
  );
  log.push(`foco inicial no botão: "${openerLabel}"`);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);

  const dialog = page.locator('[role="dialog"][aria-modal="true"]');
  const dialogCount = await dialog.count();
  log.push(`diálogos modais abertos: ${dialogCount}`);
  const labelledBy = await dialog.first().getAttribute("aria-labelledby");
  const titleText = labelledBy
    ? await page.locator(`#${labelledBy}`).textContent()
    : null;
  log.push(`aria-labelledby -> "${titleText?.trim()}"`);

  const activeDesc = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return "nenhum";
      const label =
        el.getAttribute("aria-label") ||
        (el.id
          ? document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()
          : "") ||
        el.textContent?.trim().slice(0, 30) ||
        el.tagName;
      const inside = !!el.closest('[role="dialog"]');
      return `${el.tagName.toLowerCase()}#${el.id || "-"} "${label}" dentroDoDialogo=${inside}`;
    });

  log.push(`foco ao abrir: ${await activeDesc()}`);

  // Tabula 25x e garante que o foco nunca sai do diálogo.
  let escaped = false;
  const trail = [];
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(60);
    const inside = await page.evaluate(
      () => !!document.activeElement?.closest('[role="dialog"]')
    );
    trail.push(await activeDesc());
    if (!inside) escaped = true;
  }
  log.push(`Tab x25 sem escapar do diálogo: ${!escaped}`);
  log.push("trilha de foco:");
  trail.forEach((t, i) => log.push(`  ${i + 1}. ${t}`));

  // Shift+Tab a partir do primeiro focável deve circular para o último.
  await page.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"]');
    const focusables = dlg.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    focusables[0].focus();
  });
  await page.keyboard.press("Shift+Tab");
  await page.waitForTimeout(120);
  log.push(`Shift+Tab no primeiro elemento -> ${await activeDesc()}`);

  // Screenshot do modal aberto (desktop)
  await shot(page, "transacoes-modal-nova-desktop.png");

  // Esc fecha e devolve o foco ao botão que abriu.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  const afterEsc = await page.evaluate(() => ({
    dialogs: document.querySelectorAll('[role="dialog"][aria-modal="true"]').length,
    activeText: document.activeElement?.textContent?.trim(),
    activeTag: document.activeElement?.tagName,
  }));
  log.push(`após Esc: diálogos=${afterEsc.dialogs}, foco em ${afterEsc.activeTag} "${afterEsc.activeText}"`);
  log.push(
    `foco devolvido ao botão que abriu: ${afterEsc.activeText === openerLabel}`
  );

  await browser.close();
  return log;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await run({ width: 1280, height: 800 }, "desktop");
  await run({ width: 390, height: 844 }, "mobile");
  const log = await keyboardCheck();
  const text = log.join("\n");
  console.log("\n=== VERIFICAÇÃO DE TECLADO ===\n" + text);
  fs.writeFileSync(path.join(OUT, "verificacao-teclado.txt"), text + "\n");
})().catch((e) => {
  console.error("FALHOU:", e);
  process.exit(1);
});
