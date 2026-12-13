// Conferência complementar: formulário no desktop (painel lateral)
// e modal de edição de transação com campo de data.
import { chromium } from "playwright-core";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXE =
  process.env.HOME +
  "/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = path.join(__dirname, "..", "..", "screenshots-formulario-fix");
const BASE = "http://127.0.0.1:3100";
const log = (s) => console.log(s);

const browser = await chromium.launch({ executablePath: EXE });

// Desktop
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#email", "demo@finansflow.dev");
  await page.fill("#password", "demo1234");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard", { timeout: 20000 });
  await page.waitForTimeout(2500);
  await page.click('button:has-text("Nova Transação"):visible');
  await page.waitForSelector("#tx-amount", { timeout: 10000 });
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => {
    const inputs = [...document.querySelectorAll(".input")].filter(
      (el) => el.getClientRects().length
    );
    return {
      docOverflow: document.documentElement.scrollWidth > window.innerWidth,
      widths: [...new Set(inputs.map((el) => Math.round(el.getBoundingClientRect().width)))],
      dateAppearance: getComputedStyle(document.querySelector("#tx-date")).appearance,
    };
  });
  log(`[desktop] docOverflow=${r.docOverflow} larguras=${JSON.stringify(r.widths)} dateAppearance=${r.dateAppearance}`);
  await page.screenshot({ path: path.join(OUT, "form-desktop.png") });
  log(`[desktop] erros de console: ${errors.length}`);
  await ctx.close();
}

// Mobile: modal de edição de transação
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#email", "demo@finansflow.dev");
  await page.fill("#password", "demo1234");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard", { timeout: 20000 });
  await page.waitForTimeout(2500);
  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  // Expande a primeira transação e abre Editar
  const row = page.locator('[role="button"][aria-expanded]').first();
  await row.click();
  await page.waitForTimeout(600);
  await page.click('button:has-text("Editar")');
  await page.waitForTimeout(800);
  // Modal de detalhes → lápis de editar
  await page.click('button[aria-label="Editar transação"]');
  await page.waitForTimeout(800);
  // Transações recorrentes passam pela tela de escopo antes dos campos
  const scope = page.locator(
    'button:has-text("Alterar tudo"), button:has-text("Editar transação")'
  );
  if (await scope.count()) {
    await scope.first().click();
    await page.click('button:has-text("Continuar")');
  }
  await page.waitForSelector("#tx-edit-date", { timeout: 10000 });
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => {
    const inputs = [...document.querySelectorAll(".input")].filter(
      (el) => el.getClientRects().length
    );
    return {
      docOverflow: document.documentElement.scrollWidth > window.innerWidth,
      widths: inputs.map((el) => ({
        id: el.id,
        w: Math.round(el.getBoundingClientRect().width),
      })),
    };
  });
  log(`[edicao 390] docOverflow=${r.docOverflow} campos=${JSON.stringify(r.widths)}`);
  await page.screenshot({ path: path.join(OUT, "form-edicao-390.png") });
  log(`[edicao 390] erros de console: ${errors.length}`);
  await ctx.close();
}

await browser.close();
log("done");
