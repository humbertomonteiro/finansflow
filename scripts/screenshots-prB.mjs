// Screenshots + verificação de teclado/F5 do PR B (Etapa 3).
// Requer: emuladores no ar, seed aplicado (seed-emulator-prA.cjs),
// build com NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1 e `next start -p 3100`.
import { chromium } from "playwright-core";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EXE =
  process.env.HOME +
  "/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = path.join(__dirname, "..", "..", "screenshots-etapa3-prB");
const BASE = "http://127.0.0.1:3100";
fs.mkdirSync(OUT, { recursive: true });

const log = [];
function note(msg) {
  console.log(msg);
  log.push(msg);
}
function check(cond, msg) {
  note(`${cond ? "OK  " : "FALHOU"} ${msg}`);
  if (!cond) process.exitCode = 1;
}

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#email", { state: "visible", timeout: 15000 });
  await page.waitForTimeout(1200); // hidratação
  await page.fill("#email", "demo@finansflow.dev");
  await page.fill("#password", "demo1234");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard", { timeout: 20000 });
  await page.waitForTimeout(2500);
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  note(`shot: ${name}`);
}

const activeText = (page) =>
  page.evaluate(() => document.activeElement?.textContent?.trim() ?? "");

async function tabUntil(page, text, max = 40) {
  for (let i = 0; i < max; i++) {
    if ((await activeText(page)) === text) return i;
    await page.keyboard.press("Tab");
    await page.waitForTimeout(60);
  }
  return -1;
}

async function saldoAtual(page) {
  const text = await page.evaluate(() => {
    const el = [...document.querySelectorAll("*")].find(
      (n) => n.textContent?.trim() === "Saldo atual"
    );
    return el?.parentElement?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  });
  return text;
}

