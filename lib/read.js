// READING A AMO from a picture (a camera frame, a photo, a screenshot). No imports from Node: runs in the browser.
//
//   1. Ink or not, for every pixel (compared with its own neighbourhood, so shadows and glare do not matter).
//   2. Join touching ink pixels into shapes. An Amo is three shapes around one point: the drop, its ring, the frame.
//   3. The frame's inner edge is a circle seen at a tilt: an ellipse. The ellipse plus where the drop sits give the
//      exact map from the flat mark to the picture, perspective included.
//   4. Ring 0 says which way is up (and whether the picture is mirrored). Then every cell is read at its middle.
//   5. Reed-Solomon repairs what dirt, folds or glare got wrong (src/amo/rs.js).
// It tries ink-on-paper and light-on-dark, so the same reader takes a printed mark and one glowing on a screen.
import { SIZES, SYNC, sectors, frameRadius, decodeCells, LASERS, LASER_SYNC_ROWS, laserWidth, laserShape, laserSync, decodeLaser } from './symbol.js';

const MAX_SIDE = 900;

/**
 * { width, height, data: RGBA bytes } -> { bytes, fixed, mirrored, ... } or null. A ring answers with `rings`, `centre`
 * and `frame` (an ellipse); a laser with `shape: 'laser'`, `size` and `corners` (tip left, tip right, base right, base left).
 */
export function readAmo(image, { adaptive = false } = {}) {
  if (adaptive) {
    // Search the dominant polarity first. Preserve the ordinary decoder as a
    // fallback for rings, mixed backgrounds and larger, noisy cells.
    const base = shrink(image);
    let dark = 0, samples = 0;
    for (let i = 0; i < base.data.length; i += 4 * 97) {
      if (base.data[i + 1] < 128) dark++;
      samples++;
    }
    const light = dark * 2 > samples;
    const { width: w, height: h, scale } = base;
    const ink = thresholdLocal(toGrey(base, light), w, h);
    const shapes = label(ink, w, h);
    const hit = readLaser(ink, w, h, shapes, true);
    if (hit) return { ...hit, corners: hit.corners.map(([x, y]) => ({ x: x * scale, y: y * scale })) };
  }
  const base = shrink(image);
  for (const pass of [{ light: false, global: false }, { light: true, global: false }, { light: false, global: true }, { light: true, global: true }]) {
    const grey = toGrey(base, pass.light), ink = pass.global ? thresholdGlobal(grey, base.width, base.height) : thresholdLocal(grey, base.width, base.height);
    const shapes = label(ink, base.width, base.height), found = locate(shapes, base.width, base.height);
    for (const mark of found) {
      const result = readMark(ink, base.width, base.height, mark);
      if (result) {
        const k = base.scale;
        return { ...result, centre: { x: mark.cx * k, y: mark.cy * k }, frame: { x: mark.ellipse.x * k, y: mark.ellipse.y * k, a: mark.ellipse.a * k, b: mark.ellipse.b * k, angle: mark.ellipse.angle } };
      }
    }
    const blade = readLaser(ink, base.width, base.height, shapes);
    if (blade) return { ...blade, corners: blade.corners.map(([x, y]) => ({ x: x * base.scale, y: y * base.scale })) };
  }
  return null;
}

function shrink({ width, height, data }) {
  // Whole steps only, and never below MAX_SIDE: a long laser's cells are small, and halving a 1200 picture loses them.
  const step = Math.max(1, Math.floor(Math.max(width, height) / MAX_SIDE));
  if (step === 1) return { width, height, data, scale: 1 };
  const w = Math.floor(width / step), h = Math.floor(height / step), out = new Uint8ClampedArray(w * h * 4), n = step * step;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < step; dy++) for (let dx = 0; dx < step; dx++) { const i = ((y * step + dy) * width + x * step + dx) * 4; r += data[i]; g += data[i + 1]; b += data[i + 2]; }
    const o = (y * w + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
  }
  return { width: w, height: h, data: out, scale: step };
}

