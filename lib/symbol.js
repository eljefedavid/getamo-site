// THE AMO SYMBOL: OMNIA's own scannable mark (docs/AMO.md). Not a QR code and not readable by one.
//
// A drop and its ripples. In units of one ring width (u), from the centre out:
//   0   - 1.5   the drop, solid
//   2.5 - 3.5   a solid ring (with the drop: the mark a reader finds first)
//   5   - 6     ring 0: a fixed 32-cell pattern that says which way is up, and whether the picture is mirrored
//   6   - 5+R   rings 1..R-1: the bytes, as short arcs. Ring k has 32 + 6k cells
//   R+6 - R+7   the frame, solid, which gives a reader the tilt of the page
// R is 8, 12, 16 or 20. The bytes carry Reed-Solomon check bytes (about a quarter of the mark), so a scratched, folded
// or partly covered mark still reads. No imports from Node: this file also runs in the browser (the scanner page).
import { cameraSvg } from './camera.js';
import { rsEncode, rsDecode } from './rs.js';

/** Rings -> check bytes. Payload room is capacity - parity - 1 (one length byte). */
export const SIZES = Object.freeze({ 8: 14, 12: 26, 16: 40, 20: 58 });
export const SYNC = Object.freeze([...'10001110001011011110010001001011'].map(Number));
export const sectors = ring => 32 + 6 * ring;
const dataBits = rings => { let n = 0; for (let k = 1; k < rings; k++) n += sectors(k); return n; };
export const capacity = rings => Math.floor(dataBits(rings) / 8);
export const room = rings => capacity(rings) - SIZES[rings] - 1;
export const frameRadius = rings => rings + 6;
export const outerRadius = rings => rings + 9; // with the quiet margin

// A fixed stream that evens out dark and light, so no ring can come out solid.
function maskBits(count) {
  const out = new Uint8Array(count);
  let s = 0x9e3779b9;
  for (let i = 0; i < count; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; out[i] = s & 1; }
  return out;
}
const masks = new Map();
const maskFor = rings => { let m = masks.get(rings); if (!m) masks.set(rings, m = maskBits(dataBits(rings))); return m; };

/** Bytes -> the smallest symbol that holds them: { rings, cells } where cells[k][j] is 1 for ink. */
export function encodeSymbol(payload, { rings = null } = {}) {
  const bytes = Uint8Array.from(payload);
  const size = rings ?? Object.keys(SIZES).map(Number).find(r => room(r) >= bytes.length);
  if (!size || !SIZES[size] || room(size) < bytes.length) throw new Error(`An Amo holds at most ${room(20)} bytes`);
  const data = new Uint8Array(capacity(size) - SIZES[size]);
  data[0] = bytes.length; data.set(bytes, 1);
  for (let i = bytes.length + 1; i < data.length; i++) data[i] = (i * 151 + 17) & 255; // filler, never read
  const word = rsEncode(data, SIZES[size]), mask = maskFor(size), cells = [Array.from(SYNC)];
  let bit = 0;
  for (let k = 1; k < size; k++) {
    const row = new Array(sectors(k));
    for (let j = 0; j < row.length; j++, bit++) row[j] = ((bit < word.length * 8 ? (word[bit >> 3] >> (7 - (bit & 7))) & 1 : 0) ^ mask[bit]);
    cells.push(row);
  }
  return { rings: size, cells, bytes };
}

/** Cells read off a picture -> { bytes, fixed } or null. `at(ring, cell)` answers 1 for ink. */
export function decodeCells(rings, at) {
  const word = new Uint8Array(capacity(rings)), mask = maskFor(rings);
  let bit = 0;
  for (let k = 1; k < rings; k++) for (let j = 0, n = sectors(k); j < n; j++, bit++) {
    if (bit >= word.length * 8) continue;
    if ((at(k, j) ? 1 : 0) ^ mask[bit]) word[bit >> 3] |= 1 << (7 - (bit & 7));
  }
  const fixed = rsDecode(word, SIZES[rings]);
  if (!fixed || fixed.data[0] > room(rings)) return null;
  return { bytes: fixed.data.slice(1, 1 + fixed.data[0]), fixed: fixed.fixed };
}

const HALF = 0.4, INSET = 0.1, MAX_RUN = 5; // an arc is 0.8u thick with round ends; at most five cells run together
/** The arcs to draw: { ring, r, from, to } in radians, clockwise from the top, along the middle of each ring. */
export function arcs(symbol) {
  const out = [];
  symbol.cells.forEach((row, ring) => {
    const n = row.length, r = 5.5 + ring, step = 2 * Math.PI / n, pad = (HALF + INSET) / r;
    const start = row.every(Boolean) ? 0 : row.findIndex((v, j) => v && !row[(j + n - 1) % n]);
    if (start < 0) return;
    for (let i = 0; i < n;) {
      if (!row[(start + i) % n]) { i++; continue; }
      let len = 1;
      while (len < MAX_RUN && i + len < n && row[(start + i + len) % n]) len++;
      const from = (start + i) * step + pad, to = (start + i + len) * step - pad;
      out.push({ ring, r, from, to: Math.max(to, from + 1e-4) });
      i += len;
    }
  });
  return out;
}

const point = (r, a) => [r * Math.sin(a), -r * Math.cos(a)];
export const SPECTRUM = Object.freeze(['#8b38ff', '#216bff', '#00efff', '#69ff9d', '#efff00', '#ffb300', '#ff334b']);

/** OMAI's vibes, low to high on the frequency scale (the glow colours; black and grey are left out: they do not read on a dark ground). */
export const VIBES = Object.freeze({ fear: '#ff2a2a', courage: '#ffae00', love: '#2f7bff', joy: '#00feff', enlightenment: '#fdff02' });
const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
/** The colour at t (0 centre, 1 edge) along a list of colours. */
/** As bright as the colour goes: a blend of two vibes dips towards grey, and a reader needs every cell to stay light. */
const bright = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), top = Math.max(...v); if (top < 24) return '#ffffff'; return '#' + v.map(n => Math.round(n * 255 / top).toString(16).padStart(2, '0')).join(''); };
const along = (colours, t) => { const x = Math.min(0.9999, Math.max(0, t)) * (colours.length - 1), i = Math.floor(x); return bright(mix(colours[i], colours[i + 1], x - i)); };

