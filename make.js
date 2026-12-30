import { encodeSymbol, symbolSvg, cardSvg, kitSvg, VIBES } from './lib/symbol.js';
import { cameraSvg } from './lib/camera.js';
import { account } from './account.js';
import { stickerSheet } from './sticker.js';
import { readAmo } from './lib/read.js';
import { LOOK_LIMITS } from './lib/symbol.js';
import { here, zones, zoneName, clock, toHour, toTime, sayHour, opensAt, clash, endOfDay } from './when.js';
import { openReport } from './report.js';
import { openConnect } from './connect.js';
const $ = id => document.getElementById(id), all = Object.values(VIBES);
const sample = Uint8Array.from({ length: 96 }, (_, i) => (i * 73 + 41) & 255);
const own = ['c1', 'c2', 'c3'].map($);
let acct, mode = 'all', level = .64, type = 'url', current = null, mine = [], busy = false, logo = null, reads = true;

// ── The design ──
// The vibe is set by sliding on the Amo: OMAI's vibe bars, low to high, with no names on screen (a screen reader hears them).
// The very bottom is black. Each bar holds its color through the middle of its band and melts into the next at the edges.
const BARS = [['Fear', '#ff0000'], ['Pride', '#a4a4a4'], ['Courage', '#ffae00'], ['Love', '#005eff'], ['Joy', '#00feff'], ['Enlightenment', '#fdff02']], BLACK = .065;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = v => '#' + v.map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
const band = t => Math.min(.9999, Math.max(0, (t - .05) / .95)) * BARS.length, barAt = t => t < BLACK ? ['Shame'] : BARS[Math.floor(band(t))];
function colorAt(t) {
  const x = band(t), i = Math.floor(x), f = x - i, a = rgb(BARS[i][1]), j = f < .25 ? i - 1 : f > .75 ? i + 1 : i, k = f < .25 ? (.25 - f) * 2 : f > .75 ? (f - .75) * 2 : 0;
  if (j < 0 || j >= BARS.length || !k) return hex(a);
  const b = rgb(BARS[j][1]); return hex(a.map((n, c) => n + (b[c] - n) * k));
}
const black = () => mode === 'vibe' && level < BLACK;
const colours = () => mode === 'all' ? all : mode === 'own' ? own.map(i => i.value).reverse() : black() ? ['#ffffff'] : [colorAt(level), '#ffffff', colorAt(level)];
const look = () => ({ colours: colours(), brightness: mode === 'vibe' && barAt(level)[0] === 'Pride' ? .72 : 1, dark: black(), led: true, metal: true, initials: '', name: $('name').value.trim(), logo, photo: null, shape: 'laser', vibe: false, finish: null, page: Boolean(current?.look?.page) });
// A saved design back onto the slider: black, every vibe, a spot on the scale, or the maker's own colors.
function place0(saved) {
  const l = saved?.colours, s = JSON.stringify(l);
  if (saved?.dark) { mode = 'vibe'; level = .02; return; }
  if (!l || s === JSON.stringify(all)) { mode = 'all'; return; }
  if (l.length === 3 && l[1] === '#ffffff' && l[0] === l[2]) {
    let best = 1e9, at = 0; const want = rgb(l[0]);
    for (let t = BLACK + .005; t <= 1; t += .0025) { const c = rgb(colorAt(t)), d = Math.hypot(c[0] - want[0], c[1] - want[1], c[2] - want[2]); if (d < best - .01) { best = d; at = t; } }
    // The middle of the stretch that matches, so a saved bar lands in the heart of its band.
    if (best < 64) { let to = at; while (to + .0025 <= 1 && colorAt(to + .0025) === colorAt(at)) to += .0025; mode = 'vibe'; level = (at + to) / 2; return; }
  }
  mode = 'own';
}
function draw() {
  $('tag').textContent = $('name').value.trim();
  const c = mode !== 'vibe' ? '#ffffff' : black() ? '#6b6767' : colorAt(level), sl = $('slide');
  $('tag').style.color = c === '#005eff' ? '#4f90ff' : c; $('mark').style.setProperty('--c', c); $('mark').style.setProperty('--y', (1 - level) * 92 + 4 + '%'); $('mark').classList.toggle('freeform', mode !== 'vibe');
  sl.setAttribute('aria-valuenow', Math.round(level * 100)); sl.setAttribute('aria-valuetext', mode === 'all' ? 'Every vibe' : mode === 'own' ? 'My own colors' : barAt(level)[0]);
  $('pic').innerHTML = symbolSvg(encodeSymbol(current?.bytes || sample), { theme: 'look', size: 900, title: 'Your Amo', look: { ...look(), name: '' } });
  $('all').setAttribute('aria-pressed', mode === 'all'); $('myown').setAttribute('aria-pressed', mode === 'own'); $('own').hidden = mode !== 'own';
  $('unlogo').hidden = !logo; $('logo').textContent = logo ? 'Change logo' : 'Add your logo';
  shareDesign(); clearTimeout(checking); checking = setTimeout(check, 250);
}
// Read the drawing back the way a phone would. A design that won't read can't be saved.
let checking, pass = 0;
async function check() {
  const mine = ++pass, image = new Image(); let ok = true;
  try {
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(symbolSvg(encodeSymbol(current?.bytes || sample), { theme: 'look', size: 720, title: 'Amo', look: { ...look(), name: '' } })); await image.decode();
    const h = 900, w = Math.round(image.width * h / image.height), c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.drawImage(image, 0, 0, w, h);
    const px = x.getImageData(0, 0, w, h); try { ok = Boolean(readAmo(px)); } catch { ok = false; }
  } catch { /* this browser would not draw it: nothing was learned */ }
  if (mine !== pass) return; reads = ok; $('reads').textContent = ok ? '' : 'This design won’t scan. Try lighter colors.'; state();
}
// A logo is made small here, on the device, before anything is kept.
$('logofile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return; const url = URL.createObjectURL(file);
  try {
    const i = new Image(); i.src = url; await i.decode(); const room = Math.min(LOOK_LIMITS.logo, 24000);
    for (const side of [128, 96, 72, 56, 40]) {
      const k = side / Math.max(i.width, i.height, 1), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.width * k)); c.height = Math.max(1, Math.round(i.height * k)); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/png'); if (data.length <= room) { logo = data; draw(); return; }
    }
    throw 0;
  } catch { say('That picture didn’t work. Try a PNG or JPG.', true); } finally { URL.revokeObjectURL(url); }
};
$('logo').onclick = () => $('logofile').click();
$('unlogo').onclick = () => { logo = null; draw(); };