// Ink on paper: brightness as the eye sees it. Light on dark: the strongest colour channel, turned over, so every
// colour of the spectrum counts as ink.
function toGrey({ width, height, data }, light) {
  const grey = new Uint8Array(width * height);
  for (let i = 0, p = 0; p < grey.length; i += 4, p++) grey[p] = light ? 255 - Math.max(data[i], data[i + 1], data[i + 2]) : (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
  return grey;
}

function thresholdLocal(grey, w, h) {
  const sums = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += grey[y * w + x]; sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row; } }
  const half = Math.max(8, Math.round(Math.max(w, h) / 12)), ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - half), y1 = Math.min(h, y + half + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - half), x1 = Math.min(w, x + half + 1);
      const mean = (sums[y1 * (w + 1) + x1] - sums[y0 * (w + 1) + x1] - sums[y1 * (w + 1) + x0] + sums[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      if (grey[y * w + x] < mean * 0.82 - 4) ink[y * w + x] = 1;
    }
  }
  return ink;
}

function thresholdGlobal(grey, w, h) {
  const hist = new Uint32Array(256); for (const v of grey) hist[v]++;
  let total = 0; for (let i = 0; i < 256; i++) total += i * hist[i];
  let below = 0, sumBelow = 0, best = 0, cut = 127;
  for (let t = 0; t < 256; t++) {
    below += hist[t]; if (!below) continue;
    const above = grey.length - below; if (!above) break;
    sumBelow += t * hist[t];
    const d = sumBelow / below - (total - sumBelow) / above, score = below * above * d * d;
    if (score > best) { best = score; cut = t; }
  }
  const ink = new Uint8Array(w * h); for (let i = 0; i < ink.length; i++) if (grey[i] <= cut) ink[i] = 1;
  return ink;
}

// Touching ink pixels (up, down, left, right) share a label.
function label(ink, w, h) {
  const labels = new Int32Array(w * h), parent = [0];
  const find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!ink[i]) continue;
    const left = x ? labels[i - 1] : 0, up = y ? labels[i - w] : 0;
    if (left && up) { const a = find(left), b = find(up); labels[i] = a < b ? a : b; if (a !== b) parent[a < b ? b : a] = a < b ? a : b; }
    else if (left || up) labels[i] = left || up;
    else { parent.push(parent.length); labels[i] = parent.length - 1; }
  }
  const shapes = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!labels[i]) continue;
    const id = labels[i] = find(labels[i]);
    let s = shapes.get(id); if (!s) shapes.set(id, s = { id, n: 0, sx: 0, sy: 0, x0: x, x1: x, y0: y, y1: y });
    s.n++; s.sx += x; s.sy += y; if (x < s.x0) s.x0 = x; if (x > s.x1) s.x1 = x; if (y > s.y1) s.y1 = y;
  }
  return { labels, shapes };
}

