// Accounts and codes, two ways, one shape:
//   preview  on claude.ai: the viewer's Claude sign-in is the account; their Amos sit in their own private space.
//   live     anywhere else: an OMAI email sign-in, and real sealed codes from OMNIA's Amo engine.
// Amo: { id, name, opens: {type:'url'|'text', value}, timed: [{from, to, opens}], zone, ends, limit, used, look, on, scans, bytes, url, undoable }
import { CONFIG } from './config.js';
import { here } from './when.js';
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const b64 = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
// Who sent this visitor: ?from=<an Amo's handle or link name>, kept until they make their first Amo.
const FROM = 'amo-from';
try { const f = new URLSearchParams(location.search).get('from'); if (f && /^[A-Za-z0-9_-]{3,32}$/.test(f)) store.set(FROM, f); } catch {}
const within = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms, null))]);

async function preview() {
  const [db, user] = await within(Promise.all([window.claude.use('db'), window.claude.use('user')]), 12000) || [];
  const id = await user?.id?.();
  if (!db || !id) return null;
  const home = 'data/users/' + id, list = home + '/lists/amos', profile = db.doc(home + '/profile');
  const shape = (key, d) => ({ id: key, name: d.name, opens: d.opens, timed: d.timed || [], zone: d.zone || here(), ends: d.ends || null, limit: d.limit || null, used: 0, undoable: Boolean(d.prev), look: d.look, on: d.on, scans: null, bytes: unb64(d.code), url: d.on ? d.opens.value : null, cname: d.cname || null, nameUrl: null, reward: d.reward || null, lost: d.lost || null, found: null, brought: null });
  const pick = d => ({ name: d.name ?? '', opens: d.opens, timed: d.timed ?? [], zone: d.zone ?? null, ends: d.ends ?? null, limit: d.limit ?? null, look: d.look, cname: d.cname ?? null, reward: d.reward ?? null, lost: d.lost ?? null });
  let joined = (await profile.get()).exists;
  return {
    mode: 'preview',
    signedIn: () => joined,
    async join() { await profile.set({ joined: new Date().toISOString() }); joined = true; },
    async list() { return (await db.collection(list).get()).docs.map(d => ({ d: d.data(), id: d.id })).sort((a, b) => a.d.made < b.d.made ? 1 : -1).map(x => shape(x.id, x.d)); },
    async get(key) { return shape(key, (await db.doc(list + '/' + key).get()).data()); },
    async save({ name, opens, timed, zone, ends, limit, look, cname = null, reward = null, lost = null }, key) {
      const next = { name, opens, timed, zone, ends, limit, look, cname, reward, lost };
      if (key) { const was = (await db.doc(list + '/' + key).get()).data(); await db.doc(list + '/' + key).update({ ...next, prev: pick(was) }); }
      else { key = crypto.randomUUID(); await db.doc(list + '/' + key).set({ ...next, on: true, made: new Date().toISOString(), code: b64(crypto.getRandomValues(new Uint8Array(96))) }); }
      return this.get(key);
    },
    async undo(key) { const d = (await db.doc(list + '/' + key).get()).data(); if (d.prev) await db.doc(list + '/' + key).update({ ...d.prev, prev: pick(d) }); return this.get(key); },
    async turn(key, on) { await db.doc(list + '/' + key).update({ on }); return this.get(key); },
  };
}