// ── By the clock: pages that change with the hour, a last day, a scan limit ──
for (const z of zones()) $('zone').add(new Option(zoneName(z), z));
const flip = (key, on) => { $('x-' + key).hidden = !on; document.querySelector(`#extras [data-x=${key}]`).setAttribute('aria-pressed', on); if (key === 'time' && on && !$('slots').children.length) slot(); };
const using = key => !$('x-' + key).hidden;
function slot(t) {
  const li = $('slot').content.firstElementChild.cloneNode(true), q = s => li.querySelector(s); $('slots').append(li);
  const n = $('slots').children.length, d = t || (n === 1 ? { from: 11, to: 15 } : { from: 17, to: 22 });
  q('.s-from').value = toTime(d.from); q('.s-to').value = toTime(d.to); q('.s-type').value = t?.opens.type || 'url'; q('.s-value').value = t?.opens.value || '';
  hint(li); $('addslot').hidden = n >= 6;
}
const hint = li => { li.querySelector('.s-value').placeholder = li.querySelector('.s-type').value === 'text' ? 'We’re closed. See you at 11.' : 'yourshop.com/lunch'; };
function timed() {
  if (!using('time')) return [];
  const list = [...$('slots').children].map(li => {
    const q = s => li.querySelector(s), from = toHour(q('.s-from').value), to = toHour(q('.s-to').value, true), fix = m => { q('.s-value').focus(); throw Error(m); };
    if (from == null || to == null) throw Error('Give every page a start and an end time.');
    if (from === to || (from === 0 && to === 24)) throw Error('A timed page needs a start and an end that are different.');
    try { return { from, to, opens: read(q('.s-type').value, q('.s-value').value) }; } catch (e) { return fix(`${sayHour(from)} to ${sayHour(to)}: ${e.message}`); }
  });
  const c = clash(list); if (c) throw Error(`${sayHour(c[0].from)} to ${sayHour(c[0].to)} and ${sayHour(c[1].from)} to ${sayHour(c[1].to)} overlap. Change one of them.`);
  return list;
}
const label = o => o.type === 'text' ? 'your note' : (u => u.host.replace(/^www\./, '') + (u.pathname === '/' ? '' : u.pathname))(new URL(o.value));
function nowLine() {
  if (!using('time')) return; const zone = $('zone').value, h = clock(Date.now(), zone).hour; let t = '';
  try { t = `It’s ${sayHour(h)} in ${zoneName(zone)}, so right now it opens ${label(opensAt({ zone, timed: timed(), opens: opens() }))}.`; } catch {}
  $('nowline').textContent = t;
}
function extras() {
  const zone = $('zone').value, out = { timed: timed(), zone, ends: null, limit: null };
  if (using('end')) { const d = $('ends').value; if (!/^\d{4}-\d\d-\d\d$/.test(d)) throw Error('Pick the last day it should work.'); out.ends = endOfDay(d, zone); if (Date.parse(out.ends) <= Date.now()) throw Error('That last day has already passed.'); }
  if (using('limit')) { const n = Number($('limit').value); if (!Number.isInteger(n) || n < 1 || n > 1e9) throw Error('Write how many scans, like 100.'); out.limit = n; }
  out.cname = null; if (using('link')) { const v = $('cname').value.trim().toLowerCase(); if (!/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){2,29}$/.test(v)) { $('cname').focus(); throw Error('A link name is 3 to 30 small letters, numbers or dashes, like cedar-roofing.'); } out.cname = v; }
  out.reward = using('reward') ? $('reward').value.trim() || null : null;
  out.lost = using('lost') ? $('lostnote').value.trim() || true : null;
  return out;
}
function setExtras(a) {
  $('slots').replaceChildren(); $('addslot').hidden = false; $('zone').value = a?.zone || here(); if (!$('zone').value) $('zone').value = 'UTC';
  for (const t of a?.timed || []) slot(t); flip('time', Boolean(a?.timed?.length));
  $('ends').value = a?.ends ? clock(Date.parse(a.ends) - 60_000, $('zone').value).date : ''; flip('end', Boolean(a?.ends));
  $('limit').value = a?.limit || ''; flip('limit', Boolean(a?.limit)); nowLine();
  $('cname').value = a?.cname || ''; flip('link', Boolean(a?.cname)); $('reward').value = a?.reward || ''; flip('reward', Boolean(a?.reward));
  $('lostnote').value = typeof a?.lost === 'string' ? a.lost : ''; flip('lost', Boolean(a?.lost)); foundLine(a); liveNote();
}
// What a finder told the owner: when, and roughly where if they chose to share it.
function foundLine(a) {
  const f = a?.lost && a.found, box = $('foundline'); box.replaceChildren(); if (!f) return;
  const when = new Date(f.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  box.append('Found ' + when + '. ');
  if (f.where) { const m = document.createElement('a'); m.href = 'https://www.google.com/maps?q=' + f.where.lat + ',' + f.where.lon; m.target = '_blank'; m.rel = 'noopener'; m.textContent = 'See roughly where (opens a map)'; box.append(m); }
  else box.append('They didn’t share a place.');
}
const liveNote = () => { $('x-live').hidden = acct?.mode === 'live' || !['link', 'reward', 'lost'].some(using); };
$('extras').onclick = e => { const b = e.target.closest('[data-x]'); if (b) { flip(b.dataset.x, b.getAttribute('aria-pressed') !== 'true'); say(''); nowLine(); liveNote(); } };
$('addslot').onclick = () => { slot(); nowLine(); };
$('slots').onclick = e => { const b = e.target.closest('.s-off'); if (!b) return; b.closest('li').remove(); $('addslot').hidden = false; if (!$('slots').children.length) flip('time', false); nowLine(); };
$('slots').addEventListener('input', e => { if (e.target.matches('.s-type')) hint(e.target.closest('li')); nowLine(); });
for (const k of ['zone', 'link', 'note']) $(k).addEventListener('input', nowLine);
setInterval(nowLine, 30_000);
// The Mini's sticker wears whatever is being made here.
function shareDesign() { dispatchEvent(new CustomEvent('amo:design', { detail: { bytes: current?.bytes || sample, look: look(), url: current?.on ? current.url : null } })); }
function kind(t) {
  setTimeout(nowLine);
  type = t;
  for (const b of $('kinds').children) b.setAttribute('aria-pressed', b.dataset.t === t);
  $('linkbox').hidden = t !== 'url'; $('notebox').hidden = t !== 'text';
}
// What was typed -> { type, value }, or a plain sentence about what to fix.
const opens = () => read(type, type === 'text' ? $('note').value : $('link').value);
function read(type, given) {
  if (type === 'text') {
    const value = given.trim(), room = acct?.mode === 'preview' ? 100 : 3000;
    if (!value) throw Error('Write the note people should see.');
    if (new TextEncoder().encode(value).length > room) throw Error('That note is too long. Keep it under ' + room + ' letters.');
    return { type, value };
  }
  let v = given.trim(); if (!v) throw Error('Add the website your Amo should open.');
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
  let u; try { u = new URL(v); } catch { throw Error('That website doesn’t look right. Try something like yourshop.com.'); }
  if (u.protocol !== 'https:' || !u.hostname.includes('.') || u.username || u.password) throw Error('Use a website that starts with https://');
  if (acct?.mode === 'preview' && u.href.length > 106) throw Error('That link is too long for the preview. Use one under 106 letters.');
  return { type, value: u.href };
}

// ── What is on screen ──
const say = (text, bad) => { $('say').textContent = text || ''; $('say').classList.toggle('bad', Boolean(bad)); };
function state() {
  const inn = acct?.signedIn();
  $('go').textContent = busy ? 'Saving…' : current ? 'Save changes' : inn ? 'Make my Amo' : 'Sign up and make it';
  $('go').disabled = busy || !reads; $('go').hidden = acct === null; $('soon').hidden = acct !== null;
  $('fresh').hidden = !current; $('undo').hidden = !current?.undoable; $('embed').hidden = !acct?.embed; $('report-all').textContent = acct?.report ? 'Scan report' : 'Example scan report'; $('leave').hidden = !(inn && acct.leave);
  $('about').textContent = acct?.mode === 'preview' ? 'This is a preview. The square code opens your link straight away on a phone camera. The laser is a drawing until Amo goes live. Until then, changing an Amo, setting times or limits, or turning it off won’t reach codes you already printed or shared.' : acct?.mode === 'live' ? 'You can change what it opens later without reprinting it.' : '';
  const ready = current?.on && current.url;
  $('out').hidden = !current; $('tools').hidden = !ready; $('off').hidden = Boolean(ready);
  $('qr').hidden = !ready; if (ready) $('qr').innerHTML = cameraSvg(current.url, 132);
  $('copy').hidden = current?.opens?.type === 'text' && acct?.mode === 'preview';
  $('mine').hidden = !(inn && mine.length); shareDesign();
  $('rows').replaceChildren(...mine.map(a => {
    const li = document.createElement('li'), show = document.createElement('button'), sw = document.createElement('button');
    show.type = sw.type = 'button'; show.className = 'open'; show.dataset.show = a.id; show.setAttribute('aria-current', a.id === current?.id);
    const b = document.createElement('b'), s = document.createElement('span');
    b.textContent = a.name || 'Amo'; s.textContent = [a.opens ? (a.opens.type === 'text' ? 'Note' : new URL(a.opens.value).host) : '', a.scans == null ? '' : a.scans === 1 ? '1 scan' : a.scans + ' scans', a.timed?.length ? 'changes by time' : '', a.lost ? (a.found ? 'found' : 'lost') : '', a.brought ? 'brought ' + a.brought : '', a.ends ? (Date.parse(a.ends) <= Date.now() ? 'ended' : 'until ' + new Date(Date.parse(a.ends) - 60_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: a.zone })) : '', a.limit ? (a.scans == null ? `up to ${a.limit} scans` : `${a.used} of ${a.limit} used`) : ''].filter(Boolean).join(', ');
    show.append(b, s);
    sw.className = 'sw'; sw.dataset.turn = a.id; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', a.on); sw.setAttribute('aria-label', (a.name || 'Amo') + ' is on'); sw.textContent = a.on ? 'On' : 'Off';
    li.append(show, sw); return li;
  }));
}
function load(a) {
  current = a; $('name').value = a.name || ''; place0(a.look);
  if (mode === 'own') own.forEach((i, n) => { i.value = a.look.colours[2 - n] || a.look.colours[0]; });
  kind(a.opens?.type === 'text' ? 'text' : 'url');
  $('link').value = a.opens?.type === 'url' ? a.opens.value : ''; $('note').value = a.opens?.type === 'text' ? a.opens.value : ''; logo = a.look?.logo || null;
  setExtras(a); draw(); state();
}
const place = a => { const i = mine.findIndex(x => x.id === a.id); i < 0 ? mine.unshift(a) : mine[i] = a; };
async function run(work, done) {
  if (busy) return; busy = true; say(''); state();
  try { await work(); busy = false; state(); if (done) say(done); }
  catch (e) { busy = false; if (e.made) { place(e.made); load(e.made); } state(); const out = e.status === 401; say(out ? 'Sign in again to continue.' : e.message || 'That didn’t save. Try again.', true); if (out) signup(); }
}
const save = () => { let o, x; try { o = opens(); } catch (e) { say(e.message, true); (type === 'url' ? $('link') : $('note')).focus(); return; }
  try { x = extras(); } catch (e) { say(e.message, true); return; }
  const had = current?.id;
  run(async () => { const a = await acct.save({ name: $('name').value.trim(), opens: o, ...x, look: look() }, had); place(a); load(a); if (matchMedia('(max-width:760px)').matches) $('mark').scrollIntoView({ block: 'start' }); }, had ? 'Saved.' : 'Your Amo is ready. Point your phone’s camera at the square code.'); };