const RAYS = 120;
// A shape that lies wholly inside the drop's box is part of the drop: the hollow of a letter cut into it.
const within = (s, box) => s.x0 >= box.x0 && s.x1 <= box.x1 && s.y0 >= box.y0 && s.y1 <= box.y1;
// Find drop + ring + frame: from a compact shape's middle, every direction meets the same ring first and, further out,
// the same frame.
function locate({ labels, shapes }, w, h) {
  const marks = [];
  for (const drop of shapes.values()) {
    const bw = drop.x1 - drop.x0 + 1, bh = drop.y1 - drop.y0 + 1;
    if (bw < 5 || bh < 5 || drop.n < bw * bh * 0.28 /* a disc fills 0.79 of its box; a drop holding a photo may be little more than its rim */ || bw > bh * 3 || bh > bw * 3) continue;
    // The middle of the drop's box, not of its ink: initials cut into the drop must not move the centre.
    const cx = (drop.x0 + drop.x1) / 2, cy = (drop.y0 + drop.y1) / 2, reach = Math.hypot(w, h);
    let ring = 0, common = null;
    for (let d = 0; d < 8 && common !== false; d++) {
      const dx = Math.cos(d * Math.PI / 4), dy = Math.sin(d * Math.PI / 4), seen = new Set();
      let first = 0;
      for (let t = 1; t < reach; t++) {
        const x = Math.round(cx + dx * t), y = Math.round(cy + dy * t);
        if (x < 0 || y < 0 || x >= w || y >= h) break;
        const id = labels[y * w + x];
        if (id && id !== drop.id && !within(shapes.get(id), drop)) { if (!first) first = id; else if (id !== first) seen.add(id); }
      }
      if (!first || (ring && first !== ring)) { common = false; break; }
      ring = first;
      common = common ? new Set([...common].filter(id => seen.has(id))) : seen;
      if (!common.size) common = false;
    }
    if (!common) continue;
    const ringShape = shapes.get(ring), ringSize = Math.max(ringShape.x1 - ringShape.x0, ringShape.y1 - ringShape.y0) + 1;
    if (ringSize < Math.max(bw, bh) * 1.5 || ringSize > Math.max(bw, bh) * 3.6) continue;
    for (const frame of [...common].sort((a, b) => shapes.get(a).n - shapes.get(b).n)) {
      const points = [];
      for (let k = 0; k < RAYS; k++) {
        const dx = Math.cos(k * 2 * Math.PI / RAYS), dy = Math.sin(k * 2 * Math.PI / RAYS);
        for (let t = 1; t < reach; t += 0.5) {
          const x = Math.round(cx + dx * t), y = Math.round(cy + dy * t);
          if (x < 0 || y < 0 || x >= w || y >= h) break;
          if (labels[y * w + x] === frame) { points.push([cx + dx * (t - 0.25), cy + dy * (t - 0.25)]); break; }
        }
      }
      if (points.length < RAYS * 0.9) continue;
      const ellipse = fitEllipse(points, cx, cy);
      if (ellipse && ellipse.b > ellipse.a * 0.3) marks.push({ cx, cy, ellipse });
    }
  }
  return marks.sort((a, b) => b.ellipse.a - a.ellipse.a).slice(0, 6);
}

// Least squares conic A x^2 + B xy + C y^2 + D x + E y = 1 through the edge points, then its centre, axes and angle.
function fitEllipse(points, cx, cy) {
  let scale = 0; for (const [x, y] of points) scale += Math.hypot(x - cx, y - cy); scale /= points.length;
  const M = Array.from({ length: 5 }, () => new Float64Array(6));
  for (const [px, py] of points) {
    const x = (px - cx) / scale, y = (py - cy) / scale, row = [x * x, x * y, y * y, x, y];
    for (let i = 0; i < 5; i++) { for (let j = 0; j < 5; j++) M[i][j] += row[i] * row[j]; M[i][5] += row[i]; }
  }
  for (let i = 0; i < 5; i++) {
    let p = i; for (let r = i + 1; r < 5; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    if (Math.abs(M[p][i]) < 1e-12) return null;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < 5; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c < 6; c++) M[r][c] -= f * M[i][c]; }
  }
  const [A, B, C, D, E] = M.map((row, i) => row[5] / row[i]), det = 4 * A * C - B * B;
  if (det <= 0) return null;
  const x0 = (B * E - 2 * C * D) / det, y0 = (B * D - 2 * A * E) / det;
  const k = 1 + A * x0 * x0 + B * x0 * y0 + C * y0 * y0, angle = 0.5 * Math.atan2(B, A - C);
  const c = Math.cos(angle), s = Math.sin(angle), l1 = A * c * c + B * c * s + C * s * s, l2 = A * s * s - B * c * s + C * c * c;
  if (l1 <= 0 || l2 <= 0 || k <= 0) return null;
  let a = Math.sqrt(k / l1) * scale, b = Math.sqrt(k / l2) * scale, turn = angle;
  if (b > a) { [a, b] = [b, a]; turn += Math.PI / 2; }
  return { x: cx + x0 * scale, y: cy + y0 * scale, a, b, angle: turn };
}

