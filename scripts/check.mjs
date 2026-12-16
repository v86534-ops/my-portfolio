// 個人網站自動檢查（Playwright）
// 用法：node scripts/check.mjs [網站資料夾，預設 dist] [截圖資料夾，預設 screenshots]
// 會自己開一個本機伺服器，從 index.html 沿著站內連結走完所有頁面（404.html 也會檢查），
// 每頁用桌機 1440 寬與手機 390 寬各檢查一次並截圖。
//
// 錯誤（必修）：水平溢出、文字貼到畫面邊緣、圖片壞掉、圖片缺 alt、站內連結 404、錨點不存在、
//               同一個 t-* 字級 class 出現兩種字級、emoji、缺 title／viewport／description／lang、
//               按鈕高度 < 44px（手機）、履歷列印超過一頁 A4、頁面上出現「這裡放你的照片」這類指示語、
//               Email 是測試用信箱（example.com 等）或格式不對、文字和背景對比 < 3:1
// 警告（建議修）：還有【待補】【待確認】、還有佔位區塊（data-placeholder）、外部連結打不開、
//               圖片檔案 > 400KB、文字小於 12px、文字對比 < 4.5:1、字級不在層級表裡、resume.pdf 比 resume.html 舊
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync, mkdirSync, readdirSync } from "node:fs";
import { join, extname, resolve, normalize } from "node:path";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";

const DIR = resolve(process.argv[2] || "dist");
const OUT = resolve(process.argv[3] || "screenshots");
if (!existsSync(join(DIR, "index.html"))) {
  console.error(`在 ${DIR} 找不到 index.html。先跑 node scripts/build.mjs，或把網站資料夾當第一個參數傳進來。`);
  process.exit(2);
}

// ---------- 載入 Playwright ----------
const require = createRequire(import.meta.url);
let pw;
for (const p of [() => require("playwright"), () => require(join(process.cwd(), "node_modules", "playwright")), () => require(join(execSync("npm root -g").toString().trim(), "playwright"))]) {
  try { pw = p(); break; } catch {}
}
if (!pw) {
  console.error("這個檢查需要 Playwright（一個能自動開瀏覽器的工具）。請先在專案資料夾執行：\n  npm i -D playwright\n  npx playwright install chromium\n然後再跑一次。（會多出 package.json 和 package-lock.json，這兩個檔案要一起存進 Git。）");
  process.exit(2);
}

// ---------- 本機靜態伺服器 ----------
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".pdf": "application/pdf", ".json": "application/json", ".woff2": "font/woff2" };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  let f = normalize(join(DIR, p));
  if (!f.startsWith(DIR)) { res.writeHead(403); return res.end(); }
  if (!existsSync(f) && existsSync(f + ".html")) f += ".html";
  if (!existsSync(f) || statSync(f).isDirectory()) {
    const nf = join(DIR, "404.html");
    res.writeHead(404, { "content-type": TYPES[".html"] });
    return res.end(existsSync(nf) ? readFileSync(nf) : "404");
  }
  res.writeHead(200, { "content-type": TYPES[extname(f).toLowerCase()] || "application/octet-stream" });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const errors = [], warns = [];
const err = (page, msg) => errors.push(`[${page}] ${msg}`);
const warn = (page, msg) => warns.push(`[${page}] ${msg}`);
mkdirSync(OUT, { recursive: true });

