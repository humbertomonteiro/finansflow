import { chromium } from "playwright-core";
import { appendFileSync } from "node:fs";
const OUT = "/home/hatch/workspace/finansflow-audit/screenshots-minimalista-prE";
const log = (m) => { console.log(m); appendFileSync(`${OUT}/verificacao-prE.txt`, m + "\n"); };
const browser = await chromium.launch({ executablePath: "", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto("http://127.0.0.1:3100/login", { waitUntil: "domcontentloaded" });
await page.fill("#email", "demo@finansflow.dev");
await page.fill("#password", "demo1234");
await page.click('button[type="submit"]');
await page.waitForURL("**/dashboard", { timeout: 20000 });
await page.goto("http://127.0.0.1:3100/transactions", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.55));
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/barra-inferior-separacao-mobile.png` });
log("shot: barra-inferior-separacao-mobile.png");
const barInfo = await page.evaluate(() => {
  const nav = document.querySelector('nav[aria-label="Navegação principal"]');
  if (!nav) return null;
  const cs = getComputedStyle(nav);
  const root = getComputedStyle(document.documentElement);
  const link = nav.querySelector("a");
  return {
    bgBarra: cs.backgroundColor,
    bgPagina: getComputedStyle(document.body).backgroundColor,
    tokenElevated: root.getPropertyValue("--bg-elevated").trim(),
    borderTop: `${cs.borderTopWidth} ${cs.borderTopColor}`,
    shadow: cs.boxShadow,
    alvoLink: link ? `${link.getBoundingClientRect().width.toFixed(0)}x${link.getBoundingClientRect().height.toFixed(0)}px` : "?",
  };
});
log(`barra inferior: ${JSON.stringify(barInfo)}`);
await browser.close();