// The map from the flat mark (frame's inner edge = the unit circle, drop at the origin) to the picture. A tilted circle
// is an ellipse, but its middle is not where the circle's centre lands; the drop is. The stretch that slides the
// origin to the drop while keeping the unit circle in place is the missing piece of perspective.
function flatToPicture(mark) {
  const { x, y, a, b, angle } = mark.ellipse, c = Math.cos(angle), s = Math.sin(angle);
  const dx = mark.cx - x, dy = mark.cy - y, px = (dx * c + dy * s) / a, py = (-dx * s + dy * c) / b;
  const beta = Math.min(0.9, Math.hypot(px, py)), dir = Math.atan2(py, px), gamma = 1 / Math.sqrt(1 - beta * beta);
  const cd = Math.cos(dir), sd = Math.sin(dir);
  return (u, v) => {
    const ru = u * cd + v * sd, rv = -u * sd + v * cd;                  // turn so the drop lies along one axis
    const bu = gamma * ru + gamma * beta, bw = gamma * beta * ru + gamma; // slide the origin to the drop
    const fu = (bu * cd - rv * sd) / bw, fv = (bu * sd + rv * cd) / bw;
    return [x + a * fu * c - b * fv * s, y + a * fu * s + b * fv * c];
  };
}

function readMark(ink, w, h, mark) {
  const map = flatToPicture(mark);
  const sample = (r, angle) => {
    const [x, y] = map(r * Math.sin(angle), -r * Math.cos(angle)), xi = Math.round(x), yi = Math.round(y);
    if (xi < 1 || yi < 1 || xi >= w - 1 || yi >= h - 1) return 0;
    let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += ink[(yi + dy) * w + xi + dx];
    return n >= 5 ? 1 : 0;
  };
  const FINE = 8, steps = SYNC.length * FINE;
  for (const rings of Object.keys(SIZES).map(Number)) {
    const unit = 1 / frameRadius(rings), ring0 = new Uint8Array(steps);
    for (let i = 0; i < steps; i++) ring0[i] = sample(5.5 * unit, i * 2 * Math.PI / steps);
    // How well ring 0 matches the pattern at each turn, counting five samples across every cell so the peak is sharp.
    let best = { score: 0 };
    for (const mirrored of [false, true]) {
      const scores = new Uint16Array(steps);
      for (let shift = 0; shift < steps; shift++) {
        let score = 0;
        for (let j = 0; j < SYNC.length; j++) for (let o = -2; o <= 2; o++) {
          const at = (Math.round((j + 0.5) * FINE) + o) * (mirrored ? -1 : 1) + shift;
          if (ring0[((at % steps) + steps) % steps] === SYNC[j]) score++;
        }
        scores[shift] = score;
      }
      const top = Math.max(...scores);
      if (top <= best.score) continue;
      // Several neighbouring turns can tie: take the middle of the run.
      let first = scores.indexOf(top), run = 1;
      while (scores[(first + steps - 1) % steps] === top && run < steps) { first = (first + steps - 1) % steps; run++; }
      run = 1; while (scores[(first + run) % steps] === top && run < steps) run++;
      best = { score: top, shift: first + (run - 1) / 2, mirrored };
    }
    if (best.score < SYNC.length * 5 * 0.78) continue;
    const turn = best.shift * 2 * Math.PI / steps, way = best.mirrored ? -1 : 1;
    const out = decodeCells(rings, (k, j) => sample((5.5 + k) * unit, turn + way * (j + 0.5) * 2 * Math.PI / sectors(k)));
    if (out) return { bytes: out.bytes, fixed: out.fixed, rings, mirrored: best.mirrored };
  }
  return null;
}

