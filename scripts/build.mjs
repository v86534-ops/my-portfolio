// 把 src/ 複製成 dist/（Cloudflare 上線用的資料夾）
// 用法：node scripts/build.mjs
// 純靜態網站不需要打包，這一步只是把「要上線的檔案」和「開發用檔案」分開。
import { cpSync, rmSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "src");
const dist = join(root, "dist");

if (!existsSync(src)) {
  console.error("找不到 src/ 資料夾。請在網站專案的根目錄執行：node scripts/build.mjs");
  process.exit(1);
}
rmSync(dist, { recursive: true, force: true });
cpSync(src, dist, { recursive: true, filter: (p) => !p.endsWith(".DS_Store") });

let n = 0;
const walk = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : n++; });
walk(dist);
console.log(`dist 準備好了：${n} 個檔案`);
