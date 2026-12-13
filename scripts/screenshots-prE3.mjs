// Verificação do ajuste final de metadados do PR E (PR #12):
// a linha fechada mostra só categoria + marcador ("Moradia | fixa",
// "Lazer | 4/5", "Mercado"), sem a conta; a conta continua no
// detalhe expandido. Em Cartões, o lançamento mostra categoria +
// marcador sem o nome do cartão (o cartão fica no detalhe).
// Requer: emuladores no ar, seed aplicado (Aluguel fixa, Celular
// parcelado 4/5, Mercado comum, compra de cartão 1/3),
// `next start -p 3100` com NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1 e
// NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-finansflow.
// Uso: node scripts/screenshots-prE3.mjs
import { chromium } from "playwright-core";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EXE =
  process.env.HOME +
  "/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = path.join(__dirname, "..", "..", "screenshots-minimalista-prE");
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

/** Textos das linhas de metadados (.type-meta dentro das linhas). */
async function metaLines(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll(".type-meta")]
      .map((el) =>
        el.textContent.replace(/\s*\|\s*/g, " | ").replace(/\s+/g, " ").trim()
      )
      .filter((t) => t.length > 0)
  );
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

  // ── Lista de transações: novo formato sem conta ───────────
  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const metas = await metaLines(page);
  log(`metadados na lista: ${JSON.stringify(metas)}`);
  log(`Aluguel "Moradia | fixa": ${metas.includes("Moradia | fixa")}`);
  log(`Celular "Lazer | 4/5": ${metas.includes("Lazer | 4/5")}`);
  log(`Mercado só categoria: ${metas.includes("Mercado")}`);
  log(
    `nenhuma linha fechada com a conta: ${!metas.some((m) => m.includes("Conta Principal"))}`
  );
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(600);
  await shot(page, "transacoes-metadados-v2-mobile.png");

  // Expandir o Aluguel (fixa): a conta continua no detalhe
  await page.click('[role="button"][aria-label="Expandir detalhes de Aluguel"]');
  await page.waitForTimeout(500);
  const expandedText = await page.evaluate(() => document.body.innerText);
  log(`detalhe mostra a conta: ${/Conta\s*\nConta Principal/.test(expandedText)}`);
  log(`detalhe mostra recorrência fixa: ${/Fixa mensal/.test(expandedText)}`);
  await page.evaluate(() => {
    document
      .querySelector('[role="button"][aria-label="Recolher detalhes de Aluguel"]')
      ?.scrollIntoView({ block: "center" });
  });
  await page.waitForTimeout(400);
  await shot(page, "transacoes-metadados-v2-expandida-mobile.png");
  await page.click('[role="button"][aria-label="Recolher detalhes de Aluguel"]');

  // ── Cartões: lançamento sem o nome do cartão na linha ─────
  await page.goto(`${BASE}/credit-cards`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const cardMetas = await metaLines(page);
  log(`metadados em Cartões: ${JSON.stringify(cardMetas)}`);
  log(`marcador 1/3 presente: ${cardMetas.some((m) => /\|\s*1\/3$/.test(m))}`);
  log(
    `nenhuma linha com o nome do cartão: ${!cardMetas.some((m) => m.includes("Cartão Demo"))}`
  );
  await shot(page, "cartoes-metadados-v2-mobile.png");

  // Expandir um lançamento: o cartão continua no detalhe
  const firstEntry = page.locator('[role="button"][aria-label^="Expandir detalhes de"]').first();
  await firstEntry.scrollIntoViewIfNeeded();
  await firstEntry.click();
  await page.waitForTimeout(500);
  const cardExpanded = await page.evaluate(() => document.body.innerText);
  log(`detalhe do lançamento mostra o cartão: ${/Cartão\s*\nCartão Demo/.test(cardExpanded)}`);
  await shot(page, "cartoes-metadados-v2-expandido-mobile.png");

  log(`erros de console: ${errors.length}`);
  for (const e of errors.slice(0, 10)) log(`  ERRO: ${e}`);

  fs.writeFileSync(path.join(OUT, "verificacao-prE3.txt"), trail.join("\n") + "\n");
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