// ── The laser: one four-cornered outline, long and tapering ───────────────────────────────────────────────────────
// Its frame is a single shape with rounded corners. A straight line is fitted along each of its four outer edges;
// where those lines meet are the blade's four corners, and four corners give the exact map from the flat blade to
// the picture, perspective included. The three
// rows at the base say which end is which and whether the picture is mirrored.
function readLaser(ink, w, h, { labels, shapes }, fine = false) {
  const big = [...shapes.values()].filter(s => Math.max(s.x1 - s.x0, s.y1 - s.y0) >= 40 && s.n >= 80)
    .sort((a, b) => Math.hypot(b.x1 - b.x0, b.y1 - b.y0) - Math.hypot(a.x1 - a.x0, a.y1 - a.y0)).slice(0, 5);
  for (const shape of big) {
    const quad = fourCorners(labels, w, h, shape);
    if (!quad) continue;
    const out = readBlade(ink, w, h, quad, fine);
    if (out) return out;
  }
  return null;
}

function fourCorners(labels, w, h, s) {
  const px = [];
  for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) if (labels[y * w + x] === s.id) px.push(x, y);
  if (px.length < 160) return null;
  const far = (fx, fy) => { let best = 0, d = -1; for (let i = 0; i < px.length; i += 2) { const q = (px[i] - fx) ** 2 + (px[i + 1] - fy) ** 2; if (q > d) { d = q; best = i; } } return [px[best], px[best + 1]]; };
  let p1 = far(s.sx / s.n, s.sy / s.n), p2 = far(p1[0], p1[1]); p1 = far(p2[0], p2[1]);
  // Along the blade (t, from p1 towards p2) and across it (u). The two furthest points are opposite corners, so this
  // is a few degrees off the blade's own middle line: near enough to sort the outline into its four edges.
  const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]); if (len < 40) return null;
  const ax = (p2[0] - p1[0]) / len, ay = (p2[1] - p1[1]) / len, bins = Math.ceil(len) + 2;
  const hi = new Float64Array(bins).fill(-Infinity), lo = new Float64Array(bins).fill(Infinity), near = new Map(), end = new Map();
  for (let i = 0; i < px.length; i += 2) {
    const dx = px[i] - p1[0], dy = px[i + 1] - p1[1], t = dx * ax + dy * ay, u = -dx * ay + dy * ax, b = Math.round(t), c = Math.round(u);
    if (b >= 0 && b < bins) { if (u > hi[b]) hi[b] = u; if (u < lo[b]) lo[b] = u; }
    if (t < len * 0.14 && !(near.get(c) <= t)) near.set(c, t);
    if (t > len * 0.86 && !(end.get(c) >= t)) end.set(c, t);
  }
  // A straight line through points (a, b): b = k a + m.
  const fit = points => {
    if (points.length < 4) return null;
    let sa = 0, sb = 0; for (const [a, b] of points) { sa += a; sb += b; } sa /= points.length; sb /= points.length;
    let aa = 0, ab = 0; for (const [a, b] of points) { aa += (a - sa) ** 2; ab += (a - sa) * (b - sb); }
    return aa < 1e-9 ? null : { k: ab / aa, m: sb - ab / aa * sa };
  };
  const left = [], right = [];
  for (let b = Math.ceil(len * 0.16); b <= len * 0.84; b++) if (hi[b] > -Infinity) { left.push([b, hi[b] + 0.5]); right.push([b, lo[b] - 0.5]); }
  const L = fit(left), R = fit(right); if (!L || !R) return null;
  // Each end: the outermost points across the middle of its width (its corners are rounded).
  const across = (map, t, out) => {
    const a = L.k * t + L.m, b = R.k * t + R.m, mid = (a + b) / 2, half = Math.abs(a - b) * 0.2, points = [];
    for (const [c, v] of map) if (Math.abs(c - mid) <= half) points.push([c, v + out]);
    return fit(points);
  };
  const N = across(near, 0, -0.5), E = across(end, len, 0.5); if (!N || !E) return null;
  // Where a side (u = k t + m) meets an end (t = k u + m), back in the picture.
  const meet = (side, cap) => { const d = 1 - cap.k * side.k; if (Math.abs(d) < 1e-6) return null; const t = (cap.k * side.m + cap.m) / d, u = side.k * t + side.m; return [p1[0] + t * ax - u * ay, p1[1] + t * ay + u * ax]; };
  const quad = [meet(L, N), meet(R, N), meet(R, E), meet(L, E)];
  return quad.every(Boolean) ? quad : null;
}

