// The pilot server on Cloudflare's free plan.
//
//  - The Worker serves the web app (safety console at /admin, trip links at /track/...),
//    answers map lookups itself, and passes the rest of /api/* to ONE Durable Object, "Hub".
//  - Hub runs the same rules as the PC prototype (mock-server/store.js) in live mode.
//    It saves only the records that changed (one storage row each) and pushes fresh
//    screens over a live connection (WebSocket) only to the people affected.
//  - Captains' phones send their location over that same connection.
//
// Free-plan budget (per day): 100,000 requests and 100,000 storage row writes. So:
// no 5-second alarms (each alarm is a row write); "ping" is answered automatically
// without waking the server; and map lookups don't go through the Hub.
//
// Secrets (set with `wrangler secret put`, never in files): ADMIN_PASSWORD, PIN_PEPPER, RELAY_KEY.
// Optional: DIDIT_API_KEY, DIDIT_WORKFLOW_ID, DIDIT_WEBHOOK_SECRET (automatic ID check, see mock-server/kyc.js).
// Optional vars: PHONE_CHECK=sms (sign-up code by SMS through the helper phone), SITE_URL (address used in SMS links).
import { DurableObject } from 'cloudflare:workers';
import { createStore } from '../mock-server/store.js';
import { createApi, bearer } from '../mock-server/routes.js';
import * as maps from '../mock-server/maps.js';
import { LAUNCH_ZONE } from '../core/zone.js';
import { cleanPlace } from '../core/places.js';
import { sendPush } from './fcm.js';
import { createDidit } from '../mock-server/kyc.js';
import { createPrecheck } from '../mock-server/precheck.js';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, authorization',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS } });

/** Map lookups need no shared state: answered by the Worker, not the Hub. */
async function mapsRoute(url) {
  const q = url.searchParams;
  if (url.pathname === '/api/health') return { ok: true, live: true };
  if (url.pathname === '/api/route') {
    const [a, b] = ['from', 'to'].map((k) => { const [lat, lng] = String(q.get(k)).split(',').map(Number); return cleanPlace({ lat, lng }); });
    return a && b ? maps.routeOrEstimate(a, b) : null;
  }
  if (url.pathname === '/api/places/search') return maps.search(q.get('q'), q.get('lat') ? { lat: Number(q.get('lat')), lng: Number(q.get('lng')) } : null);
  if (url.pathname === '/api/places/reverse') {
    const p = cleanPlace({ lat: q.get('lat'), lng: q.get('lng') });
    return p ? maps.reverse(p.lat, p.lng) : null;
  }
  return undefined;
}

let mapsSet = false;
function configureMaps(env) {
  if (mapsSet) return;
  mapsSet = true;
  maps.configure({ router: env.ROUTER_URL, geocoder: env.GEOCODER_URL });
}

export default {
  async fetch(request, env) {
    if (env.MAPS_OFFLINE === '1') maps.setOffline(true);
    configureMaps(env);
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method === 'GET') {
      const out = await mapsRoute(url);
      if (out === null) return json(400, { error: 'bad_point', message: 'from/to or lat/lng are required' });
      if (out !== undefined) return json(200, out);
    }
    return env.HUB.get(env.HUB.idFromName('pilot-1')).fetch(request);
  },
};

