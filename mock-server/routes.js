// The API, shared by the PC prototype server (server.js) and the Cloudflare pilot
// server (cloud/worker.js).
//
// Demo mode (PC): the app says who it is with `as` (a user id). Anyone can be anyone.
// Live mode (Cloudflare): every call carries a sign-in token; the safety console needs
// the admin password; demo-only actions are switched off.
import { RideError } from '../core/offers.js';
import { cleanPlace } from '../core/places.js';
import { PHOTO_KINDS, VERIFY_PHOTOS, DOC_PHOTOS } from './store.js';
import { readDecision } from './kyc.js';
import { judge } from './precheck.js';

const ADMIN_TTL_MS = 12 * 60 * 60_000; // staff sign in again every 12 hours
const ADMIN_TRIES = 8;
const DEMO_ACTIONS = new Set(['demo_bots', 'demo_detour', 'demo_stop', 'demo_teleport']);

async function sha256(text) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
function randomHex(n) {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/** Same-length string compare that doesn't stop at the first difference. */
function sameText(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
const WEAK_PINS = new Set(['123456', '654321', '121212', '112233', '123123', '111222']);
function checkNewPin(pin) {
  const p = String(pin ?? '');
  if (!/^\d{6}$/.test(p)) throw new RideError('bad_pin', 'Your PIN must be 6 digits.');
  if (/^(\d)\1{5}$/.test(p) || WEAK_PINS.has(p)) throw new RideError('weak_pin', 'That PIN is too easy to guess. Choose another.');
  return p;
}

export const MAX_PHOTO_CHARS = 900_000; // about 650 KB; the app shrinks photos to ~150 KB first
const PHOTO_TYPES = { '/9j/': 'image/jpeg', iVBOR: 'image/png', UklGR: 'image/webp' };

/** Photos are kept apart from the main data and deleted once staff decide. Default: memory (PC prototype). */
export function memoryPhotos() {
  const m = new Map();
  return { put: async (k, v) => { m.set(k, v); }, get: async (k) => m.get(k) ?? null, del: async (keys) => { for (const k of keys) m.delete(k); } };
}

/** "3520212345674" or "35202-1234567-4" -> { digits, last4, femaleDigit } (in Pakistan the last digit is even for women). */
export function readCnic(input) {
  const d = String(input ?? '').replace(/\D/g, '');
  if (!/^\d{13}$/.test(d)) throw new RideError('bad_cnic', 'Enter your 13-digit CNIC number, e.g. 35202-1234567-8');
  return { digits: d, last4: d.slice(-4), femaleDigit: Number(d[12]) % 2 === 0 };
}

// kyc: createDidit(...) or null (in-person check only). phoneCodes: send a sign-up code by SMS
// through the helper phone. siteUrl: the public address, used in SMS links.
export function createApi({ store, maps, live = false, adminPassword = '', pinPepper = '', relayKey = '', photos = memoryPhotos(), kyc = null, phoneCodes = false, siteUrl = '', precheck = null, later = null }) {
  // later(promise): run slow work after answering (the Worker saves when it ends). Without it we wait (tests, PC).
  if (store.setFeatures) store.setFeatures({ autoId: Boolean(live && kyc), phoneCodes: Boolean(live && phoneCodes && relayKey) });
  const site = (c) => String(siteUrl || c.origin || '').replace(/\/$/, '');
  // Safety console sign-ins live in the store (saved with everything else), so staff stay signed in
  // when the server sleeps and wakes up. Older stores without it fall back to memory.
  const mem = new Map();
  const adminSessions = store.staffSession
    ? { get: (t) => store.staffSession(t), set: (t, until) => store.staffSession(t, until), delete: (t) => store.staffSession(t, 0) }
    : mem;
  let adminFails = 0, adminLockedUntil = 0;

  const hashPin = (pin, salt) => sha256(`${pinPepper}:${salt}:${pin}`);

  /** Who is calling? Demo: `as`. Live: the sign-in token. */
  function who(ctx, required = true) {
    if (!live) return ctx.body.as ?? ctx.query.get('as') ?? null;
    if (!ctx.token && !required) return null;
    return store.whoIs(ctx.token);
  }
  function isAdmin(token) {
    if (!live) return true;
    const exp = token && adminSessions.get(token);
    if (exp && exp > Date.now()) return true;
    if (exp) adminSessions.delete(token);
    return false;
  }
  function relay(ctx) {
    if (!relayKey) throw new RideError('no_relay', 'Automatic matching is not set up on the server.');
    if (!sameText(ctx.relayKey ?? '', relayKey)) throw new RideError('admin_signed_out', 'Wrong relay key.');
  }
  function staff(ctx) {
    if (!isAdmin(ctx.token)) throw new RideError('admin_signed_out', 'Please sign in to the safety console.');
  }

  // Simple limits per address (in memory), against someone flooding sign-in or the public forms.
  const hits = new Map();
  function limit(ctx, bucket, max, perMs = 60_000) {
    const key = `${bucket}:${ctx.ip ?? 'x'}`;
    const t = Date.now();
    const h = hits.get(key);
    if (!h || t > h.until) { hits.set(key, { n: 1, until: t + perMs }); if (hits.size > 5000) hits.clear(); return; }
    if (++h.n > max) throw new RideError('slow_down', 'Too many tries. Please wait a minute and try again.');
  }

  const id = '([\\w-]+)';
  const R = (m, re, fn) => [m, new RegExp(`^/api/${re}$`), fn];
  const routes = [
    R('GET', 'health', () => ({ ok: true, live })),
    R('GET', 'zone', () => ({ zone: store.zone() })),
    R('POST', 'promo/check', (c) => store.promoCheck(who(c), c.body)),
    R('POST', 'waitlist', (c) => limit(c, 'wait', 10) ?? store.joinWaitlist({ userId: who(c, false), sector: c.body.sector, phone: c.body.phone, role: c.body.role, location: c.body.location })),
    R('GET', 'state', (c) => store.snapshot(who(c))),
    R('GET', `track/${id}`, (c, [t]) => store.trackView(t)),
    R('GET', 'admin/state', (c) => { staff(c); return store.adminState(); }),
    R('GET', 'admin/users', (c) => { staff(c); return { users: store.searchUsers(c.query.get('q')) }; }),
    R('GET', 'route', (c) => {
      const [a, b] = ['from', 'to'].map((k) => { const [lat, lng] = String(c.query.get(k)).split(',').map(Number); return cleanPlace({ lat, lng }); });
      if (!a || !b) throw new RideError('bad_route', 'from and to are required');
      return maps.routeOrEstimate(a, b);
    }),
    R('GET', 'places/search', (c) => maps.search(c.query.get('q'), c.query.get('lat') ? { lat: Number(c.query.get('lat')), lng: Number(c.query.get('lng')) } : null)),
    R('GET', 'places/reverse', (c) => {
      const p = cleanPlace({ lat: c.query.get('lat'), lng: c.query.get('lng') });
      if (!p) throw new RideError('bad_point', 'lat and lng are required');
      return maps.reverse(p.lat, p.lng);
    }),
    R('POST', 'admin/login', (c) => {
      if (!live) return { token: 'demo' };
      if (!adminPassword) throw new RideError('no_admin', 'The admin password is not set on the server.');
      if (adminLockedUntil > Date.now()) throw new RideError('locked', 'Too many wrong passwords. Try again in 15 minutes.');
      if (!sameText(c.body.password ?? '', adminPassword)) {
        if (++adminFails >= ADMIN_TRIES) { adminFails = 0; adminLockedUntil = Date.now() + 15 * 60_000; }
        throw new RideError('wrong_password', 'Wrong password.');
      }
      adminFails = 0;
      const token = randomHex(24);
      adminSessions.set(token, Date.now() + ADMIN_TTL_MS);
      return { token };
    }),
    R('POST', 'admin/action', async (c) => {
      staff(c);
      if (live && DEMO_ACTIONS.has(c.body.type)) throw new RideError('demo_only', 'Demo tools are switched off on the real server.');
      if (c.body.type === 'make_reviewers') {
        // New 6-digit PIN each time, shown once to staff for Play Console "App access".
        const pin = String(100000 + (globalThis.crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
        const acct = async (phone) => { const salt = randomHex(16); return { phone, salt, hash: await hashPin(pin, salt) }; };
        const out = store.makeReviewers({ rider: await acct(c.body.riderPhone ?? '03110000101'), captain: await acct(c.body.captainPhone ?? '03110000102') });
        return { accounts: out, pin };
      }
      const out = store.adminAction(c.body);
      // Privacy: ID and document photos are kept only until staff decide.
      const kinds = { verification: VERIFY_PHOTOS, driver: DOC_PHOTOS, ban: PHOTO_KINDS }[c.body.type];
      if (kinds) await photos.del(kinds.map((k) => `photo:${c.body.id}:${k}`));
      if (c.body.type === 'deletion' && out?.userId && out.status === 'done') await photos.del(PHOTO_KINDS.map((k) => `photo:${out.userId}:${k}`));
      return out;
    }),
    R('POST', 'reset', () => {
      if (live) throw new RideError('demo_only', 'Not available on the real server.');
      store.reset(); return { ok: true };
    }),

    // Sign-in. Demo: SMS code 123456. Live: phone + 6-digit PIN (checked in person at the desk).
    R('POST', 'deletion-request', (c) => { limit(c, 'del', 5); return store.requestDeletion(c.body); }),
    R('POST', 'client-error', (c) => {
      limit(c, 'err', 20);
      let userId = null;
      if (live && c.token) { try { userId = store.whoIs(c.token); } catch { /* signed out */ } }
      return store.clientError({ message: c.body.message, where: c.body.where, userId });
    }),
    R('POST', 'auth/start', (c) => {
      limit(c, 'auth', 60);
      if (!live) return store.startPhone(c.body.phone);
      const s = store.pinStatus(c.body.phone);
      // A new PIN needs the SMS code first (only while the helper phone is on; otherwise the desk checks the number).
      const code = !s.hasPin && store.needsPhoneCode?.();
      if (code) store.sendSignupCode(s.phone);
      return { phone: s.phone, exists: s.exists, hasPin: s.hasPin, pin: true, code: Boolean(code) };
    }),
    R('POST', 'auth/verify', (c) => {
      if (live) throw new RideError('use_pin', 'Please update the app.');
      return store.verifyCode(c.body.phone, c.body.code, c.body.role);
    }),
    R('POST', 'auth/pin', async (c) => {
      limit(c, 'pin', 60);
      if (!live) throw new RideError('demo_only', 'The prototype uses SMS code 123456.');
      const s = store.pinStatus(c.body.phone);
      if (s.lockedUntil) throw new RideError('locked', `Too many wrong PINs. Try again in ${Math.ceil((s.lockedUntil - Date.now()) / 60_000)} minutes, or ask at the sign-up desk.`);
      if (s.hasPin) {
        const hash = await hashPin(String(c.body.pin ?? ''), s.salt);
        return store.pinSignIn({ phone: s.phone, hash, salt: s.salt });
      }
      const pin = checkNewPin(c.body.pin);
      if (store.needsPhoneCode?.()) store.checkSignupCode(s.phone, c.body.code);
      const salt = randomHex(16);
      return store.pinSignIn({ phone: s.phone, hash: await hashPin(pin, salt), salt, role: c.body.role });
    }),
    R('POST', 'auth/signout', (c) => (live ? store.signOut(c.token) : { ok: true })),

    R('POST', 'profile', (c) => store.setProfile(who(c), c.body)),
    R('POST', 'role', (c) => store.switchRole(who(c), c.body.role)),
    R('POST', 'verification/start', async (c) => {
      const me = who(c);
      if (!live) return store.startVerification(me);
      const id = readCnic(c.body.cnic);
      const hash = await sha256(`${pinPepper}:cnic:${id.digits}`);
      const cnic = { hash, last4: id.last4, femaleDigit: id.femaleDigit };
      if (kyc && c.body.method === 'auto') {
        store.checkCnicFree(me, hash);
        let session;
        try { session = await kyc.createSession({ userId: me, callback: site(c) ? `${site(c)}/verified.html` : undefined }); }
        catch { throw new RideError('kyc_unavailable', 'The automatic check is not working right now. Please send photos instead.'); }
        return store.startVerification(me, cnic, session);
      }
      const v = store.startVerification(me, cnic);
      if (precheck && v.status === 'pending') {
        const job = runPrecheck(me, v.ref, id.digits);
        if (later) later(job); else await job;
      }
      return v;
    }),
    // Didit calls this with the result. Trusted only if the signature matches our webhook secret.
    R('POST', 'kyc/didit', async (c) => {
      if (!kyc) throw new RideError('not_found', 'Not set up');
      const body = await kyc.readWebhook(c.raw ?? '', c.headers ?? {});
      if (!body) throw new RideError('admin_signed_out', 'Bad signature');
      const d = readDecision(body);
      if (!d.userId || !d.sessionId) return { ignored: true };
      const idHash = d.idDigits ? await sha256(`${pinPepper}:cnic:${d.idDigits}`) : null;
      return store.kycResult({ userId: d.userId, sessionId: d.sessionId, status: d.status, gender: d.gender, idHash });
    }),
    // The founder's helper phone collects SMS to send (trusted contacts, SOS, sign-up codes) and reports them sent.
    R('POST', 'relay/outbox', (c) => {
      relay(c);
      const base = site(c);
      const out = store.relayOutbox();
      return { messages: out.messages.map((m) => ({ ...m, text: base ? m.text.replace(/(^|\s)\/track\//g, `$1${base}/track/`) : m.text })) };
    }),
    R('POST', 'relay/sent', (c) => { relay(c); return store.relaySent(c.body.ids); }),
    R('POST', `uploads/${id}`, async (c, [kind]) => {
      limit(c, 'up', 30);
      const me = who(c);
      if (!PHOTO_KINDS.includes(kind)) throw new RideError('bad_photo', 'Unknown photo');
      const m = String(c.body.image ?? '').match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!m) throw new RideError('bad_photo', 'Please take the photo again.');
      const b64 = m[1];
      if (b64.length > MAX_PHOTO_CHARS) throw new RideError('too_large', 'That photo is too large. Please take it again.');
      const type = Object.entries(PHOTO_TYPES).find(([sig]) => b64.startsWith(sig))?.[1];
      if (!type) throw new RideError('bad_photo', 'Please take the photo again.');
      const out = store.notePhoto(me, kind);
      await photos.put(`photo:${me}:${kind}`, { type, b64 });
      return out;
    }),
    R('GET', `admin/photo/${id}/${id}`, async (c, [userId, kind]) => {
      staff(c);
      if (!PHOTO_KINDS.includes(kind)) throw new RideError('bad_photo', 'Unknown photo');
      const ph = await photos.get(`photo:${userId}:${kind}`);
      if (!ph) throw new RideError('not_found', 'This photo was deleted after the decision.');
      return { raw: Uint8Array.from(atob(ph.b64), (ch) => ch.charCodeAt(0)), type: ph.type };
    }),
    R('POST', 'driver/apply', (c) => store.applyDriver(who(c), c.body)),
    R('POST', 'settings', (c) => store.updateSettings(who(c), c.body)),
    R('POST', 'contacts', (c) => store.addContact(who(c), c.body)),
    R('POST', `contacts/(\\d+)/remove`, (c, [i]) => store.removeContact(who(c), i)),
    R('POST', 'block', (c) => store.block(who(c), c.body.userId)),
    R('POST', 'account/delete', async (c) => {
      const me = who(c);
      const out = store.deleteAccount(me);
      await photos.del(PHOTO_KINDS.map((k) => `photo:${me}:${k}`));
      return out;
    }),

    R('POST', 'driver/online', (c) => store.setOnline(who(c), Boolean(c.body.online), c.body.location)),
    R('POST', 'wallet/topup', (c) => store.requestTopup(who(c), c.body)),
    R('POST', 'push/register', (c) => store.registerPush(who(c), c.body.token)),
    // A staff phone (signed in to the console) asks for SOS alerts.
    R('POST', 'admin/push', (c) => { staff(c); return store.registerStaffPush(c.body.token); }),
    // The founder's phone (SMS helper app) forwards EasyPaisa "money received" SMS here.
    R('POST', 'payments/sms', (c) => { relay(c); return store.smsReceipt({ text: c.body.text, from: c.body.from }); }),
    R('POST', 'payments/ping', (c) => { relay(c); return store.relayPing(); }),
    R('POST', 'driver/location', (c) => ({ moved: store.reportLocation(who(c), c.body.location) })),
    R('POST', 'requests', async (c) => {
      const me = who(c);
      const b = c.body;
      const from = cleanPlace(b.pickup ?? b.pickupId), to = cleanPlace(b.dropoff ?? b.dropoffId);
      const route = from && to ? await maps.route(from, to) : null;
      return store.requestRide(me, { ...b, route });
    }),
    R('POST', `requests/${id}/raise`, (c, [r]) => store.raise(who(c), r, c.body.fare)),
    R('POST', `requests/${id}/cancel`, (c, [r]) => store.cancel(who(c), r)),
    R('POST', `requests/${id}/offers`, (c, [r]) => store.offer(who(c), r, c.body.price)),
    R('POST', `requests/${id}/offers/${id}/withdraw`, (c, [r, o]) => store.withdraw(who(c), r, o)),
    R('POST', `requests/${id}/choose`, async (c, [r]) => {
      const me = who(c);
      const od = store.offerDriver(r, c.body.offerId);
      const trip = store.choose(me, r, c.body.offerId, { approach: null });
      // Road route to the pickup: looked up after answering, then pushed to both phones.
      if (od?.location && trip?.id) Promise.resolve(maps.route(od.location, od.pickup)).then((x) => store.setApproach(trip.id, x?.coords)).catch(() => {});
      return trip;
    }),

    R('POST', `trips/${id}/(arrive|start|complete|cancel)`, (c, [t, action]) => store.tripAction(who(c), t, action, { pin: c.body.pin, reason: c.body.reason })),
    R('POST', `trips/${id}/rate`, (c, [t]) => store.rate(who(c), t, c.body.stars, c.body.tags)),
    R('POST', `trips/${id}/messages`, (c, [t]) => store.sendMessage(who(c), t, c.body.text)),
    R('POST', `trips/${id}/share`, (c, [t]) => store.share(who(c), t, c.body.contact ?? null)),
    R('POST', `trips/${id}/safety-check`, (c, [t]) => store.answerSafetyCheck(who(c), t, c.body.answer)),
    R('POST', 'sos', (c) => store.sos(who(c), c.body.tripId, c.body.location ?? null)),
    R('POST', 'reports', (c) => store.report(who(c), c.body)),
  ];

  /** Reads her CNIC and selfie with the free AI model; staff see the flags. Never blocks her. */
  async function runPrecheck(userId, ref, typedDigits) {
    try {
      const [front, selfie] = await Promise.all([photos.get(`photo:${userId}:cnicFront`), photos.get(`photo:${userId}:selfie`)]);
      const [card, face] = await Promise.all([
        front ? precheck.card(front).catch(() => null) : null,
        selfie ? precheck.selfie(selfie).catch(() => null) : null,
      ]);
      const firstName = store.snapshot(userId).me.name;
      store.setPrecheck(userId, ref, judge({ card, selfie: face, typedDigits, firstName }));
    } catch (e) {
      console.error('precheck failed', e?.message);
    }
  }

  /** { method, pathname, query: URLSearchParams, body, token } -> { status, body } */
  async function handle(ctx) {
    const route = routes.find(([m, re]) => m === ctx.method && re.test(ctx.pathname));
    if (!route) return { status: 404, body: { error: 'not_found' } };
    try {
      const params = ctx.pathname.match(route[1]).slice(1);
      const out = await route[2](ctx, params);
      if (out?.raw) return { status: 200, raw: out.raw, type: out.type };
      return { status: 200, body: out ?? { ok: true } };
    } catch (e) {
      if (e instanceof RideError) {
        const status = ['signed_out', 'admin_signed_out'].includes(e.code) ? 401 : 400;
        return { status, body: { error: e.code, message: e.message } };
      }
      console.error(e);
      return { status: 500, body: { error: 'server_error', message: 'Something went wrong on our side.' } };
    }
  }

  return { handle, isAdmin, who: (token) => store.whoIs(token) };
}

/** "Bearer abc" -> "abc" */
export const bearer = (header) => (String(header ?? '').match(/^Bearer\s+([\w-]{10,100})$/i) ?? [])[1] ?? null;
