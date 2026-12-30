// Reed-Solomon over GF(256) for the Amo symbol (src/amo/symbol.js). No imports: this file also runs in the browser.
// Polynomial 0x11d, roots a^0..a^(n-1). A codeword is data followed by parity; up to parity/2 wrong bytes are repaired.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const div = (a, b) => (a ? EXP[LOG[a] + 255 - LOG[b]] : 0);

const generators = new Map();
function generator(parity) {
  let g = generators.get(parity);
  if (!g) {
    g = [1];
    for (let i = 0; i < parity; i++) { const next = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= mul(g[j], EXP[i]); } g = next; }
    generators.set(parity, g);
  }
  return g;
}

/** data (bytes) -> data followed by `parity` check bytes. */
export function rsEncode(data, parity) {
  if (data.length + parity > 255) throw new Error('Reed-Solomon block over 255 bytes');
  const g = generator(parity), rem = new Uint8Array(parity);
  for (const byte of data) {
    const f = byte ^ rem[0];
    rem.copyWithin(0, 1); rem[parity - 1] = 0;
    if (f) for (let j = 0; j < parity; j++) rem[j] ^= mul(g[j + 1], f);
  }
  const out = new Uint8Array(data.length + parity); out.set(data); out.set(rem, data.length);
  return out;
}

const evalAt = (word, x) => { let y = 0; for (const b of word) y = mul(y, x) ^ b; return y; };

/** A received codeword -> { data, fixed } with errors repaired, or null when there are too many to repair. */
export function rsDecode(received, parity) {
  const n = received.length, word = Uint8Array.from(received), S = new Array(parity);
  let clean = true;
  for (let i = 0; i < parity; i++) { S[i] = evalAt(word, EXP[i]); if (S[i]) clean = false; }
  if (clean) return { data: word.subarray(0, n - parity), fixed: 0 };
  // Berlekamp-Massey: the error locator C(x), lowest power first.
  let C = [1], B = [1], L = 0, m = 1, b = 1;
  for (let k = 0; k < parity; k++) {
    let d = S[k];
    for (let i = 1; i <= L; i++) d ^= mul(C[i] || 0, S[k - i]);
    if (!d) { m++; continue; }
    const T = C.slice(), f = div(d, b);
    while (C.length < B.length + m) C.push(0);
    for (let i = 0; i < B.length; i++) C[i + m] ^= mul(f, B[i]);
    if (2 * L <= k) { L = k + 1 - L; B = T; b = d; m = 1; } else m++;
  }
  if (L * 2 > parity) return null;
  // Chien search: an error at power p (array index n-1-p) is a root of C at a^-p.
  const at = (poly, x) => { let y = 0; for (let i = poly.length - 1; i >= 0; i--) y = mul(y, x) ^ poly[i]; return y; };
  const powers = [];
  for (let p = 0; p < n; p++) if (!at(C, EXP[(255 - p) % 255])) powers.push(p);
  if (powers.length !== L) return null;
  // Forney: the size of each error.
  const omega = new Array(parity).fill(0);
  for (let i = 0; i < parity; i++) for (let j = 0; j <= i && j < C.length; j++) omega[i] ^= mul(S[i - j], C[j]);
  const deriv = []; for (let i = 1; i < C.length; i += 2) { deriv[i - 1] = C[i]; if (i < C.length - 1) deriv[i] = 0; }
  for (const p of powers) {
    const xi = EXP[(255 - p) % 255], den = at(deriv, xi);
    if (!den) return null;
    word[n - 1 - p] ^= mul(EXP[p], div(at(omega, xi), den));
  }
  for (let i = 0; i < parity; i++) if (evalAt(word, EXP[i])) return null;
  return { data: word.subarray(0, n - parity), fixed: L };
}