/**
 * The mark as a picture. Themes change only how it looks; the cells, and so what a reader sees, are the same.
 *   omnia  OMNIA's spectrum on a dark ground (screens)
 *   ink    one ink on paper (print)
 *   vibe   OMAI's vibes as lit metal: each ring its own colour, rising from the centre out. With `vibe` set to one
 *          vibe's name the whole mark glows in that colour.
 *   look   a design of the maker's own (cleanLook): their colours, metal, LED glow, initials, a name and a logo.
 *          A look with `vibe: true` is drawn in the colour of the vibe named by `vibe`, when one is named.
 */
export function symbolSvg(symbol, { size = 480, theme = 'omnia', vibe = null, look = null, bare = false, ink = '#0a1030', paper = '#ffffff', title = 'OMNIA Amo', level = 0, motion = false } = {}) {
  const R = outerRadius(symbol.rings), F = frameRadius(symbol.rings), f = n => +n.toFixed(3);
  const d = list => list.map(a => {
    const [x0, y0] = point(a.r, a.from), [x1, y1] = point(a.r, a.to);
    return `M${f(x0)} ${f(y0)}A${a.r} ${a.r} 0 ${a.to - a.from > Math.PI ? 1 : 0} 1 ${f(x1)} ${f(y1)}`;
  }).join('');
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-R} ${-R} ${2 * R} ${2 * R}" width="${size}" height="${size}" role="img" aria-label="${title}">`;
  const ground = c => `<rect x="${-R}" y="${-R}" width="${2 * R}" height="${2 * R}" rx="${f(R * 0.18)}" fill="${c}"/>`;
  // The laser is the shape every theme draws. The ring is drawn only for a look that names it (`shape: 'ring'`).
  const laser = symbol.bytes && !(look && typeof look === 'object' && look.shape === 'ring');
  if (laser && theme === 'look') return laserSvg(encodeLaser(symbol.bytes), look, { size, title, bare, vibe, level, motion });
  if (laser && theme === 'vibe') return laserSvg(encodeLaser(symbol.bytes), { colours: VIBES[vibe] ? [VIBES[vibe]] : Object.values(VIBES), vibe: false }, { size, title, bare: true, level, motion });
  if (laser && theme === 'omnia') return laserSvg(encodeLaser(symbol.bytes), { colours: [0, 2, 3, 4, 6].map(i => SPECTRUM[i]), vibe: false }, { size, title, bare: true, level, motion });
  if (laser) return laserSvg(encodeLaser(symbol.bytes), look, { size, title, bare: true, plain: { ink, paper } });
  if (theme === 'look') return lookSvg(symbol, look, { size, title, bare, vibe });
  // The vibe look is the metal-and-LED finish in OMAI's vibe colours: all of them, or the one named.
  if (theme === 'vibe') return lookSvg(symbol, { colours: VIBES[vibe] ? [VIBES[vibe]] : Object.values(VIBES) }, { size, title });
  const dark = theme === 'omnia', stroke = dark ? 'url(#amo-ink)' : ink;
  const stops = SPECTRUM.map((c, i) => `<stop offset="${f(i / (SPECTRUM.length - 1))}" stop-color="${c}"/>`).join('');
  return open +
    (dark ? `<defs><linearGradient id="amo-ink" gradientUnits="userSpaceOnUse" x1="${-F}" y1="${F}" x2="${F}" y2="${-F}">${stops}</linearGradient></defs>` : '') +
    ground(dark ? '#030609' : paper) +
    `<g fill="none" stroke="${stroke}"><circle r="${F + 0.5}" stroke-width="1"/><circle r="3" stroke-width="1"/>` +
    `<path d="${d(arcs(symbol))}" stroke-width="${2 * HALF}" stroke-linecap="round"/></g><circle r="1.5" fill="${stroke}"/></svg>`;
}

// ── A design of the maker's own ────────────────────────────────────────────────────────────────────────────────
// What may change is what a reader does not depend on: colour (kept light: a reader needs every cell lighter than the
// ground), a metal finish, an LED glow, initials or a small photo in the drop, and a plate under the mark with a name and a logo.
// The plate is outside the frame, so anything may be drawn there. The cells themselves never change.
export const LOOK_LIMITS = Object.freeze({ colours: 5, initials: 3, name: 24, logo: 44000, photo: 24000, dimmest: 0.6 });
const HEX = /^#[0-9a-f]{6}$/i;
/**
 * Finishes: light no colour picker can make (more stops than a look may hold). They are earned, not chosen: a code's
 * own scans unlock them, and scanning a code that wears one unlocks it for the scanner (src/amo/amo.js).
 */
