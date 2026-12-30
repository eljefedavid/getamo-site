// Amo Mini over Bluetooth: the bytes, and the two ends of the link.
// The rules (what may be shown, order, expiry) are mini-session.js and companion.js. This file only carries them.
//
// Service a3e00001-…  every characteristic needs an encrypted link paired with the code on the Mini's screen.
//   hello  a3e00002  read    [1][24 random bytes]                          a new session for each connection
//   inbox  a3e00003  write   [1][kind][order u32][seconds u8][content]     1 heart, 2 vibe (1 byte), 3 message (1 to 48 plain letters)
//   reply  a3e00004  notify  [1][event][order u32]                         1 love, 2 got it
import { createMiniPhone, createMiniDisplay } from './mini-session.js';
const at = n => `a3e0000${n}-5a1d-4c0e-9f3b-616d6f6d696e`;
export const MINI = Object.freeze({ service: at(1), hello: at(2), inbox: at(3), reply: at(4) });
export const MINI_VIBES = Object.freeze(['love', 'joy', 'calm', 'focus', 'energy', 'gratitude', 'comfort']);
const KINDS = ['', 'heart', 'vibe', 'message'], EVENTS = ['', 'love', 'ack'];
const no = text => { throw Error(text); };

/** What a person typed, in letters the Mini's screen can draw. */
export function miniText(text) {
  const t = String(text ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) no('Write a message first.');
  if (/[^\x20-\x7e]/.test(t)) no('The Mini can show letters and numbers for now, not emoji.');
  if (t.length > 48) no('Keep it to 48 letters.');
  return t;
}
export function packFrame({ seq, frame }, now = Date.now()) {
  const kind = KINDS.indexOf(frame.kind); if (kind < 1) no('The Mini can’t show that yet');
  const body = kind === 2 ? [MINI_VIBES.indexOf(frame.vibe)] : kind === 3 ? [...new TextEncoder().encode(miniText(frame.message))] : [];
  const seconds = Math.min(120, Math.max(1, Math.round((frame.expiresAt - now) / 1000)));
  const out = new Uint8Array(7 + body.length); out.set([1, kind]); new DataView(out.buffer).setUint32(2, seq); out[6] = seconds; out.set(body, 7);
  return out;
}
export function openFrame(bytes, sessionId, now = Date.now()) {
  const n = bytes.length, kind = KINDS[bytes[1]];
  if (n < 7 || bytes[0] !== 1 || !kind || !bytes[6] || bytes[6] > 120 || n !== (kind === 'heart' ? 7 : kind === 'vibe' ? 8 : Math.min(55, Math.max(8, n)))) no('Not a Mini packet');
  const frame = { v: 1, kind, expiresAt: now + bytes[6] * 1000 };
  if (kind === 'vibe') frame.vibe = MINI_VIBES[bytes[7]];
  if (kind === 'message') { if (bytes.subarray(7).some(b => b < 32 || b > 126)) no('Not a Mini packet'); frame.message = String.fromCharCode(...bytes.subarray(7)); }
  return { v: 1, sessionId, seq: new DataView(bytes.buffer, bytes.byteOffset).getUint32(2), frame };
}
export function packReply({ seq, event }) { const out = new Uint8Array(6); out.set([1, EVENTS.indexOf(event)]); new DataView(out.buffer).setUint32(2, seq); return out; }
export function openReply(bytes, sessionId) {
  if (bytes.length !== 6 || bytes[0] !== 1 || !EVENTS[bytes[1]]) no('Not a Mini reply');
  return { v: 1, sessionId, seq: new DataView(bytes.buffer, bytes.byteOffset).getUint32(2), event: EVENTS[bytes[1]] };
}
export function openHello(bytes) { if (bytes.length !== 25 || bytes[0] !== 1) no('This Mini needs an update'); let s = ''; for (const b of bytes.subarray(1)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_'); }

/**
 * @param {{ hello: () => Promise<Uint8Array>, write: (b: Uint8Array) => Promise<void>, listen: (fn: (b: Uint8Array) => void) => Promise<void>, connected: () => boolean, close: () => void }} transport
 * @param {{ onReply?: (event: string) => void }} [options]
 * The phone's end, over any transport: { hello(): bytes, write(bytes), listen(fn), connected(): boolean, close() }.
 * Reading hello is what makes the phone pair, so a session exists only on an encrypted link.
 */
export async function miniPhone(transport, { onReply = _event => {} } = {}) {
  const session = openHello(await transport.hello()), phone = createMiniPhone({ sessionId: session, authenticated: () => transport.connected() }); let queue = Promise.resolve();
  await transport.listen(bytes => { try { onReply(phone.receive(openReply(bytes, session)).event); } catch { transport.close(); } });
  return {
    connected: () => transport.connected(), close: () => { phone.close(); transport.close(); },
    /** { kind: 'heart' } | { kind: 'vibe', vibe } | { kind: 'message', message }, shown for `seconds` (120 at most). */
    send(what, seconds = 120) {
      const job = queue.then(async () => {
        const now = Date.now(), clean = what.kind === 'message' ? { ...what, message: miniText(what.message) } : what;
        const packet = phone.display({ v: 1, ...clean, expiresAt: now + seconds * 1000 });
        // A lost write would leave the two ends counting differently: start over with a new session.
        try { await transport.write(packFrame(packet, now)); } catch (e) { transport.close(); throw e; }
      });
      queue = job.catch(() => {}); return job;
    },
  };
}

/** A real Mini, from a browser with Bluetooth (Chrome or Edge on Android, Mac and Windows). Call from a tap. */
export async function bluetoothTransport(bluetooth = navigator.bluetooth, { onClosed = () => {} } = {}) {
  const device = await bluetooth.requestDevice({ filters: [{ services: [MINI.service] }] });
  device.addEventListener('gattserverdisconnected', onClosed, { once: true });
  const service = await (await device.gatt.connect()).getPrimaryService(MINI.service);
  const [hello, inbox, reply] = await Promise.all([MINI.hello, MINI.inbox, MINI.reply].map(id => service.getCharacteristic(id)));
  const bytes = v => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  return {
    hello: async () => bytes(await hello.readValue()), write: b => inbox.writeValueWithResponse(b), connected: () => device.gatt.connected, close: () => device.gatt.disconnect(),
    async listen(fn) { reply.addEventListener('characteristicvaluechanged', e => fn(bytes(e.target.value).slice())); await reply.startNotifications(); },
  };
}

/** A pretend Mini that takes the same bytes a real one does. */
export function pretendMini({ onShow = () => {} } = {}) {
  const hello = crypto.getRandomValues(new Uint8Array(25)); hello[0] = 1;
  const sessionId = openHello(hello); let open = true, tell = () => {};
  const display = createMiniDisplay({ sessionId, authenticated: () => open });
  return {
    transport: { hello: async () => hello.slice(), listen: async fn => { tell = fn; }, connected: () => open, close: () => { open = false; onShow(null); },
      write: async b => { onShow(display.receive(openFrame(b.slice(), sessionId))); } },
    view: () => display.view(), press: event => tell(packReply(display.press(event))),
  };
}
