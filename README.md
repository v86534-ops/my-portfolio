# 林宸羽 Vivian 個人網站

純 HTML／CSS 的靜態網站。網站上的文字都來自 `content.md`，設計規則都在 `DESIGN.md`。

## 在自己電腦上預覽

需要先裝 Node.js（nodejs.org 下載 LTS 版）。

```
node scripts/build.mjs      # 把 src/ 整理成要上線的 dist/
node scripts/preview.mjs    # 開本機預覽，打開它印出的網址
```

不要直接雙擊 html 檔，有些樣式會找不到。

## 上線（Cloudflare）

```
npx wrangler login          # 第一次才需要，瀏覽器會跳出來請你按 Allow
node scripts/build.mjs
npx wrangler deploy
```

網址名稱在 `wrangler.toml` 的 `name`（目前是 my-portfolio，要跟 Cloudflare 上的 Worker 名稱一樣）。

## 改了網站文字之後

標題用的字型「獅尾四季春」只裁出網站用到的字。改了標題文字、出現新字時，要重新裁一次（需要 Python 和 `pip install fonttools brotli`，原始字型從 github.com/max32002/swei-spring 的 WebFont/CJK TC 下載）：

```
python3 scripts/subset_font.py 原始字型資料夾
```

沒重裁的話，新字會先用 Noto Serif TC 顯示，不會壞掉，只是那幾個字長得稍微不一樣。

## 字型授權

獅尾四季春 Swei Spring：SIL Open Font License 1.1，授權全文在 `src/assets/fonts/OFL.txt`。
