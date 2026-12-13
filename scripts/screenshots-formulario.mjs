// Verificação do fix do formulário: campo de data sem estourar a
// tela, sem rolagem horizontal, campos com larguras iguais.
// Requer: emuladores no ar, seed aplicado, `next start -p 3100`
// com NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1 e
// NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-finansflow.
// Uso: node scripts/screenshots-formulario.mjs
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

// Mede rolagem horizontal e a largura de todos os campos .input visíveis.
async function formAudit(page, label) {
  const r = await page.evaluate(() => {
    const de = document.documentElement;
    const inputs = [...document.querySelectorAll(".input")].filter(
      (el) => el.offsetParent !== null || el.getClientRects().length
    );
    const widths = inputs.map((el) => ({
      id: el.id || el.name || el.tagName,
      type: el.getAttribute("type") || el.tagName.toLowerCase(),
      w: Math.round(el.getBoundingClientRect().width * 10) / 10,
      h: Math.round(el.getBoundingClientRect().height),
      right: Math.round(el.getBoundingClientRect().right),
    }));
    const form = document.querySelector("form");
    const scroller = form?.querySelector(".overflow-y-auto");
    const typeBtns = [
      ...document.querySelectorAll('[role="radiogroup"] [role="radio"]'),
    ].map((b) => ({
      label: b.textContent.trim(),
      w: Math.round(b.getBoundingClientRect().width),
      scrollW: b.scrollWidth,
      clientW: b.clientWidth,
      textOverflow: b.scrollWidth > b.clientWidth,
    }));
    return {
      innerWidth: window.innerWidth,
      docScrollW: de.scrollWidth,
      docOverflow: de.scrollWidth > window.innerWidth,
      scroller: scroller
        ? {
            clientW: scroller.clientWidth,
            scrollW: scroller.scrollWidth,
            overflow: scroller.scrollWidth > scroller.clientWidth,
          }
        : null,
      widths,
      distinctWidths: [...new Set(widths.map((x) => x.w))],
      typeBtns,
    };
  });
  log(`[${label}] innerWidth=${r.innerWidth} docScrollW=${r.docScrollW} docOverflow=${r.docOverflow}`);
  log(`[${label}] scroller=${JSON.stringify(r.scroller)}`);
  log(`[${label}] larguras distintas dos campos: ${JSON.stringify(r.distinctWidths)}`);
  for (const w of r.widths) log(`[${label}] campo ${w.id} (${w.type}): ${w.w}x${w.h} right=${w.right}`);
  for (const b of r.typeBtns)
    log(`[${label}] botão tipo "${b.label}": w=${b.w} scrollW=${b.scrollW} clientW=${b.clientW} textOverflow=${b.textOverflow}`);
  return r;
}

async function openForm(page) {
  await page.click('button[aria-label="Nova Transação"]');
  await page.waitForSelector("#tx-amount", { timeout: 10000 });
  await page.waitForTimeout(600);
}

async function pickType(page, label) {
  await page.click(`[role="radiogroup"] [role="radio"]:has-text("${label}")`);
  await page.waitForTimeout(500);
}

async function run(width, height, suffix) {
  const browser = await chromium.launch({ executablePath: EXE });
  const ctx = await browser.newContext({
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));

  await login(page);
  await openForm(page);

  // Receita (padrão)
  await formAudit(page, `receita ${suffix}`);
  await shot(page, `form-receita-${suffix}.png`);

  // Despesa
  await pickType(page, "Despesa");
  await formAudit(page, `despesa ${suffix}`);
  await shot(page, `form-despesa-${suffix}.png`);

  // Despesa de cartão (compra de cartão)
  const source = page.locator("#tx-source");
  const cardValue = await source.evaluate((sel) => {
    const opt = [...sel.querySelectorAll("option")].find((o) =>
      o.value.startsWith("cc_")
    );
    return opt ? opt.value : null;
  });
  if (cardValue) {
    await source.selectOption(cardValue);
    await page.waitForTimeout(500);
    await formAudit(page, `cartao ${suffix}`);
    await shot(page, `form-cartao-${suffix}.png`);
  } else {
    log(`[${suffix}] nenhum cartão no seed — variante cartão pulada`);
  }

  // Transferência
  await pickType(page, "Transferência");
  await formAudit(page, `transferencia ${suffix}`);
  await shot(page, `form-transferencia-${suffix}.png`);

  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);

  log(`[${suffix}] erros de console: ${errors.length}${errors.length ? " — " + errors.join(" | ") : ""}`);
  await browser.close();
}

fs.mkdirSync(OUT, { recursive: true });
await run(390, 844, "390");
await run(360, 780, "360");
fs.writeFileSync(path.join(OUT, "verificacao.txt"), trail.join("\n") + "\n");
log("done");