function live() {
  const S = 'amo-session', P = 'amo-pending';
  let session = store.get(S);
  const claims = t => { try { return JSON.parse(new TextDecoder().decode(unb64(t.split('.')[1]))); } catch { return {}; } };
  const keep = s => { session = s?.access_token ? { access_token: s.access_token, refresh_token: s.refresh_token, at: Date.now() + (Number(s.expires_in) || 3600) * 1000 } : null; store.set(S, session); };
  const auth = async (path, body) => {
    const r = await fetch(CONFIG.auth + path, { method: 'POST', headers: { apikey: CONFIG.key, 'content-type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(r.status === 429 ? 'Too many tries. Wait a minute, then try again.' : j.msg || j.error_description || 'Sign-up didn’t go through. Try again.'), { status: r.status });
    return j;
  };
  // Back from the emailed link: only for the address this browser asked for, so a stranger's link cannot sign you in as them.
  const back = new URLSearchParams(location.hash.slice(1));
  if (back.get('access_token')) {
    const asked = store.get(P);
    if (asked && claims(back.get('access_token')).email?.toLowerCase() === asked) { keep(Object.fromEntries(back)); store.set(P, null); }
    history.replaceState(null, '', location.pathname + location.search + '#make');
  }
  let refreshing = null;
  const token = async () => {
    if (!session) throw Object.assign(new Error('Sign in again to continue.'), { status: 401 });
    if (session.at - Date.now() < 60000) await (refreshing ??= auth('/token?grant_type=refresh_token', { refresh_token: session.refresh_token }).then(keep, e => { if (e.status === 400 || e.status === 401) keep(null); throw e; }).finally(() => { refreshing = null; }));
    return session.access_token;
  };
  const api = async (path, body) => {
    const r = await fetch(CONFIG.engine + path, { method: body ? 'POST' : 'GET', headers: { 'x-omai-identity': await token(), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }), j = await r.json().catch(() => ({}));
    if (r.status === 401) keep(null);
    if (!r.ok) throw Object.assign(new Error(typeof j.error === 'string' ? j.error : j.error?.message || j.message || 'Amo didn’t answer. Try again.'), { status: r.status });
    return j;
  };
  const codes = '/v1/amo/codes';
  const shape = c => ({ id: c.id, name: c.label || '', opens: c.opens ? { type: c.opens.type, value: c.opens.value } : null, look: c.look || null, on: c.state === 'on', scans: c.scans,
    timed: (c.doors || []).filter(d => d.hours && d.opens?.door === 'amo.content').map(d => ({ from: d.hours[0], to: d.hours[1], opens: { type: d.opens.type, value: d.opens.value } })), zone: c.doors?.find(d => d.hours)?.zone || (c.doors?.length ? 'UTC' : here()),
    ends: c.expiresAt || null, limit: c.uses ?? null, used: c.used || 0, undoable: Boolean(c.undoable),
    cname: c.name || null, nameUrl: c.nameUrl || null, reward: c.reward || null, lost: c.lost || null, found: c.found || null, brought: c.brought || 0,
    bytes: c.code ? unb64(c.code) : null, url: c.shareUrl || (c.sharePath ? CONFIG.engine + c.sharePath : null) });
  return {
    mode: 'live',
    signedIn: () => Boolean(session),
    async email(address) { address = address.trim().toLowerCase(); await auth('/otp?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { email: address, create_user: true }); store.set(P, address); },
    async code(address, digits) { keep(await auth('/verify', { type: 'email', email: address.trim().toLowerCase(), token: digits.trim() })); store.set(P, null); },
    leave() { keep(null); },
    // One private fact for RANOVA, through OMAI's own pipe as the signed-in person. A lost note never gets in the way.
    note(signal, value) { if (session) void api('/v1/ranova/records', { pipe: 'omai', records: [{ key: 'amo-site:' + crypto.randomUUID(), signal, observedAt: new Date().toISOString(), value, visibility: 'private' }] }).catch(() => {}); },
    async list() { return (await api(codes + '?kind=door&limit=50')).codes.map(shape); },
    async get(id) { return shape(await api(codes + '/' + id)); },
    async save({ name, opens, timed, zone, ends, limit, look, cname = null, reward = null, lost = null }, id) {
      const set = { label: name, content: opens, look, doors: timed.length ? timed.map(t => ({ hours: [t.from, t.to], zone, content: t.opens })) : null, expiresAt: ends, uses: limit };
      const more = { name: cname, reward, lost };
      if (id) await api(codes + '/' + id, { action: 'edit', set: { ...set, ...more } });
      else {
        // `from`: the Amo that sent this person here (GET YOURS on a scan). It is credited once, when they make their first.
        const from = store.get(FROM);
        id = (await api(codes, { ...set, audience: 'anyone', ...(from ? { from } : {}) })).id; store.set(FROM, null);
        // If the extras can't be kept (a link name someone has), the Amo is still made; say what to change.
        if (cname || reward || lost) try { await api(codes + '/' + id, { action: 'edit', set: more }); } catch (e) { throw Object.assign(new Error('Your Amo is made, but ' + (e.message || 'the extras didn’t save') + '. Change it and save again.'), { made: await this.get(id) }); }
      }
      return this.get(id);
    },
    async undo(id) { await api(codes + '/' + id, { action: 'undo' }); return this.get(id); },
    keys: { list: () => api('/v1/amo/keys'), make: () => api('/v1/amo/keys', {}), drop: id => api('/v1/amo/keys/' + id, { action: 'remove' }) },
    hooks: { list: () => api('/v1/amo/hooks'), add: (url, events) => api('/v1/amo/hooks', { url, events }), test: id => api('/v1/amo/hooks/' + id, { action: 'test' }), drop: id => api('/v1/amo/hooks/' + id, { action: 'remove' }) },
    report({ id, days }) { return api((id ? codes + '/' + id : '/v1/amo') + '/report?days=' + days + '&zone=' + encodeURIComponent(here())); },
    // Its own page has to be on before another website can show it.
    async embed(a) { if (!a.look?.page) await api(codes + '/' + a.id, { action: 'edit', set: { look: { ...a.look, page: true } } }); return `<script src="${CONFIG.engine}/amo/embed.js" data-amo="${a.id}"></script>`; },
    async turn(id, on) { await api(codes + '/' + id, { action: on ? 'on' : 'off' }); return this.get(id); },
  };
}

/** The way this page can keep Amos, or null when it cannot (sign-ups not open, or a visitor this page can't save for). */
export const account = (async () => { try { return window.claude?.use ? await preview() : CONFIG.open ? live() : null; } catch (e) { console.warn('Amo account', e); return null; } })();
