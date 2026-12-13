// Verificação dos ajustes finais do PR E (PR #12):
// 1) marcador fixa/parcelada na linha de metadados;
// 2) FAB "Nova Transação" visível em todas as páginas autenticadas,
//    inclusive após rolar para baixo numa tela e trocar de página.
// Requer: emuladores no ar, seed aplicado (Aluguel fixa + Celular
// parcelado 4/5), `next start -p 3100` com
// NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1 e
// NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-finansflow.
// Uso: node scripts/screenshots-prE2.mjs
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

const FAB = 'button[aria-label="Nova Transação"]';

async function fabState(page) {
  return page.evaluate(() => {
    const el = document.querySelector('button[aria-label="Nova Transação"]');
    if (!el) return { exists: false };
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const nav = document.querySelector('nav[aria-label="Navegação principal"]');
    const metas = nav?.querySelector('a[href="/goals"]');
    const metasRect = metas?.getBoundingClientRect();
    const overlapsMetas = metasRect
      ? rect.left < metasRect.right && rect.right > metasRect.left &&
        rect.top < metasRect.bottom && rect.bottom > metasRect.top
      : null;
    return {
      exists: true,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      opacity: style.opacity,
      tabIndex: el.tabIndex,
      dentroDaBarra: !!nav?.contains(el),
      sobrepoeMetas: overlapsMetas,
    };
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

  // ── Ajuste 1: marcadores na lista de transações ───────────
  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const listText = await page.evaluate(() => document.body.innerText);
  log(`marcador fixa visível: ${/\|\s*fixa/.test(listText)}`);
  log(`marcador 4/5 visível: ${/\|\s*4\/5/.test(listText)}`);
  log(`metadados Aluguel: ${/Moradia\s*\|\s*Conta Principal\s*\|\s*fixa/.test(listText)}`);
  log(`metadados Celular: ${/Lazer\s*\|\s*Conta Principal\s*\|\s*4\/5/.test(listText)}`);
  await shot(page, "transacoes-marcadores-mobile.png");

  // Expandir a parcelada: detalhe mostra Parcela 4 de 5
  await page.click('[role="button"][aria-label="Expandir detalhes de Celular"]');
  await page.waitForTimeout(500);
  const expandedText = await page.evaluate(() => document.body.innerText);
  log(`detalhe parcela 4 de 5: ${/4 de 5/.test(expandedText)}`);
  await page.evaluate(() => {
    document
      .querySelector('[role="button"][aria-label="Recolher detalhes de Celular"]')
      ?.scrollIntoView({ block: "center" });
  });
  await page.waitForTimeout(400);
  await shot(page, "transacoes-parcelada-expandida-mobile.png");
  await page.click('[role="button"][aria-label="Recolher detalhes de Celular"]');

  // Cartões: lançamento parcelado com metadados categoria | cartão | 1/3
  await page.goto(`${BASE}/credit-cards`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const cardsText = await page.evaluate(() => document.body.innerText);
  log(`cartões marcador 1/3: ${/\|\s*1\/3/.test(cardsText)}`);
  await shot(page, "cartoes-marcadores-mobile.png");

  // ── Ajuste 2: botão acoplado à barra em todas as páginas ──
  // O "+" faz parte do menu inferior: fica dentro da <nav>, não
  // sobrepõe "Metas" e continua visível após rolar e trocar de
  // página (a barra nunca some).
  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(600);
  const afterScroll = await fabState(page);
  log(`botão após rolar p/ baixo: ${JSON.stringify(afterScroll)}`);
  log(
    `botão acoplado e visível após rolar: ${afterScroll.dentroDaBarra && afterScroll.opacity === "1" && afterScroll.sobrepoeMetas === false}`
  );
  await shot(page, "botao-acoplado-rolado-mobile.png");
  await page.click('nav[aria-label="Navegação principal"] a[href="/credit-cards"]');
  await page.waitForTimeout(1800);
  const afterNav = await fabState(page);
  log(`botão após trocar de página: ${JSON.stringify(afterNav)}`);
  log(`botão visível ao trocar de página: ${afterNav.exists && afterNav.opacity === "1"}`);

  for (const [route, name] of [
    ["/credit-cards", "cartoes"],
    ["/performance", "performance"],
    ["/goals", "metas"],
    ["/settings", "configuracoes"],
  ]) {
    await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2200);
    const state = await fabState(page);
    log(
      `botão em ${route}: exists=${state.exists} ${state.width}x${state.height} opacity=${state.opacity} dentroDaBarra=${state.dentroDaBarra} sobrepoeMetas=${state.sobrepoeMetas}`
    );
    await shot(page, `fab-${name}-mobile.png`);
  }

  // Abrir o formulário a partir de Metas e fechar com Esc:
  // o foco deve voltar ao FAB.
  await page.goto(`${BASE}/goals`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  await page.click(FAB);
  await page.waitForTimeout(900);
  const formOpen = await page.evaluate(() =>
    document.body.innerText.includes("Adicionar Transação")
  );
  log(`formulário abriu a partir de Metas: ${formOpen}`);
  await shot(page, "fab-formulario-metas-mobile.png");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  const focusLabel = await page.evaluate(
    () => document.activeElement?.getAttribute("aria-label") ?? ""
  );
  log(`foco após Esc: "${focusLabel}" (esperado "Nova Transação")`);

  // FAB não aparece em tela pública
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  const loginFab = await fabState(page);
  log(`FAB no login (esperado ausente): exists=${loginFab.exists}`);

  log(`erros de console: ${errors.length}`);
  for (const e of errors.slice(0, 10)) log(`  ERRO: ${e}`);

  fs.writeFileSync(path.join(OUT, "verificacao-prE2.txt"), trail.join("\n") + "\n");
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