export const FINISHES = Object.freeze({
  ember: Object.freeze(['#ff2a2a', '#ff5a1f', '#ff8a00', '#ffb300', '#ffd24a', '#fff3b0']),
  aurora: Object.freeze(['#8b38ff', '#2f7bff', '#00efff', '#69ff9d', '#00efff', '#ff2bd6']),
  prism: Object.freeze(['#ff334b', '#ffb300', '#efff00', '#69ff9d', '#00efff', '#216bff', '#8b38ff']),
});
/** Scans that lift a code a level, and the finish each level unlocks for its maker. */
export const LEVELS = Object.freeze([{ scans: 10, finish: 'ember' }, { scans: 100, finish: 'aurora' }, { scans: 1000, finish: 'prism' }]);
export const levelOf = scans => LEVELS.filter(l => scans >= l.scans).length;
/** The shapes a mark can take: the laser unless a look names the ring. The bytes are the same in each; a reader takes either. */
export const SHAPES = Object.freeze(['laser', 'ring']);
/** Any input -> a look that is safe to keep and to draw. Nothing in it is trusted before this. */
export function cleanLook(input) {
  const o = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const colours = (Array.isArray(o.colours) ? o.colours : []).filter(c => typeof c === 'string' && HEX.test(c)).slice(0, LOOK_LIMITS.colours).map(c => c.toLowerCase());
  const initials = [...String(o.initials ?? '')].filter(ch => /[\p{L}\p{N}]/u.test(ch)).slice(0, LOOK_LIMITS.initials).join('').toUpperCase();
  const name = [...String(o.name ?? '').replace(/[^\p{L}\p{N} .&'·@_-]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, LOOK_LIMITS.name).join('').trim();
  const picture = (v, most) => (typeof v === 'string' && v.length <= most && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : null);
  const logo = picture(o.logo, LOOK_LIMITS.logo), photo = picture(o.photo, LOOK_LIMITS.photo);
  const b = Number(o.brightness);
  return { colours: colours.length ? colours : Object.values(VIBES), brightness: Number.isFinite(b) ? Math.min(1, Math.max(LOOK_LIMITS.dimmest, b)) : 1,
    led: o.led !== false, metal: o.metal !== false, initials, name, logo, photo, shape: SHAPES.includes(o.shape) ? o.shape : 'laser',
    // It follows its maker's vibe unless they say no (owner, 2026-12-21: the live vibe when there is one, their own colours when not).
    vibe: o.vibe !== false, finish: typeof o.finish === 'string' && Object.hasOwn(FINISHES, o.finish) ? o.finish : null,
    // Its own page (/amo/show/…), to open by link or put inside any app or site. Off until its maker says so.
    page: o.page === true,
    // The black vibe: the laser drawn in charcoal, a shade off its own black ground. Laser only; a live vibe or a finish overrides it.
    dark: o.dark === true };
}
// A look that follows its maker's vibe (look.vibe) takes that vibe's colour whenever the product drawing it says which
// vibe it is now; everything else of the look stays. With no vibe given it keeps its own colours. Nothing is stored.
const live = (look, vibe) => (look.vibe && VIBES[vibe] ? { ...look, colours: [VIBES[vibe]], finish: null, dark: false } : look);
/** How dim the black look is drawn: charcoal, still lighter than the ground so a reader finds it. */
export const DARK_LIGHT = 0.26;
const dim = (c, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const xml = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

// `bare` draws the look without what names its maker: no initials, name or logo (a product's anonymous hours).
function lookSvg(symbol, input, { size = 480, title = 'OMNIA Amo', bare = false, vibe = null } = {}) {
  const look = { ...live(cleanLook(input), vibe), ...(bare ? { initials: '', name: '', logo: null, photo: null } : {}) }, R = outerRadius(symbol.rings), F = frameRadius(symbol.rings), f = n => +n.toFixed(3);
  const plate = look.name || look.logo ? PLATE : 0, H = 2 * R + plate;
  const scale = look.colours.length === 1 ? [mix(look.colours[0], '#ffffff', 0.45), look.colours[0], look.colours[0]] : look.colours;
  const at = r => dim(along(scale, r / (F + 1)), look.brightness);
  const byRing = Array.from({ length: symbol.rings }, () => []);
  for (const a of arcs(symbol)) byRing[a.ring].push(a);
  const d = (list, dr) => list.map(a => {
    const r = f(a.r + dr), [x0, y0] = point(r, a.from), [x1, y1] = point(r, a.to);
    return `M${f(x0)} ${f(y0)}A${r} ${r} 0 ${a.to - a.from > Math.PI ? 1 : 0} 1 ${f(x1)} ${f(y1)}`;
  }).join('');
  // Every stroke of the mark once: `paint(r)` gives the stroke, `w` scales the width, `dr` moves it towards the centre.
  const strokes = (paint, w = 1, dr = 0, more = '') => `<g fill="none" stroke-linecap="round"${more}><circle r="${f(3 + dr)}" stroke="${paint(3)}" stroke-width="${f(w)}"/>` +
    byRing.map((list, k) => (list.length ? `<path d="${d(list, dr)}" stroke="${paint(5.5 + k)}" stroke-width="${f(2 * HALF * w)}"/>` : '')).join('') +
    `<circle r="${f(F + 0.5 + dr)}" stroke="${paint(F + 0.5)}" stroke-width="${f(w)}"/></g>`;
  const drop = fill => `<circle r="1.5" fill="${fill}"/>`;
  const defs = [], layers = [];
  if (look.led) {
    defs.push(`<filter id="amo-glow" x="${-R}" y="${-R}" width="${2 * R}" height="${f(H)}" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="0.6"/></filter>`,
      `<filter id="amo-haze" x="${-R}" y="${-R}" width="${2 * R}" height="${f(H)}" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="1.5"/></filter>`);
    // Two blurred copies underneath: a wide haze and a tight glow, both faint so the gaps between cells stay dark.
    layers.push(`<g filter="url(#amo-haze)" opacity="0.22">${strokes(at)}${drop(at(0))}</g>`, `<g filter="url(#amo-glow)" opacity="0.55">${strokes(at)}${drop(at(0))}</g>`);
  }
  if (look.metal) {
    // Metal: a darker rim, the colour as a raised face, a light line along the inner edge, and bands of reflection.
    defs.push(`<linearGradient id="amo-sheen" gradientUnits="userSpaceOnUse" x1="${-F}" y1="${-F}" x2="${F}" y2="${F}">` +
      [[0, 0], [0.14, 0.05], [0.27, 0.7], [0.36, 0.05], [0.55, 0], [0.68, 0.5], [0.78, 0.04], [1, 0.25]].map(([o, a]) => `<stop offset="${o}" stop-color="#ffffff" stop-opacity="${a}"/>`).join('') + `</linearGradient>`,
      `<radialGradient id="amo-dome" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="0.55" stop-color="#ffffff" stop-opacity="0.15"/><stop offset="1" stop-color="#000000" stop-opacity="0.25"/></radialGradient>`);
    layers.push(strokes(r => dim(at(r), 0.6)), strokes(at, 0.74), strokes(() => 'url(#amo-sheen)', 0.74), strokes(() => '#ffffff', 0.16, -0.14, ' opacity="0.8"'), drop(at(0)), drop('url(#amo-dome)'));
  } else layers.push(strokes(at), drop(at(0)));
  // LED: a white-hot line down the middle of every stroke.
  if (look.led) layers.push(strokes(() => '#ffffff', 0.2, 0, ' opacity="0.75"'));
  defs.push(RAIL_DEFS);
  layers.push(rail((w, stroke, more = '') => `<circle r="${f(F + 0.5)}" fill="none" stroke="${stroke}" stroke-width="${w}"${more}/>`, at(F + 0.5), dim(at(F + 0.5), 0.6)));
  // A photo in the drop: inside a rim of the drop's own colour, which is what a reader still finds. The designer
  // lightens the photo before it is kept, so it also reads as part of the drop. It takes the place of initials.
  if (look.photo) {
    defs.push(`<clipPath id="amo-face"><circle r="1.12"/></clipPath>`);
    layers.push(`<image href="${look.photo}" x="-1.12" y="-1.12" width="2.24" height="2.24" preserveAspectRatio="xMidYMid slice" clip-path="url(#amo-face)"/>`);
  } else if (look.initials) {
    const n = [...look.initials].length, fs = [0, 1.9, 1.3, 0.95][n];
    layers.push(`<text y="${f(fs * 0.36)}" text-anchor="middle" font-family="Arial Black,Helvetica Neue,Helvetica,Arial,sans-serif" font-weight="900" font-size="${fs}" fill="#030609">${xml(look.initials)}</text>`);
  }
  if (plate) plateInto(look, scale, R, R, defs, layers);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-R} ${-R} ${2 * R} ${f(H)}" width="${size}" height="${Math.round(size * H / (2 * R))}" role="img" aria-label="${xml(title)}">` +
    `<defs>${defs.join('')}</defs><rect x="${-R}" y="${-R}" width="${2 * R}" height="${f(H)}" rx="${f(R * 0.18)}" fill="#030609"/>` + layers.join('') + `</svg>`;
}

// The border, always: a raised LED rail. A dark shoulder, the colour as the face, a fine grain across it, a lighter
// crown, and a white-hot hairline down the middle, over a tight glow of its own. It stays inside the frame's own
// width, so a reader finds the same edges. `line(width, stroke, more)` draws the border once.
const RAIL_DEFS = `<pattern id="amo-grain" patternUnits="userSpaceOnUse" width="0.24" height="0.24" patternTransform="rotate(38)"><rect width="0.24" height="0.24" fill="#ffffff" fill-opacity="0.05"/><rect width="0.08" height="0.24" fill="#ffffff" fill-opacity="0.3"/></pattern>` +
  `<filter id="amo-edge" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.28"/></filter>`;
const rail = (line, colour, rim) => line(1.1, colour, ' filter="url(#amo-edge)" opacity="0.8"') + line(1, rim) + line(0.8, colour) + line(0.8, 'url(#amo-grain)') +
  line(0.46, '#ffffff', ' opacity="0.38"') + line(0.2, '#ffffff', ' opacity="0.8"') + line(0.07, '#ffffff');

// The plate: a name and a logo under the mark, outside the frame, so it is no part of what a reader reads.
// `half` is half the picture's width and `top` where the plate starts.
const PLATE = 5.4;
function plateInto(look, scale, half, top, defs, layers) {
  const f = n => +n.toFixed(3), side = 3.6, gap = 0.9, room = 2 * half - 4 - (look.logo ? side + gap : 0), count = [...look.name].length;
  const fs = count ? Math.min(1.9, room / (count * 0.74)) : 0, wide = count * fs * 0.74, all = wide + (look.logo ? side + (count ? gap : 0) : 0), y = top + PLATE / 2 - 1.1;
  defs.push(`<linearGradient id="amo-plate" gradientUnits="userSpaceOnUse" x1="${f(-all / 2)}" y1="0" x2="${f(all / 2)}" y2="0">` + scale.map((c, i) => `<stop offset="${f(scale.length > 1 ? i / (scale.length - 1) : 0)}" stop-color="${dim(bright(c), look.brightness)}"/>`).join('') + `</linearGradient>`,
    `<clipPath id="amo-logo"><rect x="${f(-all / 2)}" y="${f(y - side / 2)}" width="${side}" height="${side}" rx="0.7"/></clipPath>`);
  if (look.logo) layers.push(`<image href="${look.logo}" x="${f(-all / 2)}" y="${f(y - side / 2)}" width="${side}" height="${side}" preserveAspectRatio="xMidYMid meet" clip-path="url(#amo-logo)"/>`);
  if (count) {
    const text = more => `<text x="${f(all / 2 - wide / 2)}" y="${f(y + fs * 0.35)}" text-anchor="middle" font-family="Helvetica Neue,Helvetica,Arial,sans-serif" font-weight="800" font-size="${f(fs)}" letter-spacing="${f(fs * 0.08)}"${more}>${xml(look.name)}</text>`;
    if (look.led) layers.push(text(' fill="url(#amo-plate)" filter="url(#amo-glow)" opacity="0.6"'));
    layers.push(text(' fill="url(#amo-plate)"'));
    if (look.metal) layers.push(text(' fill="#ffffff" opacity="0.28"'));
  }
}

// ── THE LASER: the same bytes as a tall, tapering blade ─────────────────────────────────────────────────────────────
// A second shape for the same code (look.shape = 'laser'). From the tip down, in units of one cell (u):
//   0 - 1        the frame's top edge;  1 - 2  quiet
//   2 - 2+rows   the rows, one u each. Row i is floor(tip + (base - tip) * i / (rows - 1)) cells wide, centred.
//                The last three rows are a fixed pattern that says which end is the tip and whether the picture is
//                mirrored; the rows above them carry the bytes, with the same Reed-Solomon check bytes as the ring.
//   then 1 quiet and the frame's bottom edge. The frame's sides run 1u outside the widest a row can be.
// Every corner is rounded. A reader finds the frame (one outline), fits a line along each of its four straight edges,
// and where those lines meet gives the exact map to the picture.
// Its outline is the outline of a vibe: the narrow end 0.391 of the wide end, the wide end's corners rounded by an
// eighth of its width and the narrow end a little more so its inside edge is round too, the same on the left as on the right. `tip` is worked out
// from `base` and `rows` so that ratio is exact (it need not be a whole number; a row holds the whole cells that fit).
const VIBE_TAPER = 0.391, VIBE_ROUND_WIDE = 0.127, VIBE_ROUND_NARROW = 0.27;
const blade = (rows, base, parity) => {
  // half(0) / half(rows + 4) = VIBE_TAPER, where half(y) = (tip + (base - tip) * (y - 2.5) / (rows - 1)) / 2 + 2
  const a0 = -2.5 / (rows - 1), a1 = (rows + 1.5) / (rows - 1);
  const tip = (VIBE_TAPER * (base * a1 + 4) - base * a0 - 4) / (1 - a0 - VIBE_TAPER * (1 - a1));
  return Object.freeze({ rows, tip, base, parity });
};
export const LASERS = Object.freeze([blade(96, 9, 14), blade(124, 12, 26), blade(146, 16, 40), blade(170, 20, 58)]);
export const LASER_SYNC_ROWS = 3;
export const laserWidth = (L, i) => Math.floor(L.tip + (L.base - L.tip) * i / (L.rows - 1) + 1e-9);
const laserBits = L => { let n = 0; for (let i = 0; i < L.rows - LASER_SYNC_ROWS; i++) n += laserWidth(L, i); return n; };
export const laserCapacity = L => Math.floor(laserBits(L) / 8);
export const laserRoom = L => laserCapacity(L) - L.parity - 1;
/**
 * Where things are. The blade is `length` long, tip at y = 0; `half(y)` is half its outer width at y. `corners` are
 * where its straight edges meet (tip left, tip right, base right, base left): the corners themselves are rounded.
 * `rail` is the middle line of the border, as points all the way round.
 */
export function laserShape(L) {
  const length = L.rows + 4, half = y => (L.tip + (L.base - L.tip) * (y - 2.5) / (L.rows - 1)) / 2 + 2;
  const mid = y => half(y) - 0.5, yt = 0.5, yb = length - 0.5, rt = Math.max(0.3, 2 * half(0) * VIBE_ROUND_NARROW - 0.5), rb = 2 * half(length) * VIBE_ROUND_WIDE - 0.5;
  const rail = [], curve = (p0, c, p1, n = 10) => { for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; rail.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]); } };
  curve([mid(yt) - rt, yt], [mid(yt), yt], [mid(yt + rt), yt + rt]);            // tip right
  curve([mid(yb - rb), yb - rb], [mid(yb), yb], [mid(yb) - rb, yb]);            // base right
  curve([-(mid(yb) - rb), yb], [-mid(yb), yb], [-mid(yb - rb), yb - rb]);       // base left
  curve([-mid(yt + rt), yt + rt], [-mid(yt), yt], [-(mid(yt) - rt), yt]);       // tip left
  return { length, half, corners: [[-half(0), 0], [half(0), 0], [half(length), length], [-half(length), length]], rail };
}
function stream(count, seed) {
  const out = new Uint8Array(count);
  let s = seed;
  for (let i = 0; i < count; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; out[i] = s & 1; }
  return out;
}
const LASER_SYNC = stream(96, 0x51ed270b);
/** The fixed cell of sync row `row` (0, 1, 2), cell j. */
export const laserSync = (row, j) => LASER_SYNC[row * 32 + j];
const laserMasks = new Map();
const laserMask = L => { let m = laserMasks.get(L); if (!m) laserMasks.set(L, m = stream(laserBits(L), 0x9e3779b9)); return m; };

