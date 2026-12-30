// Connect your tools: webhooks out to a CRM or automation, and keys so those tools can make and read Amos.
// Signed out, or in the preview, it shows a made-up example, always marked as one.
import { CONFIG } from './config.js';
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const WHEN = { scan: 'scans', brought: 'new people', found: 'found' };
const EXAMPLE = { hooks: [{ id: 'x', url: 'https://hooks.yourtool.com/amo', events: ['scan', 'brought', 'found'], last: { status: 200, at: new Date().toISOString() } }], keys: [{ id: 'x', tail: 'x7Qd', createdAt: new Date().toISOString() }] };
let tools = null, busy = false;
const say = t => { $('c-say').textContent = t; };
const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const lastSaid = l => !l ? 'Nothing sent yet' : l.status === 200 || (l.status >= 200 && l.status < 300) ? 'Last message arrived, ' + day(l.at) : l.status === 'refused' ? 'That address can’t be reached from the internet' : 'Last message didn’t arrive (' + l.status + ')';
function once(words, secret) { $('c-once').hidden = false; $('c-oncesay').textContent = words; $('c-secret').value = secret; $('c-secret').focus(); $('c-secret').select(); }
async function run(work) { if (busy) return; busy = true; say(''); try { await work(); } catch (e) { say(e.message || 'That didn’t work. Try again.'); } busy = false; }
function row(title, sub, buttons) { const li = el('li'), text = el('div'); text.append(el('b', '', title), el('span', '', sub)); const act = el('div'); for (const [label, fn] of buttons) { const b = el('button', 'quiet', label); b.type = 'button'; b.disabled = !tools; b.onclick = () => run(fn); act.append(b); } li.append(text, act); return li; }
async function draw() {
  const { hooks, keys } = tools ? { hooks: (await tools.hooks.list()).hooks, keys: (await tools.keys.list()).keys } : EXAMPLE;
  $('c-hooks').replaceChildren(...hooks.map(h => row(h.url, 'Hears about ' + h.events.map(e => WHEN[e] || e).join(', ') + '. ' + lastSaid(h.last), [
    ['Test', async () => { const t = await tools.hooks.test(h.id); say(t.ok ? 'Sent. Check your tool for a practice message.' : t.status === 'refused' ? 'That address can’t be reached from the internet.' : 'Your tool didn’t accept it (' + t.status + ').'); await draw(); }],
    ['Remove', async () => { await tools.hooks.drop(h.id); await draw(); say('Removed.'); }]])));
  $('c-keys').replaceChildren(...keys.map(k => row('Key ending ' + k.tail, 'Made ' + day(k.createdAt), [['Remove', async () => { await tools.keys.drop(k.id); await draw(); say('Removed. Anything using that key stops working.'); }]])));
}
$('c-hook').onsubmit = e => { e.preventDefault(); if (!tools) return say('Sign in on the live site to connect your own.'); run(async () => {
  const url = $('c-url').value.trim(), events = [...document.querySelectorAll('.c-events input:checked')].map(i => i.value);
  if (!/^https:\/\/[^\s/]+\.[^\s/]+/.test(url)) { $('c-url').focus(); throw Error('Paste the full address. It starts with https://'); }
  if (!events.length) throw Error('Choose at least one thing to send.');
  const h = await tools.hooks.add(url, events); $('c-url').value = ''; await draw(); once('Signing secret. Copy it now, we only show it once.', h.secret); say('Added. Press Test to send a practice message.'); }); };
$('c-newkey').onclick = () => { if (!tools) return say('Sign in on the live site to connect your own.'); run(async () => { const k = await tools.keys.make(); await draw(); once('Your key. Copy it now, we only show it once.', k.key); }); };
$('c-copy').onclick = async () => { try { await navigator.clipboard.writeText($('c-secret').value); say('Copied.'); } catch { say('Copy didn’t work here. Select it and copy by hand.'); } };
$('c-close').onclick = () => $('connect').close();
$('connect').addEventListener('close', () => { $('c-once').hidden = true; $('c-secret').value = ''; say(''); });

const at = CONFIG.engine || 'https://YOUR-AMO-ADDRESS';
$('c-sample-event').textContent = `POST to your address
amo-signature: t=1767000000,v1=5f2c…

{ "id": "9b1e…", "type": "scan", "at": "2027-01-04T18:22:10Z",
  "data": { "code": "2ebb…", "label": "Front window",
            "ref": "spring-campaign", "scans": 128, "counted": true } }`;
$('c-sample-make').textContent = `curl ${at}/v1/amo/codes \\
  -H "Authorization: Bearer amk_YOUR_KEY" \\
  -H "content-type: application/json" \\
  -d '{ "content": { "type": "url", "value": "https://yourshop.com/spring" },
        "label": "Spring mailer", "ref": "spring-campaign", "audience": "anyone" }'

# every Amo and its counts:   GET ${at}/v1/amo/codes
# the scan report:            GET ${at}/v1/amo/report?days=30`;
$('c-sample-verify').textContent = `// Node. body is the raw text you received.
import { createHmac, timingSafeEqual } from 'node:crypto';
const [t, v1] = header.split(',').map(p => p.split('=')[1]);
const mine = createHmac('sha256', SECRET).update(t + '.' + body).digest('hex');
const real = v1.length === mine.length && timingSafeEqual(Buffer.from(v1), Buffer.from(mine))
  && Math.abs(Date.now() / 1000 - t) < 300;`;

/** Open it for a signed-in live account, or as an example for anyone else. */
export async function openConnect(acct) {
  tools = acct?.mode === 'live' && acct.signedIn() ? acct : null;
  $('c-example').hidden = Boolean(tools); $('c-hook').querySelector('[type=submit]').disabled = $('c-newkey').disabled = false; say('');
  $('connect').showModal();
  try { await draw(); } catch (e) { say(e.message || 'Couldn’t load your connections. Try again.'); }
}