// ── Signing up ──
let then = null;
function signup(next) {
  then = next || null; if (next) say(''); const live = acct.mode === 'live';
  $('s-live').hidden = !live; $('s-preview').hidden = live; $('s-email').hidden = false; $('s-code').hidden = true; $('s-say').textContent = '';
  $('sheet').showModal();
}
async function step(form, work) {
  const b = form.querySelector('[type=submit]'); b.disabled = true; $('s-say').textContent = '';
  try { await work(); } catch (e) { $('s-say').textContent = e.message || 'That didn’t work. Try again.'; } finally { b.disabled = false; }
}
async function entered() { $('sheet').close(); state(); const next = then; then = null; if (next) next(); mine = await acct.list().then(l => [...mine, ...l.filter(x => !mine.some(m => m.id === x.id))]).catch(() => mine); state(); }
$('s-preview').onsubmit = e => { e.preventDefault(); step(e.target, async () => { try { await acct.join(); } catch { throw Error('This preview can’t save for your account. Ask the owner to add you as an editor.'); } await entered(); }); };
$('s-email').onsubmit = e => { e.preventDefault(); keepDraft(); step(e.target, async () => { await acct.email($('email').value); $('s-to').textContent = $('email').value.trim(); $('s-email').hidden = true; $('s-code').hidden = false; $('digits').focus(); }); };
$('s-code').onsubmit = e => { e.preventDefault(); step(e.target, async () => { await acct.code($('email').value, $('digits').value); await entered(); }); };
$('s-again').onclick = () => { $('s-email').hidden = false; $('s-code').hidden = true; $('email').focus(); };
$('s-close').onclick = () => $('sheet').close();

