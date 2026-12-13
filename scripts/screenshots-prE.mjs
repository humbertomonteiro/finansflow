// Screenshots + verificação do PR E (passada minimalista).
// Requer: emuladores no ar, seed aplicado, `next start -p 3100`
// com NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1 e
// NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-finansflow.
// Uso: node scripts/screenshots-prE.mjs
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

// Varredura tipográfica: menor font-size computado entre elementos
// de texto visíveis (ignora sr-only e elementos sem texto direto).
async function fontSweep(page, label) {
  const result = await page.evaluate(() => {
    const sizes = [];
    const small = [];
    for (const el of document.querySelectorAll("body *")) {
      const ownText = [...el.childNodes].some(
        (n) => n.nodeType === 3 && n.textContent.trim().length > 0
      );
      if (!ownText) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const size = parseFloat(style.fontSize);
      sizes.push(size);
      if (size < 12) {
        small.push(
          `${el.tagName.toLowerCase()}.${el.className?.toString().slice(0, 60)} = ${size}px "${el.textContent.trim().slice(0, 30)}"`
        );
      }
    }
    return { min: sizes.length ? Math.min(...sizes) : null, count: sizes.length, small };
  });
  log(
    `fontes ${label}: mínimo ${result.min}px em ${result.count} elementos de texto; abaixo de 12px: ${result.small.length}`
  );
  for (const s of result.small.slice(0, 10)) log(`  ABAIXO: ${s}`);
  return result;
}