const TICK_BUSY_MS = 5000; // rides running / Captains online: offers expire, route watch
const TICK_IDLE_MS = 30_000; // people connected but nothing moving
const REFRESH_ALL_MS = 20_000; // everyone's screen (nearby cars, timers) at most this often
const ADMIN_PUSH_MS = 2000;
const FANOUT_MS = 1000; // new/changed ride requests reach all online Captains at most once a second
const BACKUP_ALARM_MS = 60_000; // in case the server restarts mid-ride (each alarm = 1 row write)
const LOCATION_SAVE_MS = 30_000;
const RIDE_SAVE_MS = 1500;
const RIDE_STEPS = /^\/api\/(requests|trips|driver\/(online|location))(\/|$)/;
const PIECE = 600_000; // characters per stored piece (storage values must stay under 2 MB)
const BIG = 'm:'; // only these keys can grow large enough to need pieces

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.lastSent = new Map(); // socket -> last screen sent (skip repeats)
    this.pieces = new Map(); // big key -> how many pieces it has in storage
    this.lastAll = 0;
    this.lastAdmin = 0;
    this.lastFanout = 0;
    this.fanoutDue = false;
    // Phones send "ping" every 30 s; answered without waking the server (not billed as a request).
    try { ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}')); } catch { /* older runtime */ }
    if (env.MAPS_OFFLINE === '1') maps.setOffline(true); // local load tests only
    configureMaps(env);
    ctx.blockConcurrencyWhile(async () => {
      this.store = createStore({
        live: true,
        bots: false,
        routeLookup: (a, b) => maps.routeOrEstimate(a, b),
        launchZone: env.LAUNCH_ZONE === 'campus' ? LAUNCH_ZONE : null, // whole Lahore unless set to 'campus'
      });
      await this.load();
      // ID and document photos: kept in this object's own storage, deleted once staff decide.
      const st = ctx.storage;
      const photos = { put: (k, v) => st.put(k, v), get: async (k) => (await st.get(k)) ?? null, del: (keys) => st.delete(keys) };
      this.api = createApi({ store: this.store, maps, live: true, adminPassword: env.ADMIN_PASSWORD ?? '', pinPepper: env.PIN_PEPPER ?? '', relayKey: env.RELAY_KEY ?? '', photos,
        kyc: createDidit({ apiKey: env.DIDIT_API_KEY, workflowId: env.DIDIT_WORKFLOW_ID, webhookSecret: env.DIDIT_WEBHOOK_SECRET }),
        phoneCodes: env.PHONE_CHECK === 'sms', siteUrl: env.SITE_URL ?? '',
        precheck: env.PRECHECK === 'off' ? null : createPrecheck(env.AI),
        later: (job) => job.then(() => this.save()).catch((e) => console.error('later failed', e?.message)) });
      this.store.subscribe(() => this.pushSoon());
      this.loop();
    });
  }

  // ------------------------------------------------------------- saving
  async load() {
    const st = this.ctx.storage;
    // Move from the first version (whole database in a few big pieces).
    const oldN = await st.get('state:n');
    if (oldN) {
      const parts = await st.get([...Array(oldN)].map((_, i) => `state:${i}`));
      let text = '';
      for (let i = 0; i < oldN; i++) text += parts.get(`state:${i}`) ?? '';
      try { this.store.importState(JSON.parse(text)); } catch { /* start empty */ }
      this.store.markAll();
      await this.save();
      const max = (await st.get('state:max')) ?? oldN;
      await st.delete(['state:n', 'state:max', ...[...Array(Math.max(oldN, max))].map((_, i) => `state:${i}`)].slice(0, 128));
      return;
    }
    const parts = new Map();
    for (const prefix of ['u:', 't:', 'r:', 's:', 'm:']) {
      const got = await st.list({ prefix });
      for (const [k, v] of got) {
        if (k.includes('#')) continue; // pieces, joined below
        if (typeof v === 'string' && v.startsWith('#PIECES:')) {
          const n = Number(v.slice(8));
          this.pieces.set(k, n);
          let text = '';
          for (let i = 0; i < n; i++) text += got.get(`${k}#${i}`) ?? '';
          parts.set(k, JSON.parse(text));
        } else parts.set(k, typeof v === 'string' ? JSON.parse(v) : v);
      }
    }
    if (parts.size) this.store.loadParts(parts);
  }
  /** Phone notifications waiting in the store go out now (needs the FCM_SERVICE_ACCOUNT secret). */
  flushPush() {
    const items = this.store.takePush();
    if (!items.length || !this.env.FCM_SERVICE_ACCOUNT) return;
    sendPush(this.env.FCM_SERVICE_ACCOUNT, items).then((dead) => this.store.forgetPushTokens(dead)).catch((e) => console.error('push failed', e.message));
  }
  async save() {
    this.flushPush();
    clearTimeout(this.saveTimer); this.saveTimer = null;
    const { put, del } = this.store.takeChanges();
    if (!put.size && !del.length) return;
    const entries = {};
    const drop = [...del];
    for (const [k, v] of put) {
      const text = JSON.stringify(v);
      const had = this.pieces.get(k) ?? 0;
      if (k.startsWith(BIG) && text.length > PIECE) {
        const n = Math.ceil(text.length / PIECE);
        entries[k] = `#PIECES:${n}`;
        for (let i = 0; i < n; i++) entries[`${k}#${i}`] = text.slice(i * PIECE, (i + 1) * PIECE);
        for (let i = n; i < had; i++) drop.push(`${k}#${i}`);
        this.pieces.set(k, n);
      } else {
        entries[k] = text;
        for (let i = 0; i < had; i++) drop.push(`${k}#${i}`);
        this.pieces.delete(k);
      }
    }
    const keys = Object.keys(entries);
    for (let i = 0; i < keys.length; i += 128) {
      const batch = {};
      for (const k of keys.slice(i, i + 128)) batch[k] = entries[k];
      await this.ctx.storage.put(batch);
    }
    for (let i = 0; i < drop.length; i += 128) await this.ctx.storage.delete(drop.slice(i, i + 128));
  }
  saveIn(ms) {
    const at = Date.now() + ms;
    if (this.saveTimer && this.saveAt <= at) return;
    clearTimeout(this.saveTimer);
    this.saveAt = at;
    this.saveTimer = setTimeout(() => this.save().catch((e) => console.error('save failed', e)), ms);
  }

  // ------------------------------------------------------------- clock
  // While anyone is connected the server keeps a light in-memory clock (free), so it
  // stays awake instead of reloading everything. A slow backup alarm covers restarts.
  loop() {
    clearTimeout(this.tickTimer);
    const busy = this.store.isBusy();
    const people = this.ctx.getWebSockets().length;
    if (!busy && !people) return; // nothing to do: let it sleep
    this.tickTimer = setTimeout(() => this.tick().catch((e) => console.error('tick failed', e)), busy ? TICK_BUSY_MS : TICK_IDLE_MS);
  }
  async tick() {
    this.store.tick();
    if (Date.now() - this.lastAll > REFRESH_ALL_MS) this.push(true);
    await this.save();
    await this.backupAlarm();
    this.loop();
  }
  async backupAlarm() {
    if (!this.store.isBusy()) return;
    const at = await this.ctx.storage.getAlarm();
    if (!at) await this.ctx.storage.setAlarm(Date.now() + BACKUP_ALARM_MS);
  }
  async alarm() {
    // Only runs if the in-memory clock was lost (server restarted).
    this.store.tick();
    this.push(true);
    await this.save();
    await this.backupAlarm();
    this.loop();
  }

  // ------------------------------------------------------------- live screens
  pushSoon() {
    if (this.pushTimer) return;
    this.pushTimer = setTimeout(() => { this.pushTimer = null; this.push(); }, 150);
  }
  viewFor(who) {
    try {
      if (who.admin) return this.api.isAdmin(who.token) ? { type: 'data', data: this.store.adminState() } : { type: 'signed_out', admin: true };
      return { type: 'data', data: this.store.snapshot(this.store.whoIs(who.token)) };
    } catch (e) {
      return e.code === 'signed_out' || e.code === 'unknown_user' ? { type: 'signed_out' } : { type: 'error', message: 'Something went wrong on our side.' };
    }
  }
  sendTo(ws, who, force = false) {
    const msg = this.viewFor(who);
    // Packaged once; a screen that only differs by the clock isn't sent again.
    const now = msg.data?.now;
    if (msg.data) msg.data.now = 0;
    const text = JSON.stringify(msg);
    if (!force && this.lastSent.get(ws) === text) return;
    this.lastSent.set(ws, text);
    try { ws.send(now != null ? text.replace('"now":0', `"now":${now}`) : text); } catch { /* closed */ }
  }
  /** Fresh screens for the people a change affects (or everyone, now and then). */
  push(all = false) {
    const h = this.store.takeHints();
    const t = Date.now();
    if (all) this.lastAll = t;
    const who = new Set(h.users);
    // Request lists change all the time when it's busy: every Captain gets a fresh list at most once a second.
    if (h.requests || this.fanoutDue) {
      if (all || t - this.lastFanout >= FANOUT_MS) { this.lastFanout = t; this.fanoutDue = false; for (const d of this.store.onlineDrivers()) who.add(d); }
      else if (!this.fanoutDue) { this.fanoutDue = true; setTimeout(() => this.push(), FANOUT_MS - (t - this.lastFanout)); }
    }
    for (const r of this.store.ridersWith(h.moved)) who.add(r);
    const admin = (h.any || all) && t - this.lastAdmin >= ADMIN_PUSH_MS;
    if (admin) this.lastAdmin = t;
    else if (h.any) setTimeout(() => this.pushAdmin(), ADMIN_PUSH_MS);
    for (const ws of this.ctx.getWebSockets()) {
      const w = ws.deserializeAttachment();
      if (!w) continue;
      if (w.admin ? admin : all || who.has(w.userId)) this.sendTo(ws, w);
    }
  }
  pushAdmin() {
    if (Date.now() - this.lastAdmin < ADMIN_PUSH_MS) return;
    this.lastAdmin = Date.now();
    for (const ws of this.ctx.getWebSockets()) { const w = ws.deserializeAttachment(); if (w?.admin) this.sendTo(ws, w); }
  }

  async webSocketMessage(ws, raw) {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'hello') {
      const token = String(m.token ?? '').slice(0, 100);
      let userId = null;
      if (!m.admin) { try { userId = this.store.whoIs(token); } catch { /* signed out: viewFor says so */ } }
      const who = { token, admin: Boolean(m.admin), userId };
      ws.serializeAttachment(who);
      this.sendTo(ws, who, true);
      this.loop();
      return;
    }
    const who = ws.deserializeAttachment();
    if (!who || who.admin || !who.userId) return;
    if (m.type === 'loc') {
      if (this.store.reportLocation(who.userId, { lat: m.lat, lng: m.lng })) this.saveIn(LOCATION_SAVE_MS);
    } else if (m.type === 'ping') {
      try { ws.send('{"type":"pong"}'); } catch { /* closed */ }
    }
  }
  webSocketClose(ws) { this.lastSent.delete(ws); }
  webSocketError(ws) { this.lastSent.delete(ws); }

  // ------------------------------------------------------------- HTTP
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/api/live') {
      if (request.headers.get('upgrade') !== 'websocket') return json(426, { error: 'websocket_only' });
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    let body = {};
    let text = '';
    if (request.method === 'POST') {
      text = await request.text();
      const limit = url.pathname.startsWith('/api/uploads/') ? 1_000_000 : url.pathname === '/api/kyc/didit' ? 300_000 : 20_000;
      if (text.length > limit) return json(413, { error: 'too_large', message: 'That is too large. Please try again.' });
      try { body = text ? JSON.parse(text) : {}; } catch { return json(400, { error: 'bad_json', message: 'Invalid JSON' }); }
    }
    const out = await this.api.handle({ method: request.method, pathname: url.pathname, query: url.searchParams, body, token: bearer(request.headers.get('authorization')), relayKey: request.headers.get('x-relay-key'), ip: request.headers.get('cf-connecting-ip'),
      origin: url.origin, raw: url.pathname === '/api/kyc/didit' ? text : undefined,
      headers: { signature: request.headers.get('x-signature'), signatureV2: request.headers.get('x-signature-v2'), timestamp: request.headers.get('x-timestamp') } });
    // Money, sign-in, ID checks and staff actions are saved at once. Ride steps (request, offer,
    // arrive...) are saved together every 1.5 s, so a record changed twice is written once.
    if (request.method === 'POST' && !RIDE_STEPS.test(url.pathname)) await this.save();
    else this.saveIn(RIDE_SAVE_MS);
    if (request.method === 'POST') { this.push(); await this.backupAlarm(); this.loop(); }
    if (out.raw) return new Response(out.raw, { status: 200, headers: { 'content-type': out.type, 'cache-control': 'private, no-store', ...CORS } });
    return json(out.status, out.body);
  }
}
