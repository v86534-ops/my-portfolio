// 本機預覽：node scripts/preview.mjs [資料夾，預設 dist] [埠號，預設 8080]
// 開一個本機伺服器，用瀏覽器打開它印出的網址就能看網站。按 Ctrl＋C 結束。
// 不要直接雙擊 html 檔：那樣打開時，用 / 開頭的路徑（例如 404 頁的樣式）會找不到。
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, resolve, normalize } from "node:path";

const DIR = resolve(process.argv[2] || "dist");
const PORT = Number(process.argv[3] || 8080);
if (!existsSync(join(DIR, "index.html"))) {
  console.error(`在 ${DIR} 找不到 index.html。先跑 node scripts/build.mjs。`);
  process.exit(1);
}
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".pdf": "application/pdf", ".json": "application/json", ".woff2": "font/woff2" };
createServer((req, res) => {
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
}).listen(PORT, "127.0.0.1", () => console.log(`網站開好了：http://localhost:${PORT}\n（按 Ctrl＋C 結束）`));