async function desktop() {
  const browser = await chromium.launch({ executablePath: EXE });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await login(page);

  // ── 1. Apagar "Mercado" (paga) pelos detalhes → toast Desfazer → saldo ──
  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const saldoAntes = await saldoAtual(page);
  note(`saldo antes de apagar Mercado: ${saldoAntes}`);

  await page
    .getByRole("button", { name: "Expandir detalhes de Mercado" })
    .click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Ver detalhes completos / Editar" }).click();
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Excluir transação" }).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /Confirmar exclusão/ }).click();

  const undoBtn = page.getByRole("button", { name: "Desfazer", exact: true });
  await undoBtn.waitFor({ timeout: 10000 });
  const toastText = await page
    .locator('[role="status"]')
    .filter({ hasText: "apagada" })
    .first()
    .textContent();
  note(`toast após apagar: "${toastText?.trim()}"`);
  await page.waitForTimeout(800);
  const saldoAposApagar = await saldoAtual(page);
  note(`saldo após apagar (estorno de R$ 642,37): ${saldoAposApagar}`);
  check(saldoAposApagar !== saldoAntes, "saldo mudou ao apagar transação paga");
  await shot(page, "toast-desfazer-desktop.png");

  // Desfazer pelo atalho Ctrl+Z (caminho rápido de teclado).
  await page.keyboard.press("Control+z");
  await page
    .locator('[role="status"]')
    .filter({ hasText: "restaurada" })
    .first()
    .waitFor({ timeout: 10000 });
  await page.waitForTimeout(1000);
  const saldoRestaurado = await saldoAtual(page);
  note(`saldo após desfazer: ${saldoRestaurado}`);
  check(
    saldoRestaurado === saldoAntes,
    "saldo voltou ao valor original após desfazer (Ctrl+Z)"
  );
  check(
    (await page.getByText("Mercado", { exact: true }).count()) > 0,
    '"Mercado" voltou à lista após desfazer'
  );
  await shot(page, "apos-desfazer-desktop.png");

  // ── 2. ConfirmDialog por teclado: apagar compra "Livros" do cartão ──
  await page.goto(`${BASE}/credit-cards`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const deleteLivros = page.getByRole("button", {
    name: "Apagar lançamento Livros",
  });
  await deleteLivros.focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator('[role="alertdialog"]');
  await dialog.waitFor({ timeout: 5000 });
  const title = await dialog.locator("h2").textContent();
  note(`ConfirmDialog aberto: "${title?.trim()}"`);
  check(
    (await activeText(page)) === "Cancelar",
    'foco inicial do ConfirmDialog está em "Cancelar"'
  );
  await shot(page, "confirmacao-exclusao-transacao-desktop.png");

  await page.keyboard.press("Tab");
  check((await activeText(page)) === "Apagar", 'Tab move para "Apagar"');
  await page.keyboard.press("Tab");
  check(
    (await activeText(page)) === "Cancelar",
    "Tab circula de volta para \"Cancelar\" (foco preso)"
  );
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  check((await dialog.count()) === 0, "Esc fechou o diálogo");
  check(
    (await page.getByText("Livros", { exact: true }).count()) > 0,
    "Esc cancelou sem apagar (Livros continua na fatura)"
  );

  // Confirma a exclusão e desfaz.
  await deleteLivros.focus();
  await page.keyboard.press("Enter");
  await dialog.waitFor({ timeout: 5000 });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Desfazer", exact: true }).waitFor({ timeout: 10000 });
  await page.waitForTimeout(600);
  check(
    (await page.getByText("Livros", { exact: true }).count()) === 0,
    "confirmar apagou a compra Livros"
  );
  const tabs2 = await tabUntil(page, "Desfazer");
  check(tabs2 >= 0, `Tab alcançou "Desfazer" de novo (${tabs2} tabs)`);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  check(
    (await page.getByText("Livros", { exact: true }).count()) > 0,
    "Desfazer restaurou a compra Livros"
  );

  // ── 3. Apagar cartão com compras: diálogo explica o bloqueio ──
  await page.getByRole("button", { name: "Remover cartão" }).click();
  await dialog.waitFor({ timeout: 5000 });
  const cardDialogText = await dialog.textContent();
  note(`diálogo do cartão: "${cardDialogText?.replace(/\s+/g, " ").trim()}"`);
  const confirmDisabled = await dialog
    .getByRole("button", { name: "Apagar cartão" })
    .isDisabled();
  check(confirmDisabled, "confirmação desabilitada com compras vinculadas");
  await shot(page, "confirmacao-cartao-desktop.png");
  await page.keyboard.press("Escape");

  // ── 4. Configurações: apagar conta com transações vinculadas ──
  await page.goto(`${BASE}/settings`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: /Contas/ }).first().click();
  await page.waitForTimeout(500);
  await page
    .getByRole("button", { name: "Remover conta Conta Principal" })
    .click();
  await dialog.waitFor({ timeout: 5000 });
  const accountDialogText = await dialog.textContent();
  note(`diálogo da conta: "${accountDialogText?.replace(/\s+/g, " ").trim()}"`);
  check(
    await dialog.getByRole("button", { name: "Apagar conta" }).isDisabled(),
    "confirmação de conta desabilitada com transações vinculadas"
  );
  await shot(page, "confirmacao-conta-desktop.png");
  await page.keyboard.press("Escape");

  // ── 5. F5 com sessão ativa mantém o login ──
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  check(
    page.url().includes("/settings"),
    `F5 em /settings manteve a sessão (URL: ${page.url()})`
  );
  check(
    (await page.getByRole("button", { name: /Contas/ }).count()) > 0,
    "conteúdo de Configurações visível após F5 (sem piscar login)"
  );
  await shot(page, "f5-settings-desktop.png");

  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  check(
    page.url().includes("/transactions") &&
      (await page.getByText("Mercado", { exact: true }).count()) > 0,
    "F5 em /transactions manteve sessão e dados"
  );

  await page.goto(`${BASE}/credit-cards`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  check(
    page.url().includes("/credit-cards") &&
      (await page.getByText("Cartão Demo").count()) > 0,
    "F5 em /credit-cards manteve sessão e dados"
  );

  // ── 6. Deslogado: rota protegida redireciona para /login ──
  const anonContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const anonPage = await anonContext.newPage();
  await anonPage.goto(`${BASE}/settings`, { waitUntil: "domcontentloaded" });
  await anonPage.waitForURL("**/login", { timeout: 15000 });
  check(true, "deslogado em /settings foi redirecionado para /login");
  await anonContext.close();

  await browser.close();
}

async function mobile() {
  const browser = await chromium.launch({ executablePath: EXE });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await login(page);
  await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);

  // Swipe para a esquerda no card "Mercado" via eventos de toque,
  // com pausas para o React processar o estado entre os eventos.
  const touch = (type, dx) =>
    page.evaluate(
      ({ type, dx }) => {
        const label = [...document.querySelectorAll("*")].find(
          (n) => n.textContent?.trim() === "Mercado" && n.children.length === 0
        );
        if (!label) return false;
        const rect = label.getBoundingClientRect();
        const y = rect.top + rect.height / 2;
        const x = rect.left + rect.width * 0.8 + dx;
        label.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches:
              type === "touchend"
                ? []
                : [new Touch({ identifier: 1, target: label, clientX: x, clientY: y })],
            changedTouches: [
              new Touch({ identifier: 1, target: label, clientX: x, clientY: y }),
            ],
          })
        );
        return true;
      },
      { type, dx }
    );
  const swiped = await touch("touchstart", 0);
  await page.waitForTimeout(200);
  await touch("touchmove", -60);
  await page.waitForTimeout(200);
  await touch("touchmove", -110);
  await page.waitForTimeout(300);
  await touch("touchend", -110);
  note(`swipe disparado: ${swiped}`);
  const dialog = page.locator('[role="alertdialog"]');
  await dialog.waitFor({ timeout: 5000 });
  const title = await dialog.locator("h2").textContent();
  note(`diálogo do swipe: "${title?.trim()}"`);
  await shot(page, "confirmacao-exclusao-transacao-mobile.png");

  await dialog.getByRole("button", { name: "Apagar" }).tap();
  await page.getByRole("button", { name: "Desfazer", exact: true }).waitFor({ timeout: 10000 });
  await page.waitForTimeout(600);
  check(
    (await page.getByText("Mercado", { exact: true }).count()) === 0,
    "swipe + confirmar apagou Mercado (mobile)"
  );
  await shot(page, "toast-desfazer-mobile.png");

  await page.getByRole("button", { name: "Desfazer", exact: true }).tap();
  await page.waitForTimeout(1500);
  check(
    (await page.getByText("Mercado", { exact: true }).count()) > 0,
    "Desfazer restaurou Mercado (mobile)"
  );

  await browser.close();
}

try {
  await desktop();
  await mobile();
  note("verificação PR B concluída");
} catch (e) {
  note(`ERRO: ${e.message}`);
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(OUT, "verificacao-prB.txt"), log.join("\n") + "\n");
}
