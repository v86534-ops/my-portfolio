# 把「獅尾四季春」字型裁成只包含網站用到的字，檔案會從約 6MB 變成幾十 KB。
# 用法：python3 scripts/subset_font.py <原始 woff2 資料夾>
# 改過網站文字後要重跑一次；新字沒裁進來時，瀏覽器會先用 Noto Serif TC 頂替。
import sys, pathlib, re
from fontTools import subset
root = pathlib.Path(__file__).resolve().parent.parent
src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / "fonts-src"
text = ""
for f in (root / "src").rglob("*.html"):
    text += re.sub(r"<[^>]+>", " ", f.read_text(encoding="utf-8"))
chars = set(text) | set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz，。、；：！？「」『』（）｜・—–-…")
out = root / "src" / "assets" / "fonts"
out.mkdir(parents=True, exist_ok=True)
for weight in ["Bold"]:
    opts = subset.Options(); opts.flavor = "woff2"; opts.layout_features = ["*"]
    font = subset.load_font(str(src / f"SweiSpringCJKtc-{weight}.woff2"), opts)
    s = subset.Subsetter(opts); s.populate(text="".join(sorted(chars))); s.subset(font)
    dst = out / f"SweiSpringCJKtc-{weight}.subset.woff2"
    subset.save_font(font, str(dst), opts)
    print(dst.name, dst.stat().st_size // 1024, "KB,", len(chars), "字")
