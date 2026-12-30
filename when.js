// Clock sums for pages that change with the hour. No page, no network: the same rules the engine keeps.
const two = n => String(n).padStart(2, '0');
export const here = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
export function clock(at, zone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone || 'UTC', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) + Number(p.minute) / 60 };
}
export const zoneName = z => z.split('/').pop().replace(/_/g, ' ');
export const zones = () => { let all = []; try { all = Intl.supportedValuesOf('timeZone'); } catch {} return [...new Set([here(), 'UTC', ...all])].sort((a, b) => zoneName(a).localeCompare(zoneName(b))); };
// '17:30' <-> 17.5. An end of midnight is 24, so "8 pm to midnight" does not wrap.
export const toHour = (t, end) => { const m = /^(\d\d):(\d\d)/.exec(t || ''); if (!m) return null; const h = Number(m[1]) + Number(m[2]) / 60; return end && h === 0 ? 24 : h; };
export const toTime = h => { const m = Math.round(h * 60) % 1440; return two(Math.floor(m / 60)) + ':' + two(m % 60); };
export const sayHour = h => { const m = Math.round(h * 60) % 1440, x = Math.floor(m / 60); return m === 0 ? 'midnight' : m === 720 ? 'noon' : (x % 12 || 12) + (m % 60 ? ':' + two(m % 60) : '') + (x < 12 ? ' am' : ' pm'); };
export const inside = ([a, b], h) => a <= b ? h >= a && h < b : h >= a || h < b;
/** What an Amo opens at a moment: the first page whose hours fit, or its everyday one. */
export function opensAt(amo, at = Date.now()) { const h = clock(at, amo.zone).hour; return amo.timed?.find(t => inside([t.from, t.to], h))?.opens || amo.opens; }
/** Two sets of hours that would fight over the same minute, or null. */
export function clash(list) { for (let m = 0; m < 1440; m++) { const hit = list.filter(t => inside([t.from, t.to], m / 60)); if (hit.length > 1) return hit; } return null; }
/** The moment a day ends in a zone. */
export function endOfDay(date, zone) {
  const goal = Date.parse(date + 'T00:00Z') + 86_400_000; let t = goal;
  for (let i = 0; i < 3; i++) { const c = clock(t, zone); t += goal - (Date.parse(c.date + 'T00:00Z') + Math.round(c.hour * 60) * 60_000); }
  return new Date(t).toISOString();
}