const { chromium } = pw;
const browser = await chromium.launch();
const VIEWS = [
  { name: "1440", opts: { viewport: { width: 1440, height: 900 } } },
  { name: "390", opts: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
];

// ---------- 找出所有頁面 ----------
const pages = ["/index.html"], seen = new Set(pages);
const links = new Map(); // 站內連結 -> 出現在哪一頁
const external = new Map(); // 外部連結 -> 出現在哪一頁
const mails = new Map(); // Email -> 出現在哪一頁
const ctx0 = await browser.newContext(VIEWS[0].opts);
const p0 = await ctx0.newPage();
for (let i = 0; i < pages.length; i++) {
  const r = await p0.goto(BASE + pages[i], { waitUntil: "load" });
  if (!r || r.status() !== 200) continue;
  const hrefs = await p0.$$eval("a[href]", (as) => as.map((a) => a.href));
  for (const h of hrefs) {
    const u = new URL(h);
    if (u.protocol === "mailto:") { const m = decodeURIComponent(u.pathname); if (!mails.has(m)) mails.set(m, pages[i]); continue; }
    if (u.protocol === "tel:") continue;
    if (u.origin !== BASE) { if (/^https?:/.test(u.protocol) && !external.has(u.href)) external.set(u.href, pages[i]); continue; }
    if (!links.has(u.pathname + u.hash)) links.set(u.pathname + u.hash, pages[i]);
    let path = u.pathname.endsWith("/") ? u.pathname + "index.html" : u.pathname;
    if (!extname(path)) path += ".html";
    if (path.endsWith(".html") && !seen.has(path) && existsSync(join(DIR, decodeURIComponent(path)))) { seen.add(path); pages.push(path); }
  }
}
await ctx0.close();
if (existsSync(join(DIR, "404.html")) && !seen.has("/404.html")) { pages.push("/404.html"); seen.add("/404.html"); }

// ---------- 逐頁檢查 ----------
const EMOJI = /\p{Extended_Pictographic}/u;
const INSTRUCTION = /這裡放你的照片|請放上?你的|放你的照片|在這裡放/;
const typeSizes = { "1440": {}, "390": {} }; // class -> Set(size)
const allSizes = { "1440": new Map(), "390": new Map() }; // size -> 例子

for (const v of VIEWS) {
  const ctx = await browser.newContext(v.opts);
  const page = await ctx.newPage();
  for (const path of pages) {
    const res = await page.goto(BASE + path, { waitUntil: "networkidle" });
    const okStatus = path === "/404.html" ? 404 : 200;
    if (!res || (res.status() !== 200 && res.status() !== okStatus)) { if (v.name === "1440") err(path, `打不開（${res && res.status()}）`); continue; }
    await page.evaluate(async () => {
      await document.fonts.ready;
      const h = document.documentElement.scrollHeight;
      for (let y = 0; y < h; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
      await Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(700);
    const name = path.replace(/^\//, "").replace(/\.html$/, "").replace(/\//g, "_") || "index";
    await page.screenshot({ path: join(OUT, `${name}_${v.name}.png`), fullPage: true });
    await page.screenshot({ path: join(OUT, `${name}_${v.name}_top.png`) }); // 第一屏（全頁圖太長時先看這張）

    const r = await page.evaluate((mobile) => {
      const W = window.innerWidth, EDGE = 16;
      const o = { overflow: document.documentElement.scrollWidth - W, wide: [], edge: [], badImg: [], noAlt: [], sizes: {}, textSizes: [], small: [], tap: [], lowC: [], midC: [], placeholders: document.querySelectorAll("[data-placeholder]").length, text: document.body.innerText,
        title: !!document.title.trim(), viewport: !!document.querySelector('meta[name="viewport"]'), desc: !!document.querySelector('meta[name="description"]'), lang: document.documentElement.lang || "" };
      document.querySelectorAll("img").forEach((i) => {
        if (!i.complete || i.naturalWidth === 0) o.badImg.push(i.getAttribute("src"));
        if (!i.hasAttribute("alt")) o.noAlt.push(i.getAttribute("src"));
      });
      const isVisible = (el) => { const d = el.closest("details:not([open])"); if (d && !el.closest("summary")) return false; const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== "none" && s.visibility !== "hidden" && parseFloat(s.opacity) > 0 && b.width > 1 && b.height > 1 && b.right > 0 && b.left < W && b.bottom + window.scrollY > 0 && s.clipPath !== "inset(50%)" && s.clip !== "rect(0px, 0px, 0px, 0px)"; };
      const clippedByAncestor = (el) => { let a = el.parentElement; while (a && a !== document.body) { const ox = getComputedStyle(a).overflowX; if (ox === "auto" || ox === "scroll" || ox === "hidden" || ox === "clip") return true; a = a.parentElement; } return false; };
      // 文字對比：往上找第一個不透明的背景色；遇到背景圖或漸層就跳過（算不準）
      const rgba = (c) => {
        if (/^rgba?\(/.test(c)) { const m = c.match(/[\d.]+/g); return [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]]; }
        const k = c.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/); // color-mix() 算出來的顏色
        if (k) return [k[1] * 255, k[2] * 255, k[3] * 255, k[4] === undefined ? 1 : +k[4]];
        return null; // oklch() 這類算不準的就跳過
      };
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const opaque = (e) => { const st = getComputedStyle(e); if (st.backgroundImage && st.backgroundImage !== "none") return "img"; const c = rgba(st.backgroundColor); return c && c[3] > 0.9 ? c : null; };
      const bgOf = (el) => {
        let a = el, floating = false;
        while (a) {
          const o = opaque(a); if (o === "img") return null; if (o) break;
          const pos = getComputedStyle(a).position; if (pos === "absolute" || pos === "fixed") { floating = true; break; }
          a = a.parentElement;
        }
        if (!floating) { a = el; while (a) { const o = opaque(a); if (o === "img") return null; if (o) return o; a = a.parentElement; } return [255, 255, 255, 1]; }
        // 疊在別的東西上面的元素（例如程式碼框上的複製按鈕）：看它正下方實際是什麼
        el.scrollIntoView({ block: "center" });
        const r = el.getBoundingClientRect();
        for (const e of document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)) {
          if (e === el || el.contains(e)) continue;
          const o = opaque(e); if (o === "img") return null; if (o) return o;
        }
        return null; // 看不到正下方（例如收合的內容），跳過
      };
      const label = (el) => `${el.tagName.toLowerCase()}${el.classList.length ? "." + [...el.classList].join(".") : ""}「${el.textContent.trim().slice(0, 10)}」`;
      document.querySelectorAll("body *").forEach((el) => {
        if (!isVisible(el) || el.closest("svg")) return;
        const s = getComputedStyle(el);
        [...el.classList].filter((c) => /^t-[a-z0-9-]+$/.test(c)).forEach((c) => { (o.sizes[c] ||= []).push(s.fontSize); });
        const textNodes = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
        if (textNodes.length) {
          const fs = parseFloat(s.fontSize);
          if (!el.closest("[data-ui-mock], [aria-hidden='true']")) o.textSizes.push([s.fontSize, label(el)]);
          if (fs < 12 && !el.closest("[data-ui-mock]")) o.small.push(`${label(el)} ${fs}px`);
          const fg = rgba(s.color), bg = bgOf(el);
          if (fg && bg && fg[3] > 0.5 && !el.closest("[data-ui-mock], [aria-hidden='true']")) {
            const L1 = lum(fg), L2 = lum(bg), cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
            const large = fs >= 24 || (fs >= 18.66 && parseInt(s.fontWeight) >= 700);
            if (cr < 3) o.lowC.push(`${label(el)} ${cr.toFixed(1)}:1`);
            else if (cr < (large ? 3 : 4.5)) o.midC.push(`${label(el)} ${cr.toFixed(1)}:1`);
          }
          // 文字本身是否貼到畫面邊緣（用文字的實際範圍，不是元素的框）
          if (s.position !== "fixed" && !el.closest("pre, [data-scroll-x], [aria-hidden='true']") && !clippedByAncestor(el)) {
            const rg = document.createRange();
            for (const n of textNodes) {
              rg.selectNodeContents(n);
              for (const rc of rg.getClientRects()) {
                if (rc.width < 1) continue;
                if (rc.left < EDGE - 0.5 || rc.right > W - EDGE + 0.5) { o.edge.push(`${label(el)} 左 ${Math.round(rc.left)}／右 ${Math.round(W - rc.right)}px`); break; }
              }
            }
          }
        }
        const b = el.getBoundingClientRect();
        if (b.right > W + 1 && s.position !== "fixed" && !el.closest("pre, [data-scroll-x]") && !clippedByAncestor(el)) o.wide.push(`${label(el)} 右緣 ${Math.round(b.right)}px`);
        if (mobile && (el.matches("button, [role='button'], input[type='submit'], .btn, .button, [class*='btn-'], [class*='button-']")) && b.height < 43.5) o.tap.push(`${label(el)} 高 ${Math.round(b.height)}px`);
      });
      o.wide = [...new Set(o.wide)].slice(0, 5); o.edge = [...new Set(o.edge)].slice(0, 5); o.small = [...new Set(o.small)].slice(0, 5); o.tap = [...new Set(o.tap)].slice(0, 5); o.lowC = [...new Set(o.lowC)].slice(0, 5); o.midC = [...new Set(o.midC)].slice(0, 5);
      return o;
    }, v.name === "390");

    if (r.overflow > 0) err(path, `${v.name} 寬有水平捲動（多出 ${r.overflow}px）${r.wide.length ? "：" + r.wide.join("、") : ""}`);
    else if (r.wide.length) err(path, `${v.name} 寬有元素超出畫面：${r.wide.join("、")}`);
    if (r.edge.length) err(path, `${v.name} 寬有文字貼到畫面邊緣（離邊不到 16px，通常是左右邊距被蓋掉）：${r.edge.join("、")}`);
    if (r.badImg.length) err(path, `${v.name} 寬圖片載入失敗：${[...new Set(r.badImg)].join("、")}`);
    if (r.tap.length) err(path, `手機上按鈕太小（要 ≥ 44px 高）：${r.tap.join("、")}`);
    if (r.lowC.length) err(path, `${v.name} 寬有文字和背景太像、幾乎看不到（對比 < 3:1）：${r.lowC.join("、")}`);
    if (r.midC.length) warn(path, `${v.name} 寬有文字對比不足（一般文字要 ≥ 4.5:1，大字 ≥ 3:1）：${r.midC.join("、")}`);
    if (r.small.length) warn(path, `${v.name} 寬有小於 12px 的文字：${r.small.join("、")}`);
    if (v.name === "1440") {
      if (r.noAlt.length) err(path, `圖片缺 alt：${r.noAlt.join("、")}`);
      if (!r.title) err(path, "缺 <title>");
      if (!r.viewport) err(path, "缺 <meta name=\"viewport\">（手機會縮成一小塊）");
      if (!r.desc) err(path, "缺 <meta name=\"description\">");
      if (!/^zh-Hant/i.test(r.lang)) err(path, `<html lang> 應為 zh-Hant（目前：${r.lang || "沒有"}）`);
      const em = [...r.text].filter((ch) => EMOJI.test(ch) && !/[©®™]/.test(ch));
      if (em.length) err(path, `出現 emoji：${[...new Set(em)].join(" ")}（改用 SVG 圖示）`);
      const ins = r.text.match(INSTRUCTION);
      if (ins) err(path, `頁面上出現給學生看的指示語「${ins[0]}」：佔位要用中性的樣子（例：姓名縮寫），不能寫指示`);
      const todo = r.text.match(/【待補[^】]*】|【待確認】/g);
      if (todo) err(path, `頁面上還有 ${todo.length} 個【待補／待確認】標記：該段先不放，或補完再放`);
      if (r.placeholders) warn(path, `還有 ${r.placeholders} 個佔位區塊（data-placeholder），拿到照片或作品圖後要換掉`);
    }
    for (const [c, arr] of Object.entries(r.sizes)) arr.forEach((s) => ((typeSizes[v.name][c] ||= new Set()).add(s)));
    for (const [s, l] of r.textSizes) if (!allSizes[v.name].has(s)) allSizes[v.name].set(s, `${path} ${l}`);
  }

  // 履歷列印：一頁 A4
  if (v.name === "1440") {
    for (const path of pages.filter((p) => /resume|cv|履歷/i.test(p))) {
      await page.goto(BASE + path, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      await page.emulateMedia({ media: "print" });
      const buf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true }); // 只在記憶體裡算頁數，不留檔案
      const n = (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
      await page.setViewportSize({ width: 794, height: 1123 }); // A4 寬
      await page.screenshot({ path: join(OUT, `${path.replace(/^\//, "").replace(/\.html$/, "").replace(/\//g, "_")}_print.png`), fullPage: true });
      await page.setViewportSize(VIEWS[0].opts.viewport);
      await page.emulateMedia({ media: "screen" });
      if (n > 1) err(path, `列印成 A4 會變成 ${n} 頁，履歷要壓在一頁（注意：A4 寬約 794px，會落在手機斷點，@media print 要把版面改回桌機樣子）`);
    }
  }
  await ctx.close();
}

// ---------- 全站字級一致性 ----------
for (const [vw, map] of Object.entries(typeSizes)) {
  for (const [c, set] of Object.entries(map)) if (set.size > 1) err("全站", `${vw} 寬：.${c} 出現 ${set.size} 種字級（${[...set].join("、")}），同一層級要同一個字級`);
}
for (const [vw, map] of Object.entries(allSizes)) {
  const ladderSet = new Set(Object.values(typeSizes[vw]).flatMap((s) => [...s]));
  if (!ladderSet.size) continue;
  const off = [...map].filter(([s]) => !ladderSet.has(s));
  if (off.length) warn("全站", `${vw} 寬：有文字的字級不在層級表裡（${off.slice(0, 4).map(([s, l]) => `${s} ${l}`).join("、")}）。介面示意圖請包在 data-ui-mock 裡；其他請改用 t-* class`);
}
const ladder = Object.fromEntries(Object.entries(typeSizes["1440"]).map(([c, s]) => [c, [...s][0]]));

// ---------- 站內連結與錨點 ----------
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
for (const [link, from] of links) {
  const [p, hash] = link.split("#");
  let f = normalize(join(DIR, decodeURIComponent(p.endsWith("/") ? p + "index.html" : p)));
  if (!existsSync(f) && existsSync(f + ".html")) f += ".html";
  if (!existsSync(f)) { err(from, `連結壞掉：${link}`); continue; }
  if (hash && f.endsWith(".html") && !new RegExp(`id=["']${reEsc(decodeURIComponent(hash))}["']`).test(readFileSync(f, "utf8"))) err(from, `找不到錨點 #${hash}（在 ${p}）`);
}

// ---------- 外部連結（網路不穩可能誤報，所以只列警告） ----------
await Promise.all([...external].map(async ([url, from]) => {
  try {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 8000);
    let res = await fetch(url, { method: "HEAD", redirect: "follow", signal: ac.signal }).catch(() => null);
    if (!res || res.status >= 400) res = await fetch(url, { method: "GET", redirect: "follow", signal: ac.signal });
    clearTimeout(t);
    if (res.status >= 400 && ![401, 403, 429, 999].includes(res.status)) warn(from, `外部連結回傳 ${res.status}：${url}`);
    else if ([401, 403, 429, 999].includes(res.status)) warn(from, `外部連結擋自動檢查（${res.status}），請手動打開確認：${url}`);
  } catch { warn(from, `外部連結打不開（網址錯了，或暫時連不到）：${url}`); }
}));

// ---------- Email ----------
for (const [m, from] of mails) {
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(m)) err(from, `Email 格式不對：${m}`);
  else if (/@(.+\.)?(example\.(com|org|net)|test|invalid|localhost)$/i.test(m) || /@.*\b(demo|test|fake)\b/i.test(m)) err(from, `Email 看起來是測試用信箱，收不到信：${m}（請學生給自己真的會收的信箱）`);
}

// ---------- 履歷 PDF 是不是最新的 ----------
{
  const srcDir = resolve(DIR, "..", "src");
  const rh = join(srcDir, "resume.html"), rp = join(srcDir, "resume.pdf");
  if (existsSync(rh) && existsSync(rp) && statSync(rh).mtimeMs > statSync(rp).mtimeMs + 1000) warn("履歷", "src/resume.html 改過了，但 resume.pdf 還是舊的：先跑 node scripts/resume-pdf.mjs，再 build");
}

// ---------- 圖片檔案大小 ----------
const walk = (d) => readdirSync(d).flatMap((x) => { const q = join(d, x); return statSync(q).isDirectory() ? walk(q) : [q]; });
for (const f of walk(DIR)) if (/\.(png|jpe?g|webp|gif)$/i.test(f)) { const kb = statSync(f).size / 1024; if (kb > 400) warn("圖片", `${f.replace(DIR, "")} 有 ${Math.round(kb)}KB，建議壓到 400KB 以下（轉 webp）`); }

await browser.close();
server.close();

// ---------- 報告 ----------
console.log(`\n檢查了 ${pages.length} 頁：${pages.join("、")}`);
console.log(`截圖存在：${OUT}`);
console.log(`字級（1440 寬）：${Object.entries(ladder).map(([c, s]) => `${c} ${s}`).join("｜") || "沒有找到 t-* class"}`);
console.log(`外部連結：檢查了 ${external.size} 個`);
console.log(`\n錯誤 ${errors.length} 個${errors.length ? "（必修）" : ""}`);
errors.forEach((e) => console.log("  ✕ " + e));
console.log(`警告 ${warns.length} 個${warns.length ? "（逐條判斷）" : ""}`);
warns.forEach((w) => console.log("  ▸ " + w));
console.log(errors.length ? "\n結果：還沒過，修完再跑一次。" : "\n結果：自動檢查通過。接著用眼睛看截圖，再跑作品集健檢表。");
process.exit(errors.length ? 1 : 0);