// ── Files to keep ──
async function png(svg, w, h) {
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error('That picture didn’t come out. Try again.')), 'image/png'));
}
const files = {
  story: () => [cardSvg(encodeSymbol(current.bytes), { url: current.url, look: current.look, as: 'story' }), 1080, 1920],
  lock: () => [cardSvg(encodeSymbol(current.bytes), { look: current.look, as: 'wall' }), 1170, 2532],
  sticker: () => [stickerSheet(current), 2400, 3600],
  print: () => [kitSvg(encodeSymbol(current.bytes), { url: current.url, label: current.name }), 2550, 3300],
};
$('tools').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  try {
    if (b.id === 'embed') { const code = await acct.embed(current); current = await acct.get(current.id); place(current); await navigator.clipboard.writeText(code); return say('Copied. Paste it into your website where the Amo should show.'); }
    if (b.id === 'copy') { await navigator.clipboard.writeText(current.nameUrl || current.url); return say('Link copied.'); }
    const blob = await png(...files[b.dataset.file]()), filename = 'amo-' + b.dataset.file + '.png';
    if (window.claude?.use) { const d = await window.claude.use('downloads'); if (!d) throw Error('This page can’t save files here. Open it in a browser.'); await d.save({ filename, data: blob }); }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    say('Saved.');
  } catch (x) { if (x?.code !== 'declined') say(b.id === 'copy' ? 'Copy didn’t work here. The link is ' + (current.nameUrl || current.url) : x?.message || 'That didn’t save. Try again.', true); }
};

