// Verificação focada: inicialização do formulário de edição (warnings 463/663).
import { chromium } from "playwright-core";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXE = process.env.HOME + "/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = path.join(__dirname, "..", "..", "screenshots-etapa3-prC");
const BASE = "http://127.0.0.1:3100";
const trail = [];
const log = (s) => { trail.push(s); console.log(s); };
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 160)); });
page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
await page.fill("#email", "demo@finansflow.dev");
await page.fill("#password", "demo1234");
await page.click('button[type="submit"]');
await page.waitForURL("**/dashboard", { timeout: 20000 });
await page.waitForTimeout(2000);
await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2200);
// expandir a transação Mercado e abrir detalhes
const expand = page.getByRole("button", { name: /expandir|detalhes/i }).first();
await expand.click();
await page.waitForTimeout(1000);
let editBtn = page.getByRole("button", { name: "Editar transação" }).first();
if ((await editBtn.count()) === 0) {
  editBtn = page.getByRole("button", { name: /editar/i }).first();
}
log(`botão de editar visível: ${(await editBtn.count()) > 0}`);
await editBtn.click();
await page.waitForTimeout(1000);
// se abriu o modal de detalhes (passo view), clica em Editar dentro dele
const innerEdit = page.getByRole("button", { name: "Editar transação" }).first();
if ((await innerEdit.count()) > 0) {
  await innerEdit.click();
}
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(OUT, "depois-transacao-editar-form-desktop.png") });
// ler campos inicializados
const values = await page.evaluate(() => {
  const inputs = [...document.querySelectorAll("input")].map((i) => ({
    id: i.id, type: i.type, value: i.value,
    label: i.labels?.[0]?.textContent?.trim() ?? "",
  }));
  return inputs.filter((i) => i.value);
});
log(`campos inicializados: ${JSON.stringify(values)}`);
// digitar no campo de valor e confirmar que não é apagado por re-render
const amountInput = page.locator("input").filter({ hasNot: page.locator("[type=date]") }).first();
const amountField = page.locator('input[id*="amount"], input[id*="valor"], input[inputmode="decimal"]').first();
const target = (await amountField.count()) > 0 ? amountField : amountInput;
await target.click();
await target.fill("700,00");
await page.waitForTimeout(1500);
log(`valor após digitar e aguardar: ${await target.inputValue()}`);
await page.screenshot({ path: path.join(OUT, "depois-transacao-editar-digitando-desktop.png") });
await page.keyboard.press("Escape");
await page.waitForTimeout(600);
log(`erros de console: ${errors.length ? JSON.stringify(errors.slice(0, 3)) : "nenhum"}`);
fs.writeFileSync(path.join(OUT, "verificacao-edicao-prC.txt"), trail.join("\n") + "\n");
await browser.close();
