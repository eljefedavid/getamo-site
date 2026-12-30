// The scan report: how many, on which days, at what hours, and which Amo. Counts only, never who.
import { sayHour, zoneName, here } from './when.js';
const $ = id => document.getElementById(id), n = v => v.toLocaleString('en-US'), day = (d, o) => new Date(d + 'T12:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
let source = null, id = '', days = 30, turn = 0, last = null;

/** Made-up numbers, so anyone can see what a report looks like. Always marked as an example. */
export function example(days) {
  const today = Date.parse(new Date().toISOString().slice(0, 10)), lift = [.55, .6, .72, .8, 1.3, 1.6, .9], hour = [0,0,0,0,0,0,.2,.5,.8,1,1.6,3.4,4.6,3.2,1.6,1.4,1.8,3,4.4,4,2.6,1.4,.6,.2], all = hour.reduce((a, b) => a + b);
  const byDay = Array.from({ length: days }, (_, i) => { const t = today - (days - 1 - i) * 864e5, k = Math.floor(t / 864e5); return { date: new Date(t).toISOString().slice(0, 10), scans: Math.round(26 * lift[new Date(t).getUTCDay()] * (1 + ((k * 37) % 11 - 5) / 22) * (1 - (days - i) / 400)) }; });
  const period = byDay.reduce((a, d) => a + d.scans, 0), part = f => Math.round(period * f), codes = [['Food truck', .46], ['Front window', .31], ['Receipts', .15]].map(([label, f]) => ({ label, period: part(f) }));
  codes.push({ label: 'Back door', period: period - codes.reduce((a, c) => a + c.period, 0) });
  const cut = hour.map(h => Math.floor(period * h / all)); cut[12] += period - cut.reduce((a, b) => a + b);
  return { days, zone: here(), from: byDay[0].date, to: byDay.at(-1).date, scans: 3120, period, previous: days <= 46 ? Math.round(period * .88) : null, filtered: 41, byDay, byHour: cut, codes };
}
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
function chart(box, list, label, marks) {
  const most = Math.max(1, ...list.map(x => x.scans)), plot = el('div', 'r-plot'); plot.style.setProperty('--n', list.length); plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', label);
  const tip = el('p', 'r-tip', ' ');
  list.forEach(x => { const c = el('i'); const b = el('b'); b.style.height = x.scans ? Math.max(3, x.scans / most * 100) + '%' : '0'; c.append(b); c.onpointerenter = c.onpointerdown = () => { tip.textContent = x.name + ': ' + n(x.scans) + (x.scans === 1 ? ' scan' : ' scans'); for (const o of plot.children) o.classList.toggle('on', o === c); }; plot.append(c); });
  plot.onpointerleave = () => { tip.textContent = ' '; for (const o of plot.children) o.classList.remove('on'); };
  const axis = el('div', 'r-axis'); marks.forEach(m => axis.append(el('span', '', m)));
  box.replaceChildren(tip, plot, axis);
}
function show(r, sample) {
  last = r; $('r-example').hidden = !sample; $('r-body').hidden = false; $('r-say').textContent = '';
  const change = r.previous ? Math.round((r.period / r.previous - 1) * 100) : null, best = r.byHour.indexOf(Math.max(...r.byHour));
  $('r-total').textContent = n(r.period);
  $('r-change').textContent = change == null ? '' : change === 0 ? `Same as the ${r.days} days before` : `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)}% on the ${r.days} days before`;
  $('r-none').hidden = r.period > 0; $('r-charts').hidden = !r.period;
  if (r.period) {
    const short = { month: 'short', day: 'numeric' };
    chart($('r-days'), r.byDay.map(d => ({ name: day(d.date, { weekday: 'short', ...short }), scans: d.scans })), `Scans each day from ${day(r.from, short)} to ${day(r.to, short)}`, [day(r.from, short), day(r.to, short)]);
    chart($('r-hours'), r.byHour.map((scans, h) => ({ name: sayHour(h) + ' to ' + sayHour(h + 1), scans })), `Scans by hour. The busiest hour starts at ${sayHour(best)}.`, ['midnight', '6 am', 'noon', '6 pm', 'midnight']);
    $('r-best').textContent = `Busiest around ${sayHour(best)}, ${zoneName(r.zone)} time`;
    const most = Math.max(1, ...r.codes.map(c => c.period));
    $('r-codes').replaceChildren(...r.codes.slice(0, 12).map(c => { const li = el('li'), bar = el('span', 'r-bar'), f = el('b'); f.style.width = c.period / most * 100 + '%'; bar.append(f); li.append(el('span', 'r-name', c.label || 'Amo'), bar, el('span', 'r-n', n(c.period))); return li; }));
    $('r-each').hidden = r.codes.length < 2;
  }
  $('r-foot').textContent = `${n(r.scans)} ${r.scans === 1 ? 'scan' : 'scans'} in all. ${r.filtered ? n(r.filtered) + (r.filtered === 1 ? ' scan' : ' scans') + ' that looked like robots left out. ' : ''}Counts only, never who.`;
}
async function load() {
  const mine = ++turn; for (const b of $('r-range').children) b.setAttribute('aria-pressed', Number(b.dataset.d) === days);
  if (!source) return show(example(days), true);
  $('r-say').textContent = 'Counting…';
  try { const r = await source.report({ id, days }); if (mine === turn) show(r, false); } catch (e) { if (mine === turn) { $('r-body').hidden = true; $('r-say').textContent = e.message || 'The report didn’t load. Try again.'; } }
}
/** Open the report. No account means the example. */
export function openReport(acct, codes = [], which = '') {
  source = acct?.report ? acct : null; id = which; $('r-example').hidden = Boolean(source); $('r-body').hidden = true;
  $('r-which').hidden = !source || codes.length < 2; $('r-pick').replaceChildren(new Option('All my Amos', ''), ...codes.map(c => new Option(c.name || 'Amo', c.id))); $('r-pick').value = which;
  if (!$('report').open) $('report').showModal(); load();
}
$('r-range').onclick = e => { const b = e.target.closest('button'); if (b) { days = Number(b.dataset.d); load(); } };
$('r-pick').onchange = e => { id = e.target.value; load(); };
$('r-close').onclick = () => $('report').close();
$('r-save').onclick = async () => {
  if (!last) return; const cell = v => { let t = String(v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const rows = [...(source ? [] : [['Example numbers, not real scans']]), ['Day', 'Scans'], ...last.byDay.map(d => [d.date, d.scans]), [], ['Hour (' + last.zone + ')', 'Scans'], ...last.byHour.map((s, h) => [h + ':00', s]), [], ['Amo', 'Scans'], ...last.codes.map(c => [c.label || 'Amo', c.period])];
  const data = new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }), filename = source ? 'amo-scans.csv' : 'amo-example-scans.csv';
  try {
    if (window.claude?.use) { const d = await window.claude.use('downloads'); if (!d) throw Error('This page can’t save files here.'); await d.save({ filename, data }); }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    $('r-say').textContent = 'Saved.';
  } catch (x) { if (x?.code !== 'declined') $('r-say').textContent = x?.message || 'That didn’t save. Try again.'; }
};
