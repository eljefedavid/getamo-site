// "Message a Mini": a pretend Amo Mini on every page, and a real one over Bluetooth where the browser has it.
import { miniPhone, pretendMini, bluetoothTransport, MINI_VIBES } from './lib/mini-link.js';
import { miniScreen } from './lib/mini-screen.js';
import { account } from './account.js';
import { stickerSvg } from './sticker.js';
const $ = id => document.getElementById(id), pen = $('m-screen').getContext('2d');
let link = null, mini = null, real = false, timer, busy = false;
const say = (t, bad) => { $('m-say').textContent = t; $('m-say').classList.toggle('bad', Boolean(bad)); };
const font = n => `800 ${n}px Outfit, system-ui, sans-serif`;
function heart(color) { pen.fillStyle = color; pen.beginPath(); pen.moveTo(120, 176); pen.bezierCurveTo(28, 116, 44, 48, 86, 48); pen.bezierCurveTo(106, 48, 116, 62, 120, 74); pen.bezierCurveTo(124, 62, 134, 48, 154, 48); pen.bezierCurveTo(196, 48, 212, 116, 120, 176); pen.fill(); }
function text(t) {
  const lines = []; let line = ''; const size = t.length <= 20 ? 38 : 29; pen.font = font(size); pen.fillStyle = '#fff';
  for (let word of t.split(' ')) { while (pen.measureText(word).width > 208) { let n = word.length; while (pen.measureText(word.slice(0, n)).width > 208) n--; if (line) lines.push(line); lines.push(word.slice(0, n)); line = ''; word = word.slice(n); } const next = line ? line + ' ' + word : word; if (pen.measureText(next).width > 208) { lines.push(line); line = word; } else line = next; }
  lines.push(line); lines.forEach((l, i) => pen.fillText(l, 120, 120 + (i - (lines.length - 1) / 2) * size * 1.15));
}
function show(frame) {
  const s = miniScreen(frame); pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.fillStyle = '#10101a'; pen.fillRect(0, 0, 240, 240);
  if (s.kind === 'message') text(s.text); else if (s.kind !== 'blank') { heart(s.color); pen.font = font(28); pen.fillText(s.label, 120, 206); }
  else { pen.font = font(34); pen.fillStyle = '#fff'; pen.fillText('Amo Mini', 120, 120); }
  $('m-screen').setAttribute('aria-label', s.kind === 'blank' ? 'The Mini is waiting' : 'The Mini shows ' + (s.text || s.label.toLowerCase()));
  clearTimeout(timer); if (frame) { timer = setTimeout(() => show(null), Math.max(0, frame.expiresAt - Date.now()) + 50); $('m-body').classList.remove('buzz'); void $('m-body').offsetWidth; $('m-body').classList.add('buzz'); }
}
// What kind of thing was sent, never the words (RANOVA). Only for someone signed in on the live site.
const note = (signal, value) => account.then(a => a?.note?.(signal, { ...value, device: real ? 'mini' : 'pretend' }));
account.then(a => { if (a?.note) $('m-private').hidden = false; });
const back = event => { note('amo.mini.reply', { event }); say(event === 'love' ? 'Love sent back.' : 'They got it.'); };
async function ready() {
  if (link?.connected()) return link;
  if (real) throw Error('Your Mini isn’t connected. Connect it again.');
  mini = pretendMini({ onShow: f => { if (!real) show(f); } }); return link = await miniPhone(mini.transport, { onReply: back });
}
async function send(what) {
  if (busy) return; busy = true; flip(false);
  try { await (await ready()).send(what); note('amo.mini.sent', { kind: what.kind, ...(what.vibe ? { vibe: what.vibe } : {}) }); say(real ? 'It’s on your Mini.' : 'Sent. Press the Mini’s button to send love back.'); if (real) show({ v: 1, ...what, expiresAt: Date.now() + 119000 }); return true; }
  catch (e) { if (/closed/.test(e.message)) { link = null; if (!real) { busy = false; return send(what); } } say(e.message === 'Mini session closed' ? 'Your Mini isn’t connected. Connect it again.' : e.message, true); }
  finally { busy = false; }
}
$('m-vibes').append(...MINI_VIBES.map(v => { const b = document.createElement('button'); b.type = 'button'; b.dataset.v = v; b.textContent = v[0].toUpperCase() + v.slice(1); return b; }));
$('m-heart').onclick = () => send({ kind: 'heart' });
$('m-vibes').onclick = e => { const b = e.target.closest('button'); if (b) send({ kind: 'vibe', vibe: b.dataset.v }); };
$('m-form').onsubmit = async e => { e.preventDefault(); if (await send({ kind: 'message', message: $('m-text').value })) $('m-text').value = ''; else $('m-text').focus(); };
$('m-press').onclick = async () => { if (real) return say('Press the button on your real Mini.'); try { await ready(); mini.press('love'); } catch { link = null; await ready(); mini.press('love'); } };
// Claude's pages can't use Bluetooth, and neither can Safari: only offer it where it can work.
if (navigator.bluetooth && !window.claude?.use) {
  $('m-connect').hidden = false;
  $('m-connect').onclick = async () => {
    say('Pick your Mini, then type the code on its screen.');
    try {
      const t = await bluetoothTransport(navigator.bluetooth, { onClosed: () => { say('Your Mini disconnected.', true); $('m-connect').textContent = 'Connect again'; } });
      const next = await miniPhone(t, { onReply: back }); real = true; link?.close(); link = next; show(null); $('m-connect').textContent = 'Connected'; $('m-note').hidden = true; say('Your Mini is connected.');
    } catch (e) { say(e.name === 'NotFoundError' ? 'No Mini picked.' : 'Couldn’t connect. Hold the Mini close and try again.', e.name !== 'NotFoundError'); }
  };
}
// ── The back, with the laser sticker ──
const flip = to => { const back = to ?? $('m-body').dataset.side !== 'back'; $('m-body').dataset.side = back ? 'back' : 'front'; $('m-front').inert = back; $('m-back').inert = !back; $('m-flip').textContent = back ? 'See the front' : 'See the back'; };
$('m-flip').onclick = () => flip();
addEventListener('amo:design', e => { $('m-sticker').innerHTML = stickerSvg(e.detail, 0, 0, '-mini'); $('m-sticker').firstElementChild.setAttribute('width', '100%'); $('m-sticker').firstElementChild.setAttribute('height', '100%'); });
dispatchEvent(new Event('amo:design?')); flip(false);
show(null); document.fonts?.ready.then(() => { if (!link) show(null); });