const PAGES = [
  ["/dashboard", "dashboard"],
  ["/transactions", "transacoes"],
  ["/credit-cards", "cartoes"],
  ["/performance", "performance"],
  ["/goals", "metas"],
  ["/settings", "configuracoes"],
];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: EXE });
  const errors = [];
  const watch = (page) => {
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 200));
    });
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  };

  // ── Desktop ───────────────────────────────────────────────
  const desktop = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(desktop);
  await login(desktop);
  for (const [route, name] of PAGES) {
    await desktop.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
    await desktop.waitForTimeout(2200);
    await shot(desktop, `${name}-desktop.png`);
    await fontSweep(desktop, `${name} desktop`);
  }

  // Transação expandida (desktop)
  await desktop.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await desktop.waitForTimeout(2000);
  await desktop.click('[role="button"][aria-label^="Expandir detalhes"]');
  await desktop.waitForTimeout(500);
  await desktop.evaluate(() => {
    const el = document.querySelector('[role="button"][aria-label^="Recolher detalhes"]');
    el?.scrollIntoView({ block: "center" });
  });
  await desktop.waitForTimeout(400);
  await shot(desktop, "transacoes-expandida-desktop.png");

  // Formulário desktop (painel lateral inalterado)
  await desktop.click('button:has-text("Nova Transação")');
  await desktop.waitForTimeout(800);
  await shot(desktop, "formulario-desktop.png");
  await desktop.keyboard.press("Escape");
  await desktop.waitForTimeout(400);

  // ── Mobile ────────────────────────────────────────────────
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  watch(mobile);
  await login(mobile);
  for (const [route, name] of PAGES) {
    await mobile.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
    await mobile.waitForTimeout(2200);
    await shot(mobile, `${name}-mobile.png`);
    await fontSweep(mobile, `${name} mobile`);
  }

  // Dashboard: widget de cartão rolado para a tela
  await mobile.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await mobile.waitForTimeout(2000);
  await mobile.evaluate(() => {
    const h = [...document.querySelectorAll("h2, h3")].find((e) =>
      /Cartões de crédito/.test(e.textContent || "")
    );
    if (h) window.scrollTo({ top: h.getBoundingClientRect().top + window.scrollY - 80, behavior: "instant" });
  });
  await mobile.waitForTimeout(400);
  await shot(mobile, "dashboard-widget-cartao-mobile.png");

  // Transações: expandida + fim da lista
  await mobile.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await mobile.waitForTimeout(2000);
  await mobile.click('[role="button"][aria-label^="Expandir detalhes"]');
  await mobile.waitForTimeout(500);
  const scrollY = await mobile.evaluate(() => {
    const el = document.querySelector('[role="button"][aria-label^="Recolher detalhes"]');
    if (!el) return -1;
    const y = el.getBoundingClientRect().top + window.scrollY - 80;
    window.scrollTo({ top: y, behavior: "instant" });
    return window.scrollY;
  });
  log(`scroll para expandida: scrollY=${scrollY}`);
  await mobile.waitForTimeout(400);
  await shot(mobile, "transacoes-expandida-mobile.png");
  const expandedText = await mobile.evaluate(() => document.body.innerText);
  log(
    `expandido mostra Descrição/Tipo/Conta: ${/Descrição/.test(expandedText) && /Tipo/.test(expandedText) && /Conta/.test(expandedText)}`
  );
  await mobile.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await mobile.waitForTimeout(600);
  await shot(mobile, "transacoes-fim-da-lista-mobile.png");

  // Cartões: lançamento expandido
  await mobile.goto(`${BASE}/credit-cards`, { waitUntil: "domcontentloaded" });
  await mobile.waitForTimeout(2200);
  const entryBtn = mobile.locator('[role="button"][aria-label^="Expandir detalhes"]').first();
  if ((await entryBtn.count()) > 0) {
    await entryBtn.click();
    await mobile.waitForTimeout(500);
    await shot(mobile, "cartoes-expandido-mobile.png");
  } else {
    log("AVISO: nenhum lançamento expansível encontrado em Cartões");
  }

  // ── Teclado ───────────────────────────────────────────────
  await mobile.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await mobile.waitForTimeout(2000);

  // Resolver: foco visível e anel arredondado (outline acompanha o círculo)
  const resolver = mobile
    .locator('button[aria-label^="Marcar como"], button[aria-label="Desfazer pagamento"]')
    .first();
  await resolver.focus();
  await mobile.waitForTimeout(300);
  const ring = await resolver.evaluate((el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      w: Math.round(r.width),
      h: Math.round(r.height),
      outline: `${s.outlineWidth} ${s.outlineStyle}`,
      radius: s.borderRadius,
    };
  });
  log(`resolver: alvo ${ring.w}x${ring.h}px, outline ${ring.outline}, border-radius ${ring.radius}`);
  await shot(mobile, "teclado-resolver-foco-mobile.png");

  // Expandir com Enter na própria linha (sem botão de seta)
  const row = mobile.locator('[role="button"][aria-label^="Expandir detalhes"]').first();
  await row.focus();
  await mobile.keyboard.press("Enter");
  await mobile.waitForTimeout(400);
  const expandedNow = await mobile.evaluate(() =>
    document.activeElement?.getAttribute("aria-expanded")
  );
  log(`Enter na linha: aria-expanded=${expandedNow}`);
  // Resolver não expande/colapsa: clicar nele mantém o estado
  const resolver2 = mobile
    .locator('button[aria-label^="Marcar como"], button[aria-label="Desfazer pagamento"]')
    .first();
  await resolver2.click();
  await mobile.waitForTimeout(800);
  // Resolver pendente pode abrir o seletor de conta: concluir nele
  const accountDialog = mobile.locator('[role="dialog"]');
  if (await accountDialog.isVisible().catch(() => false)) {
    const accountBtn = accountDialog.locator("button").first();
    await accountBtn.click().catch(() => {});
    await mobile.waitForTimeout(800);
    log("seletor de conta apareceu e foi concluído");
  }
  const afterResolve = await mobile.evaluate(() => {
    const rows = document.querySelectorAll('[role="button"][aria-expanded]');
    return rows[0]?.getAttribute("aria-expanded");
  });
  log(`resolver clicado sem colapsar: aria-expanded=${afterResolve} (esperado true)`);
  await resolver2.click().catch(() => {});
  await mobile.waitForTimeout(800);
  if (await accountDialog.isVisible().catch(() => false)) {
    await mobile.keyboard.press("Escape");
    await mobile.waitForTimeout(400);
  }
  await shot(mobile, "teclado-expandida-mobile.png");

  // Formulário full-screen: FAB abre, foco preso, erro foca 1º campo, Esc devolve ao FAB
  await mobile.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await mobile.waitForTimeout(2000);
  const fab = mobile.locator('button[aria-label="Nova Transação"]');
  await fab.focus();
  await mobile.keyboard.press("Enter");
  await mobile.waitForTimeout(800);
  const dialogBox = await mobile.locator('[role="dialog"]').first().boundingBox();
  log(
    `formulário mobile: caixa ${Math.round(dialogBox.width)}x${Math.round(dialogBox.height)} (viewport 390x844)`
  );
  await shot(mobile, "formulario-tela-cheia-mobile.png");
  await fontSweep(mobile, "formulário mobile");

  // Submeter vazio -> foco no primeiro campo com erro
  await mobile.click('button[type="submit"]');
  await mobile.waitForTimeout(600);
  const focusedId = await mobile.evaluate(() => document.activeElement?.id);
  log(`submit vazio: foco em #${focusedId}`);
  await shot(mobile, "formulario-erro-mobile.png");

  // Tab circula sem escapar (amostra de 20 Tabs)
  const inside = [];
  for (let i = 0; i < 20; i++) {
    await mobile.keyboard.press("Tab");
    inside.push(
      await mobile.evaluate(() =>
        document.querySelector('[role="dialog"]')?.contains(document.activeElement)
      )
    );
  }
  log(`Tab preso no diálogo: ${inside.filter(Boolean).length}/20 dentro`);

  await mobile.keyboard.press("Escape");
  await mobile.waitForTimeout(500);
  const backToFab = await mobile.evaluate(
    () => document.activeElement?.getAttribute("aria-label")
  );
  log(`Esc fecha e devolve foco para: ${backToFab}`);

  log(`erros de console: ${errors.length}`);
  for (const e of errors.slice(0, 10)) log(`  ERRO: ${e}`);

  fs.writeFileSync(path.join(OUT, "verificacao-prE.txt"), trail.join("\n") + "\n");
  await browser.close();
  log("fim");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