/** Bytes -> the smallest laser that holds them: { shape: 'laser', size, cells } where cells[i][j] is 1 for ink, row 0 at the tip. */
export function encodeLaser(payload) {
  const bytes = Uint8Array.from(payload), size = LASERS.findIndex(L => laserRoom(L) >= bytes.length);
  if (size < 0) throw new Error(`A laser Amo holds at most ${laserRoom(LASERS[LASERS.length - 1])} bytes`);
  const L = LASERS[size], data = new Uint8Array(laserCapacity(L) - L.parity);
  data[0] = bytes.length; data.set(bytes, 1);
  for (let i = bytes.length + 1; i < data.length; i++) data[i] = (i * 151 + 17) & 255;
  const word = rsEncode(data, L.parity), mask = laserMask(L), cells = [];
  let bit = 0;
  for (let i = 0; i < L.rows; i++) {
    const row = new Array(laserWidth(L, i)), sync = i - (L.rows - LASER_SYNC_ROWS);
    for (let j = 0; j < row.length; j++) {
      if (sync >= 0) row[j] = laserSync(sync, j);
      else { row[j] = ((bit < word.length * 8 ? (word[bit >> 3] >> (7 - (bit & 7))) & 1 : 0) ^ mask[bit]); bit++; }
    }
    cells.push(row);
  }
  return { shape: 'laser', size, cells, bytes };
}
/** Cells read off a picture -> { bytes, fixed } or null. `at(row, cell)` answers 1 for ink. */
export function decodeLaser(size, at) {
  const L = LASERS[size], word = new Uint8Array(laserCapacity(L)), mask = laserMask(L);
  let bit = 0;
  for (let i = 0; i < L.rows - LASER_SYNC_ROWS; i++) for (let j = 0, n = laserWidth(L, i); j < n; j++, bit++) {
    if (bit >= word.length * 8) continue;
    if ((at(i, j) ? 1 : 0) ^ mask[bit]) word[bit >> 3] |= 1 << (7 - (bit & 7));
  }
  const fixed = rsDecode(word, L.parity);
  if (!fixed || fixed.data[0] > laserRoom(L)) return null;
  return { bytes: fixed.data.slice(1, 1 + fixed.data[0]), fixed: fixed.fixed };
}
/** The bars to draw: { y, from, to } along the middle of each row, x from the blade's centre line. */
export function laserBars(laser) {
  const out = [];
  laser.cells.forEach((row, i) => {
    const n = row.length, y = 2.5 + i, pad = HALF + INSET;
    for (let j = 0; j < n;) {
      if (!row[j]) { j++; continue; }
      let len = 1;
      while (len < MAX_RUN && j + len < n && row[j + len]) len++;
      out.push({ y, from: -n / 2 + j + pad, to: -n / 2 + j + len - pad });
      j += len;
    }
  });
  return out;
}
/** Is there ink at (x, y)? x from the centre line, y from the tip. The same shapes laserSvg draws. */
export function laserInkAt(laser, x, y, bars = laserBars(laser)) {
  const { length, half, rail } = laserShape(LASERS[laser.size]), ax = Math.abs(x);
  if (y < 0 || y > length || ax > half(y)) return false;
  if (y < 2 || y > length - 2 || ax > half(y) - 1.6) {
    // the border: within half a cell of its middle line
    for (let i = 0; i < rail.length; i++) {
      const [x0, y0] = rail[i], [x1, y1] = rail[(i + 1) % rail.length], dx = x1 - x0, dy = y1 - y0, n = dx * dx + dy * dy;
      const t = n ? Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / n)) : 0;
      if (Math.hypot(x - x0 - dx * t, y - y0 - dy * t) <= 0.5) return true;
    }
  }
  const i = Math.floor(y - 2);
  for (const b of bars) {
    if (Math.abs(b.y - (2.5 + i)) > 0.01) continue;
    if (x >= b.from && x <= b.to) { if (Math.abs(y - b.y) <= HALF) return true; continue; }
    if (Math.hypot(x - b.from, y - b.y) <= HALF || Math.hypot(x - b.to, y - b.y) <= HALF) return true;
  }
  return false;
}

