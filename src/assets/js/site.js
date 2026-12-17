const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// 進場動畫：只在使用者沒有要求減少動態、而且瀏覽器支援時才加上
if (!reduce && "IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll("[data-reveal]").forEach((el) => {
    el.classList.add("reveal");
    io.observe(el);
  });
}

// 經歷路線：用每一站的圓點畫出一條蜿蜒的虛線，往下捲動時線會慢慢畫出來
const trip = document.querySelector(".trip");
if (trip) {
  const svg = trip.querySelector(".trip__line");
  const path = trip.querySelector(".trip__path");
  const stops = [...trip.querySelectorAll(".trip__stop")];
  let ys = [];

  const draw = () => {
    const box = trip.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    const pts = stops.map((s) => {
      const r = s.querySelector(".trip__dot").getBoundingClientRect();
      return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 };
    });
    ys = pts.map((p) => p.y);
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      // 先直直往下走，避開文字，再轉向下一站
      const a = pts[i - 1], b = pts[i], dy = b.y - a.y;
      d += ` C ${a.x} ${a.y + dy * 0.85}, ${b.x} ${b.y - dy * 0.85}, ${b.x} ${b.y}`;
    }
    path.setAttribute("d", d);
    update();
  };

  const update = () => {
    const box = trip.getBoundingClientRect();
    // 視窗高度 65% 的位置走到哪裡，線就畫到哪裡
    const reach = reduce ? box.height : Math.min(Math.max(innerHeight * 0.65 - box.top, 0), box.height);
    // 用 clip-path 從上往下露出虛線
    svg.style.clipPath = `inset(0 0 ${Math.max(box.height - reach, 0)}px 0)`;
    stops.forEach((s, i) => s.classList.toggle("is-reached", ys[i] <= reach + 2));
  };

  let ticking = false;
  addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { update(); ticking = false; });
  }, { passive: true });
  // 照片載入或視窗大小改變時，路線高度會變，重新畫一次
  if ("ResizeObserver" in window) new ResizeObserver(draw).observe(trip);
  else { addEventListener("resize", draw); addEventListener("load", draw); }
  draw();
}

// 短影音：先顯示封面，按下去才載入影片並播放（不拖慢首頁）
document.querySelectorAll(".reel__player").forEach((box) => {
  const btn = box.querySelector(".reel__cover");
  btn.addEventListener("click", () => {
    const v = document.createElement("video");
    v.src = box.dataset.video;
    v.controls = true; v.playsInline = true; v.autoplay = true;
    v.setAttribute("playsinline", "");
    v.poster = btn.querySelector("img").src;
    btn.replaceWith(v);
    v.play().catch(() => {});
  });
});

// 作品輪播：按鈕左右切換、底下圓點顯示第幾個；手機直接用手指滑
document.querySelectorAll(".carousel").forEach((car) => {
  const track = car.querySelector(".carousel__track");
  const slides = [...track.children];
  const dotsBox = car.querySelector(".carousel__dots");
  const btns = car.closest("section").querySelectorAll(".carousel__btn");
  const dots = slides.map((_, i) => {
    const d = document.createElement("button");
    d.type = "button";
    d.setAttribute("aria-label", `看第 ${i + 1} 個作品`);
    d.addEventListener("click", () => go(i));
    dotsBox.appendChild(d);
    return d;
  });
  dotsBox.removeAttribute("aria-hidden");
  const current = () => {
    const x = track.scrollLeft, max = track.scrollWidth - track.clientWidth;
    if (x >= max - 4) return slides.length - 1;
    let best = 0, dist = Infinity;
    slides.forEach((sl, i) => { const d = Math.abs(Math.min(sl.offsetLeft - track.offsetLeft, max) - x); if (d < dist) { dist = d; best = i; } });
    return best;
  };
  const go = (i) => {
    i = Math.max(0, Math.min(slides.length - 1, i));
    const max = track.scrollWidth - track.clientWidth;
    track.scrollTo({ left: Math.min(slides[i].offsetLeft - track.offsetLeft, max) });
  };
  const sync = () => {
    const i = current();
    dots.forEach((d, j) => d.setAttribute("aria-current", j === i ? "true" : "false"));
    const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
    btns.forEach((b) => { b.disabled = b.dataset.dir === "-1" ? track.scrollLeft <= 4 : atEnd; });
  };
  btns.forEach((b) => b.addEventListener("click", () => go(current() + Number(b.dataset.dir))));
  track.addEventListener("scroll", () => requestAnimationFrame(sync), { passive: true });
  addEventListener("resize", sync);
  sync();
});
