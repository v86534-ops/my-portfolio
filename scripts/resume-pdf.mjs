// 把 src/resume.html 輸出成 src/resume.pdf（一頁 A4），讓網站的「下載履歷」直接連到 PDF
// 用法：node scripts/resume-pdf.mjs
// 需要 Playwright（跟 check.mjs 一樣）。改過履歷內容就重跑一次，再 build。
// 會開一個本機伺服器載入 src/，所以 resume.html 用相對路徑或 / 開頭的路徑都可以。
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, dirname, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(root, "src");
const out = join(SRC, "resume.pdf");
if (!existsSync(join(SRC, "resume.html"))) { console.error("找不到 src/resume.html。"); process.exit(1); }

const require = createRequire(import.meta.url);
let pw;
for (const p of [() => require("playwright"), () => require(join(root, "node_modules", "playwright")), () => require(join(execSync("npm root -g").toString().trim(), "playwright"))]) {
  try { pw = p(); break; } catch {}
}
if (!pw) { console.error("需要 Playwright：npm i -D playwright && npx playwright install chromium"); process.exit(2); }

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = normalize(join(SRC, p));
  if (!f.startsWith(SRC) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[extname(f).toLowerCase()] || "application/octet-stream" });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const browser = await pw.chromium.launch();
const page = await browser.newPage();
const failed = [];
page.on("response", (r) => { if (r.status() >= 400) failed.push(r.url()); });
await page.goto(`http://127.0.0.1:${server.address().port}/resume.html`, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.emulateMedia({ media: "print" });
const buf = await page.pdf({ path: out, format: "A4", printBackground: true, preferCSSPageSize: true });
await browser.close();
server.close();

const n = (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
if (failed.length) { console.error(`履歷頁有檔案載入失敗（路徑寫錯）：${failed.join("、")}`); process.exit(1); }
console.log(`已輸出 src/resume.pdf（${n} 頁）`);
if (n > 1) { console.error("超過一頁：請調整 resume.html 的 @media print，讓履歷壓在一頁 A4。"); process.exit(1); }