// ── Wiring ──
const rows = () => [...$('slots').children].map(li => ['.s-from', '.s-to', '.s-type', '.s-value'].map(k => li.querySelector(k).value));
const D = 'amo-draft', draft = () => ({ time: using('time') ? rows() : null, zone: $('zone').value, ends: using('end') ? $('ends').value : null, limit: using('limit') ? $('limit').value : null, cname: using('link') ? $('cname').value : null, reward: using('reward') ? $('reward').value : null, lost: using('lost') ? $('lostnote').value : null, logo, mode, level, type, name: $('name').value, link: $('link').value, note: $('note').value, own: own.map(i => i.value) });
const keepDraft = () => { try { localStorage.setItem(D, JSON.stringify(draft())); } catch {} };
function restore(d) { if (!d || typeof d !== 'object') return; if (['all', 'own', 'vibe'].includes(d.mode)) mode = d.mode; if (d.level >= 0 && d.level <= 1) level = d.level; for (const k of ['name', 'link', 'note']) if (typeof d[k] === 'string') $(k).value = d[k]; own.forEach((i, n) => { if (d.own?.[n]) i.value = d.own[n]; }); kind(d.type === 'text' ? 'text' : 'url');
  if (typeof d.logo === 'string') logo = d.logo; if (typeof d.zone === 'string') $('zone').value = d.zone; if (!$('zone').value) $('zone').value = here();
  if (Array.isArray(d.time) && d.time.length) { $('slots').replaceChildren(); for (const r of d.time) { slot(); ['.s-from', '.s-to', '.s-type', '.s-value'].forEach((k, i) => { $('slots').lastElementChild.querySelector(k).value = r[i]; }); hint($('slots').lastElementChild); } flip('time', true); }
  if (d.ends != null) { $('ends').value = d.ends; flip('end', true); } if (d.limit != null) { $('limit').value = d.limit; flip('limit', true); } for (const [k, f, x] of [['cname', 'cname', 'link'], ['reward', 'reward', 'reward'], ['lost', 'lostnote', 'lost']]) if (typeof d[k] === 'string') { $(f).value = d[k]; flip(x, true); } nowLine(); liveNote(); }