// The laser as a picture, in the maker's look (colours run from the base up to the tip) or, with `plain`, in one ink.
// `size` is the picture's longer side.
function laserSvg(laser, input, { size = 480, title = 'OMNIA Amo', bare = false, plain = null, vibe = null, level = 0, motion = false } = {}) {
  const look = { ...live(cleanLook(input), vibe), ...(bare ? { name: '', logo: null } : {}) }, f = n => +n.toFixed(3);
  const dark = look.dark && !look.finish && !plain; if (dark) look.colours = ['#ffffff'];
  const { length, half, rail: line } = laserShape(LASERS[laser.size]), M = 3, T = M, plate = !plain && (look.name || look.logo) ? PLATE : 0;
  // Level pips sit under the quiet margin, outside everything a reader looks at.
  const pips = plain ? 0 : Math.max(0, Math.min(LEVELS.length, level | 0)), under = pips ? 2.6 : 0;
  const W = Math.max(half(length) + M, plate ? 13 : 0), H = length + T + M + under + plate;
  const scale = look.finish ? FINISHES[look.finish] : look.colours.length === 1 ? [look.colours[0], look.colours[0], mix(look.colours[0], '#ffffff', 0.45)] : look.colours;
  const bars = laserBars(laser).map(b => `M${f(b.from)} ${b.y}H${f(Math.max(b.to, b.from + 1e-3))}`).join('');
  const outline = dy => line.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y + dy)}`).join('') + 'Z';
  // Every stroke of the mark once: the frame and the bars.
  const strokes = (paint, w = 1, dy = 0, more = '') => `<g fill="none" stroke="${paint}"${more}><path d="${outline(dy)}" stroke-width="${f(w)}" stroke-linejoin="round"/>` +
    `<path d="${bars}" stroke-width="${f(2 * HALF * w)}" stroke-linecap="round"${dy ? ` transform="translate(0 ${dy})"` : ''}/></g>`;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(-W)} ${f(-T)} ${f(2 * W)} ${f(H)}" width="${Math.round(size * 2 * W / Math.max(2 * W, H))}" height="${Math.round(size * H / Math.max(2 * W, H))}" role="img" aria-label="${xml(title)}">`;
  const ground = c => `<rect x="${f(-W)}" y="${f(-T)}" width="${f(2 * W)}" height="${f(H)}" rx="${f(W * 0.3)}" fill="${c}"/>`;
  if (plain) return open + ground(plain.paper) + strokes(plain.ink) + `</svg>`;
  const ramp = (id, k) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${length}" x2="0" y2="0">` + scale.map((c, i) => `<stop offset="${f(scale.length > 1 ? i / (scale.length - 1) : 0)}" stop-color="${dim(bright(c), look.brightness * k)}"/>`).join('') + `</linearGradient>`;
  const defs = [ramp('amo-len', 1)], layers = [], lit = 'url(#amo-len)';
  if (look.led) {
    defs.push(`<filter id="amo-glow" x="${f(-W)}" y="${f(-T)}" width="${f(2 * W)}" height="${f(H)}" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="0.6"/></filter>`,
      `<filter id="amo-haze" x="${f(-W)}" y="${f(-T)}" width="${f(2 * W)}" height="${f(H)}" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="1.5"/></filter>`);
    layers.push(`<g filter="url(#amo-haze)" opacity="0.22">${strokes(lit)}</g>`, `<g filter="url(#amo-glow)" opacity="0.55">${strokes(lit)}</g>`);
  }
  if (look.metal) {
    defs.push(ramp('amo-rim', 0.6), `<linearGradient id="amo-sheen" gradientUnits="userSpaceOnUse" x1="${f(-W)}" y1="0" x2="${f(W)}" y2="${length}">` +
      [[0, 0], [0.14, 0.05], [0.27, 0.7], [0.36, 0.05], [0.55, 0], [0.68, 0.5], [0.78, 0.04], [1, 0.25]].map(([o, a]) => `<stop offset="${o}" stop-color="#ffffff" stop-opacity="${a}"/>`).join('') + `</linearGradient>`);
    layers.push(strokes('url(#amo-rim)'), strokes(lit, 0.74), strokes('url(#amo-sheen)', 0.74), strokes('#ffffff', 0.16, -0.14, ' opacity="0.8"'));
  } else layers.push(strokes(lit));
  if (look.led) layers.push(strokes('#ffffff', 0.2, 0, ' opacity="0.75"'));
  defs.push(ramp('amo-shoulder', 0.6), RAIL_DEFS);
  layers.push(rail((w, stroke, more = '') => `<path d="${outline(0)}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round"${more}/>`, lit, 'url(#amo-shoulder)'));
  for (let i = 0; i < pips; i++) { const x = f((i - (pips - 1) / 2) * 2.2), y = f(length + M + 1);
    layers.push(`<path d="M${x} ${f(y - 0.7)}L${f(x + 0.7)} ${y}L${x} ${f(y + 0.7)}L${f(x - 0.7)} ${y}Z" fill="${dim(bright(scale[Math.min(i, scale.length - 1)]), look.brightness)}"/>`); }
  // Motion: a soft light climbing the blade. It only adds light, and little of it, so any frame still reads.
  // `motion: true` moves; a number from 0 to 1 is one still frame of it (how the tests check a frame).
  if (motion !== false && motion != null) {
    const band = 16, at = typeof motion === 'number' ? length - (length + band) * Math.min(1, Math.max(0, motion)) : length;
    defs.push(`<clipPath id="amo-in"><path d="${outline(0)}"/></clipPath>`, `<linearGradient id="amo-sweep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
    layers.push(`<g clip-path="url(#amo-in)"><rect x="${f(-W)}" y="${f(at)}" width="${f(2 * W)}" height="${band}" fill="url(#amo-sweep)">` +
      (motion === true ? `<animate attributeName="y" from="${length}" to="${-band}" dur="3.4s" repeatCount="indefinite"/>` : '') + `</rect></g>`);
  }
  if (dark) { // every light of the mark, greyed and dimmed together; the name plate under it keeps its own light
    const k = DARK_LIGHT, row = [0.2126, 0.7152, 0.0722].map(n => +(n * k).toFixed(4)).join(' ') + ' 0 0 ';
    defs.push(`<filter id="amo-dark" x="${f(-W)}" y="${f(-T)}" width="${f(2 * W)}" height="${f(H)}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${row}${row}${row}0 0 0 1 0"/></filter>`);
    layers.splice(0, layers.length, `<g filter="url(#amo-dark)">${layers.join('')}</g>`);
  }
  if (plate) plateInto(look, scale, W, length + M + under, defs, layers);
  return open + `<defs>${defs.join('')}</defs>` + ground('#030609') + layers.join('') + `</svg>`;
}

// ── Pictures made around a mark ────────────────────────────────────────────────────────────────────────────────
// The mark inside each is the mark itself, at a size that reads, so every one of these is a working code.
const inside = (svg, x, y, h) => { const [, w0, h0] = /width="(\d+)" height="(\d+)"/.exec(svg), w = h * w0 / h0;
  return { w, svg: svg.replace(/width="\d+" height="\d+"/, `x="${+(x - w / 2).toFixed(1)}" y="${y}" width="${+w.toFixed(1)}" height="${h}"`) }; };
const FONT = 'font-family="Helvetica Neue,Helvetica,Arial,sans-serif"';
/**
 * A picture to share: the mark in its own light, with its maker's name. `as`: 'story' (1080 x 1920) or 'wall'
 * (1170 x 2532, a lock screen: the mark sits under where the clock goes). `scans` adds the count, when given.
 */
export function cardSvg(symbol, { url = null, look = null, vibe = null, as = 'story', scans = null, level = 0, bare = false, title = 'OMNIA Amo' } = {}) {
  const clean = live(cleanLook(look), vibe), wall = as === 'wall', W = wall ? 1170 : 1080, H = wall ? 2532 : 1920;
  if (wall) url = null; // Wallpaper is mark-only, including browser-generated exports.
  const tint = bright(clean.finish ? FINISHES[clean.finish][0] : clean.colours[0]), tint2 = bright(clean.finish ? FINISHES[clean.finish].at(-1) : clean.colours.at(-1));
  const top = url ? (wall ? 700 : 200) : (wall ? 900 : 250), tall = url ? (wall ? 1050 : 980) : (wall ? 1280 : 1240), name = bare ? '' : clean.name;
  // The mark carries no plate here: the name is set in the card's own type.
  const mark = inside(laserSvg(encodeLaser(symbol.bytes), { ...clean, name: '', logo: null }, { size: tall, title, bare: true, level }), W / 2, top, tall);
  const said = Number.isFinite(scans) && scans > 0 ? `${Math.floor(scans).toLocaleString('en-US')} ${scans === 1 ? 'SCAN' : 'SCANS'}` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${xml(title)}"><defs>` +
    `<radialGradient id="amo-card-a" cx="0.5" cy="${+((top + tall * 0.55) / H).toFixed(3)}" r="0.62"><stop offset="0" stop-color="${tint}" stop-opacity="0.34"/><stop offset="0.55" stop-color="${tint}" stop-opacity="0.07"/><stop offset="1" stop-color="${tint}" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="amo-card-b" cx="0.5" cy="1" r="0.7"><stop offset="0" stop-color="${tint2}" stop-opacity="0.3"/><stop offset="1" stop-color="${tint2}" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="amo-card-t" x1="0" x2="1"><stop offset="0" stop-color="${tint}"/><stop offset="1" stop-color="${tint2}"/></linearGradient></defs>` +
    `<rect width="${W}" height="${H}" fill="#02040a"/><rect width="${W}" height="${H}" fill="url(#amo-card-a)"/><rect width="${W}" height="${H}" fill="url(#amo-card-b)"/>` +
    // The mark's own ground stays under it: a reader needs the dark around the frame.
    mark.svg +
    (url ? cameraSvg(url, 328, (W-328)/2, top+tall+258) +
      `<text x="${W/2}" y="${top+tall+642}" text-anchor="middle" ${FONT} font-weight="600" font-size="24" letter-spacing="4" fill="#fff">SCAN WITH CAMERA</text>` : '') +
    (wall ? '' : `<text x="${W / 2}" y="150" text-anchor="middle" ${FONT} font-weight="800" font-size="34" letter-spacing="22" fill="#ffffff" opacity="0.75">AMO</text>`) +
    (name ? `<text x="${W / 2}" y="${top + tall + 120}" text-anchor="middle" ${FONT} font-weight="800" font-size="${Math.min(86, Math.round(1500 / Math.max(8, [...name].length)))}" fill="url(#amo-card-t)">${xml(name)}</text>` : '') +
    (said ? `<text x="${W / 2}" y="${top + tall + (name ? 200 : 110)}" text-anchor="middle" ${FONT} font-weight="700" font-size="30" letter-spacing="10" fill="#ffffff" opacity="0.6">${said}</text>` : '') + `</svg>`;
}
/**
 * A sheet to print and cut (US Letter, 100 to the inch): a card for a table, a sticker for a window, and a strip for
 * the foot of a receipt. One ink, so any printer makes marks that read.
 */
export function kitSvg(symbol, { url = null, label = '', ink = '#0a1030', title = 'OMNIA Amo' } = {}) {
  const name = xml([...String(label || '')].slice(0, 40).join('')), one = h => laserSvg(encodeLaser(symbol.bytes), null, { size: h, title, plain: { ink, paper: '#ffffff' } });
  const cut = (x, y, w, h, r = 18) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#fff" stroke="#9aa3ad" stroke-width="1.5" stroke-dasharray="7 6"/>`;
  const word = (x, y, size, t, more = '') => `<text x="${x}" y="${y}" text-anchor="middle" ${FONT} font-weight="800" font-size="${size}" fill="${ink}"${more}>${t}</text>`;
  if (url) {
    const short = xml([...String(label || 'AMO')].slice(0, 19).join(''));
    const slip = inside(one(315), 0, 0, 315);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 850 1100" width="850" height="1100" role="img" aria-label="${xml(title)}"><rect width="850" height="1100" fill="#fff"/>` +
      [215,625].map(x => cut(x-175,40,350,690,x===215 ? 18 : 84) +
        inside(one(355),x,70,355).svg + word(x,462,19,short) + cameraSvg(url,184,x-92,480) +
        word(x,696,13,'SCAN WITH CAMERA',' letter-spacing="2"')).join('') +
      cut(40,790,770,160,10) + `<g transform="translate(428 870) rotate(-90)">${slip.svg}</g>` +
      word(161,862,16,short) + word(161,892,11,'SCAN WITH CAMERA',' letter-spacing="1"') +
      cameraSvg(url,138,639,801) + word(425,1000,13,'Cut on the dashed lines.') + '</svg>';
  }
  const table = inside(one(520), 215, 95, 520), window = inside(one(600), 625, 80, 600), slip = inside(one(330), 0, 0, 330);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 850 1100" width="850" height="1100" role="img" aria-label="${xml(title)}"><rect width="850" height="1100" fill="#fff"/>` +
    cut(40, 40, 350, 690) + table.svg + word(215, 668, 26, name || 'AMO') + word(215, 702, 13, 'SCAN WITH AMO', ' letter-spacing="5" opacity="0.7"') +
    cut(440, 40, 370, 690, 185) + window.svg + word(625, 706, 13, 'SCAN WITH AMO', ' letter-spacing="5" opacity="0.7"') +
    cut(40, 790, 770, 150, 10) + `<g transform="translate(450 865) rotate(-90)">${slip.svg}</g>` +
    `<text x="150" y="858" ${FONT} font-weight="800" font-size="30" fill="${ink}">${name || 'AMO'}</text><text x="150" y="892" ${FONT} font-weight="700" font-size="14" letter-spacing="5" fill="${ink}" opacity="0.7">SCAN WITH AMO</text>` +
    `<text x="425" y="990" text-anchor="middle" ${FONT} font-size="12" fill="#9aa3ad">Cut on the dashed lines.</text></svg>`;
}

/** Is there ink at (x, y), in u from the centre? The same shapes symbolSvg draws; used to test readers without a browser. */
export function inkAt(symbol, x, y, index = arcIndex(symbol)) {
  const r = Math.hypot(x, y), F = frameRadius(symbol.rings);
  if (r <= 1.5 || (r >= 2.5 && r <= 3.5) || (r >= F && r <= F + 1)) return true;
  const ring = Math.floor(r - 5);
  if (ring < 0 || ring >= symbol.rings) return false;
  let a = Math.atan2(x, -y); if (a < 0) a += 2 * Math.PI;
  for (const arc of index[ring]) {
    const inside = (a >= arc.from && a <= arc.to) || (a + 2 * Math.PI >= arc.from && a + 2 * Math.PI <= arc.to);
    if (inside) { if (Math.abs(r - arc.r) <= HALF) return true; continue; }
    for (const end of [arc.from, arc.to]) { const [ex, ey] = point(arc.r, end); if (Math.hypot(x - ex, y - ey) <= HALF) return true; }
  }
  return false;
}
export function arcIndex(symbol) {
  const index = Array.from({ length: symbol.rings }, () => []);
  for (const a of arcs(symbol)) index[a.ring].push(a);
  return index;
}

