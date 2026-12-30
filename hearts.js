// Streams of tiny Amo hearts behind some sections: Matrix rain on near-straight lines. The hearts sit still in their
// cells, drawn crisp (no glow), and a light steps down each line one heart at a time with a short, sharp tail.
// The hearts float as they go: every line drifts slowly, some up and some down, and each has its own way of turning a
// full circle (flat like a wheel, round like a coin, or head over heels), with a ripple running along the line.
{
const PLACES = [ // section, tint (null keeps the neon colors), faintest, brightest, icon size, how much the lines wave (a little unless said)
  ['#make', null, .2, .95, 38], ['#mini', null, .3, .95, 34], ['#how', null, .22, .8, 45, .22]
];
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, icon = new Image(), fields = [];
const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const sprite = tint => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 192; x.drawImage(icon, 0, 0, 192, 192); if (tint) { x.globalCompositeOperation = 'source-in'; x.fillStyle = tint; x.fillRect(0, 0, 192, 192); } return c; };
function field([sel, tint, low, high, size, wave = .22], n) {
  const el = document.querySelector(sel); if (!el) return;
  const cv = document.createElement('canvas'); cv.className = 'hearts'; cv.setAttribute('aria-hidden', 'true'); el.prepend(cv); el.classList.add('has-hearts');
  const f = { cv, x: cv.getContext('2d'), art: sprite(tint), low, high, size, wave, seen: false, w: 0, h: 0, lines: [], words: [] };
  const fit = () => {
    const w = el.clientWidth, h = el.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (w === f.w && h === f.h) return;
    f.w = w; f.h = h; cv.width = w * d; cv.height = h * d; f.x.setTransform(d, 0, 0, d, 0, 0);
    const r = rand(77 + n * 991), gap = (w < 700 ? 92 : 128) * size / 36, lean = (n % 2 ? -1 : 1) * .3, reach = h * .3; f.lines = [];
    for (let b = -reach - 60; b < w + reach + 60; b += gap * (.75 + r() * .5)) f.lines.push({ b, lean, a: (54 + r() * 60) * wave, q: 120 + r() * 90, p: r() * 7, z: .7 + r() * .6, run: 60 + r() * 70, at: r(), tail: 150 + r() * 130, slide: (7 + r() * 11) * (r() < .35 ? -1 : 1), style: f.lines.length % 3, spin: (r() < .5 ? -1 : 1) * 6.283 / (9 + r() * 9), ripple: .5 + r() * .9, bob: 2 + r() * 3 });
    // Where the words are, so hearts can go quiet behind them.
    const o = el.getBoundingClientRect(); f.words = [...el.querySelectorAll('h2,h3,p,label,legend,button,#tag')].map(e => { const g = document.createRange(); g.selectNodeContents(e); const b = g.getBoundingClientRect(); return [b.left - o.left - 16, b.top - o.top - 12, b.right - o.left + 16, b.bottom - o.top + 12]; }).filter(b => b[2] - b[0] > 40);
    paint(f, clock);
  };
  const resized = new ResizeObserver(fit); resized.observe(el);
  const seen = new IntersectionObserver(l => { f.seen = l[0].isIntersecting; }, { rootMargin: '60px' }); seen.observe(el);
  fields.push(f); fit();
}
function paint(f, t) {
  const { x, w, h } = f; x.clearRect(0, 0, w, h);
  for (const l of f.lines) {
    const s = f.size * l.z, step = s * 1.45, span = h + l.tail + 200, head = Math.floor(((l.at * span + t * l.run * 1.25) % span - 60) / step) * step, drift = t * l.slide, off = ((drift % step) + step) % step, first = Math.floor(drift / step);
    const X = y => l.b + l.lean * (y - h / 2) + l.a * Math.sin(y / l.q + l.p) + l.a * .4 * Math.sin(y / (l.q * .43) + l.p * 2);
    for (let i = 0, y0 = -step + off; y0 < h + step; i++, y0 += step) {
      const id = i - first, a = t * l.spin + id * l.ripple, y = y0 + Math.sin(t * .7 + id * 1.3) * l.bob, cx = X(y); if (cx < -s || cx > w + s) continue;
      const back = head - y, lit = back < -1 ? 0 : Math.max(0, 1 - back / l.tail);
      const quiet = f.words.some(b => cx > b[0] && cx < b[2] && y > b[1] && y < b[3]);
      x.globalAlpha = quiet ? f.low * .55 : f.low + (f.high - f.low) * lit * lit;
      const k = s * (back > -1 && back < 1 ? 1.3 : 1);
      x.save(); x.translate(cx, y); x.imageSmoothingQuality = 'high';
      const turn = Math.cos(a), thin = (turn < 0 ? -1 : 1) * Math.max(.1, Math.abs(turn));
      if (l.style === 0) x.rotate(a); else if (l.style === 1) x.scale(thin, 1); else { x.rotate(Math.sin(a * .5) * .35); x.scale(1, thin); } x.drawImage(f.art, -k / 2, -k / 2, k, k); x.restore();
    }
  }
  x.globalAlpha = 1;
}
let clock = 9, last = 0;
const loop = now => { requestAnimationFrame(loop); if (now - last < 32 || document.hidden || document.documentElement.classList.contains('still')) return; clock += Math.min(now - last, 100) / 1000; last = now; for (const f of fields) if (f.seen) paint(f, clock); };
icon.onload = () => { PLACES.forEach(field); if (!calm) requestAnimationFrame(loop); };
// The icon without its soft glow layers, so small hearts are drawn as clean lines.
fetch('heart.svg').then(a => a.text()).then(t => { icon.src = URL.createObjectURL(new Blob([t.replace(/<path[^>]*filter="url\(#b[12]\)"[^>]*\/>/g, '')], { type: 'image/svg+xml' })); }).catch(() => { icon.src = 'heart.svg'; });
}