// Sliding: a finger or mouse anywhere on the Amo, or the arrow keys.
{ const sl = $('slide'); let waiting = false;
  const ask = () => { if (!waiting) { waiting = true; requestAnimationFrame(() => { waiting = false; draw(); }); } }, used = () => $('mark').classList.remove('new');
  const at = e => { const b = sl.getBoundingClientRect(); level = Math.min(1, Math.max(0, 1 - (e.clientY - b.top - b.height * .04) / (b.height * .92))); mode = 'vibe'; used(); ask(); };
  sl.onpointerdown = e => { sl.setPointerCapture(e.pointerId); at(e); e.preventDefault(); };
  sl.onpointermove = e => { if (sl.hasPointerCapture(e.pointerId)) at(e); };
  sl.onkeydown = e => {
    const step = { ArrowUp: .04, ArrowRight: .04, ArrowDown: -.04, ArrowLeft: -.04, PageUp: 1 / 6, PageDown: -1 / 6 }[e.key];
    if (step) level = Math.min(1, Math.max(0, level + step)); else if (e.key === 'Home') level = 0; else if (e.key === 'End') level = 1; else return;
    e.preventDefault(); mode = 'vibe'; used(); ask();
  };
  $('all').onclick = () => { mode = mode === 'all' ? 'vibe' : 'all'; used(); draw(); };
  $('myown').onclick = () => { mode = mode === 'own' ? 'vibe' : 'own'; used(); draw(); };
}
$('kinds').onclick = e => { const b = e.target.closest('button'); if (b) { kind(b.dataset.t); say(''); } };
$('name').oninput = draw; own.forEach(i => { i.oninput = draw; });
$('form').onsubmit = async e => {
  e.preventDefault(); if (acct === undefined) { say('One moment…'); await account; say(''); } if (!acct) return;
  try { opens(); extras(); } catch { return save(); }
  acct.signedIn() ? save() : signup(save);
};
$('undo').onclick = () => run(async () => { const a = await acct.undo(current.id); place(a); load(a); }, 'Put back the way it was.');
$('report-all').onclick = () => openReport(acct, mine);
$('connect-open').onclick = () => openConnect(acct);
$('see-connect').onclick = () => openConnect(acct);
$('see-report').onclick = () => openReport(acct?.signedIn?.() && mine.length ? acct : null, mine);
$('fresh').onclick = () => { current = null; logo = null; setExtras(null); $('link').value = $('note').value = ''; say(''); draw(); state(); $('name').focus(); };
$('leave').onclick = () => { acct.leave(); mine = []; current = null; say('You’re signed out.'); draw(); state(); };
$('rows').onclick = e => {
  const s = e.target.closest('[data-show]'), t = e.target.closest('[data-turn]');
  if (s) run(async () => { const a = await acct.get(s.dataset.show); place(a); load(a); });
  if (t) run(async () => { const was = mine.find(x => x.id === t.dataset.turn), a = await acct.turn(was.id, !was.on); place(a); if (current?.id === a.id) current = a; });
};
addEventListener('amo:design?', shareDesign);
const hot = window.claude?.hot; hot?.snapshot?.(draft);
$('zone').value = here();
const start = d => { restore(d); draw(); };
try { const d = localStorage.getItem(D); if (d) { restore(JSON.parse(d)); localStorage.removeItem(D); } } catch {}
if (hot?.ready) hot.ready(start); else start(hot?.data);
account.then(async a => { acct = a; state(); if (a?.signedIn()) { mine = await a.list().catch(e => { say(e.message, true); return []; }); state(); } });
state();
