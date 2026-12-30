// The sticker for the back of an Amo Mini: the maker's laser beside the square code, on black so the light shows.
import { encodeSymbol, symbolSvg } from './lib/symbol.js';
import { cameraMatrix, cameraSvg } from './lib/camera.js';
export const STICKER = Object.freeze({ w: 720, h: 840 }); // 1.2 by 1.4 inches at 600 dots to the inch
const plain = look => ({ ...look, name: '', logo: null, initials: '' });
// A neon heart with a white middle, in the laser's own colors.
const HEART = 'M0 96C-92 36-116-4-116-44c0-60 76-80 116-22 40-58 116-38 116 22C116-4 92 36 0 96z';
const heart = (x, y, colours) => { const c = /^#[0-9a-f]{6}$/i.test(colours?.[0]) ? colours[0] : '#ff2e63'; return `<g transform="translate(${x} ${y})" fill="none" stroke-linejoin="round"><path d="${HEART}" stroke="${c}" stroke-width="44"/><path d="${HEART}" stroke="#fff" stroke-width="18"/></g>`; };
/** One sticker as SVG, placed at x, y. With no link there is no square code, only the laser. */
export function stickerSvg({ bytes, look, url = null }, x = 0, y = 0, id = '') {
  const { w, h } = STICKER, mark = symbolSvg(encodeSymbol(bytes), { theme: 'look', look: plain(look), size: 760, title: 'Amo' });
  const [, mw] = /width="(\d+)"/.exec(mark), left = url ? 165 : w / 2;
  // Each copy needs its own names for its glows and colors, or a sheet of them would share one.
  const own = mark.replace(/\bid="([^"]+)"/g, `id="$1${id}"`).replace(/url\(#([^)]+)\)/g, `url(#$1${id})`).replace('<svg ', `<svg x="${left - mw / 2}" y="40" `);
  // Whole dots per module keep the small code's edges sharp in print.
  const side = url ? (cameraMatrix(url).length + 8) * 8 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" rx="110" fill="#05030c"/>${own}${url ? heart(w - 60 - side / 2, 60 + (h - side - 120) / 2 - 10, look.colours) + cameraSvg(url, side, w - 60 - side, h - 70 - side) : ''}</svg>`;
}
/** Nine stickers on a 4 by 6 inch sheet, with a line to cut along. */
export function stickerSheet(amo) {
  let out = '<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="3600" viewBox="0 0 2400 3600"><rect width="2400" height="3600" fill="#fff"/>';
  for (let i = 0; i < 9; i++) { const x = 60 + (i % 3) * 780, y = 300 + Math.floor(i / 3) * 1000; out += `<rect x="${x - 14}" y="${y - 14}" width="${STICKER.w + 28}" height="${STICKER.h + 28}" rx="122" fill="none" stroke="#9aa3ad" stroke-width="3" stroke-dasharray="18 14"/>` + stickerSvg(amo, x, y, '-' + i); }
  return out + '<text x="1200" y="180" text-anchor="middle" font-family="Helvetica Neue,Helvetica,Arial,sans-serif" font-size="64" font-weight="700" fill="#150a2e">Print at 4 by 6 inches, then cut along the lines</text></svg>';
}