// The map that carries four flat points onto four picture points (and every point between with them).
function fourPointMap(from, to) {
  const M = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    M.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let i = 0; i < 8; i++) {
    let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    if (Math.abs(M[p][i]) < 1e-10) return null;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < 8; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c < 9; c++) M[r][c] -= f * M[i][c]; }
  }
  const g = M.map((row, i) => row[8] / row[i]);
  return (x, y) => { const k = g[6] * x + g[7] * y + 1; return [(g[0] * x + g[1] * y + g[2]) / k, (g[3] * x + g[4] * y + g[5]) / k]; };
}

function readBlade(ink, w, h, quad, fine) {
  const side = k => Math.hypot(quad[(k + 1) % 4][0] - quad[k][0], quad[(k + 1) % 4][1] - quad[k][1]);
  // Turn the corners so the two short sides are (0,1) and (2,3), the shorter of them first: most likely the tip.
  let q = side(0) + side(2) > side(1) + side(3) ? [quad[1], quad[2], quad[3], quad[0]] : quad;
  if (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) > Math.hypot(q[3][0] - q[2][0], q[3][1] - q[2][1])) q = [q[2], q[3], q[0], q[1]];
  const ways = [q, [q[1], q[0], q[3], q[2]], [q[2], q[3], q[0], q[1]], [q[3], q[2], q[1], q[0]]];
  for (let size = 0; size < LASERS.length; size++) {
    const L = LASERS[size], flat = laserShape(L).corners, first = L.rows - LASER_SYNC_ROWS;
    for (const to of ways) {
      const reader = corners => {
        const map = fourPointMap(flat, corners);
        return map && ((i, j) => {
          const [x, y] = map(-laserWidth(L, i) / 2 + j + 0.5, 2.5 + i), xi = Math.round(x), yi = Math.round(y);
          if (xi < 1 || yi < 1 || xi >= w - 1 || yi >= h - 1) return 0;
          if (fine) {
            const a = Math.floor(x), b = Math.floor(y), dx = x - a, dy = y - b, k = b * w + a;
            const top = ink[k] * (1 - dx) + ink[k + 1] * dx;
            const bottom = ink[k + w] * (1 - dx) + ink[k + w + 1] * dx;
            return top * (1 - dy) + bottom * dy >= 0.5 ? 1 : 0;
          }
          let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += ink[(yi + dy) * w + xi + dx];
          return n >= 5 ? 1 : 0;
        });
      };
      // The tip is narrow, so a pixel's error in its width reads as the page leaning away, and the rows slide along
      // the blade. Try the tip as found, then a little wider and a little narrower, until the base rows match the
      // fixed pattern and the bytes check.
      const mx = (to[0][0] + to[1][0]) / 2, my = (to[0][1] + to[1][1]) / 2;
      for (let step = 0; step <= (fine ? 72 : 24); step++) {
        const e = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (fine ? 0.004 : 0.012), tip = p => [mx + (p[0] - mx) * (1 + e), my + (p[1] - my) * (1 + e)];
        const sample = reader([tip(to[0]), tip(to[1]), to[2], to[3]]); if (!sample) continue;
        let same = 0, all = 0;
        for (let r = 0; r < LASER_SYNC_ROWS; r++) for (let j = 0, n = laserWidth(L, first + r); j < n; j++, all++) if (sample(first + r, j) === laserSync(r, j)) same++;
        if (same < all * 0.82) continue;
        const out = decodeLaser(size, sample);
        if (!out) continue;
        let turn = 0; for (let k = 0; k < 4; k++) turn += to[k][0] * to[(k + 1) % 4][1] - to[(k + 1) % 4][0] * to[k][1];
        return { bytes: out.bytes, fixed: out.fixed, shape: 'laser', size, mirrored: turn < 0, corners: to };
      }
    }
  }
  return null;
}
