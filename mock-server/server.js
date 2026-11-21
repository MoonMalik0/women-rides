// Local mock backend + file server for the prototype.
// Runs only on this computer (http://localhost:8787). No internet, no accounts.
//
// NOTE: the demo picks the user with `as` (a user id). The real backend uses
// sign-in tokens, and the admin console sits behind a staff login.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
import { RideError } from '../core/offers.js';
import { createApi, bearer } from './routes.js';
import * as maps from './maps.js';
import { LAUNCH_ZONE } from '../core/zone.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const PORT = Number(process.env.PORT || 8787);
// 127.0.0.1 = this PC only. HOST=0.0.0.0 lets a phone on the same Wi-Fi reach it (run-for-phone.cmd).
const HOST = process.env.HOST || '127.0.0.1';
// The Android app is served from its own origin, so the API allows cross-origin calls (prototype only).
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
// Demo robots: unused demo drivers answer requests and robot riders ask a real driver (see store.js).
// Private beta: rides only inside LAUNCH_ZONE (core/zone.js). LAUNCH_ZONE=off serves the whole city.
const store = createStore({ bots: process.env.DEMO_BOTS !== "off", routeLookup: (a, b) => maps.routeOrEstimate(a, b), launchZone: process.env.LAUNCH_ZONE === "off" ? null : LAUNCH_ZONE });
setInterval(() => store.tick(), 1000); // moves drivers on the map, runs route watch

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon',
};

const sseClients = new Set();
let pending = null;
store.subscribe(() => {
  // Coalesce bursts of changes into one ping.
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    for (const res of sseClients) res.write('event: change\ndata: {}\n\n');
  }, 60);
});

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS });
  res.end(JSON.stringify(body));
}

async function readJson(req, limit = 20_000) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > limit) throw new RideError('too_large', 'Body too large');
  }
  return raw ? JSON.parse(raw) : {};
}

async function serveStatic(res, pathname) {
  const file = normalize(join(DIST, decodeURIComponent(pathname)));
  if (!file.startsWith(DIST)) return send(res, 403, { error: 'forbidden' });
  let target = file;
  try {
    if (!(await stat(target)).isFile()) throw new Error('dir');
  } catch {
    // App routes (/, /admin, /track/...) all load the app.
    if (extname(pathname)) return send(res, 404, { error: 'not_found' });
    target = join(DIST, 'index.html');
  }
  try {
    const data = await readFile(target);
    const immutable = target.includes(`${join(DIST, 'assets')}`);
    res.writeHead(200, { 'content-type': TYPES[extname(target)] || 'application/octet-stream', 'cache-control': immutable ? 'public, max-age=31536000' : 'no-store' });
    res.end(data);
  } catch {
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end('The app is not built yet. Run: npm run build');
  }
}

const api = createApi({ store, maps, live: false, relayKey: process.env.RELAY_KEY || 'demo-relay-key' });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  if (req.method === 'GET' && url.pathname === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', ...CORS });
    res.write('retry: 1000\n\n');
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }
  if (!url.pathname.startsWith('/api/')) return serveStatic(res, url.pathname);

  try {
    const body = req.method === 'POST' ? await readJson(req, url.pathname.startsWith('/api/uploads/') ? 1_000_000 : 20_000) : {};
    const out = await api.handle({ method: req.method, pathname: url.pathname, query: url.searchParams, body, token: bearer(req.headers.authorization), relayKey: req.headers['x-relay-key'], ip: req.socket.remoteAddress });
    if (out.raw) { res.writeHead(200, { 'content-type': out.type, 'cache-control': 'private, no-store', ...CORS }); return res.end(out.raw); }
    send(res, out.status, out.body);
  } catch (e) {
    if (e instanceof RideError) return send(res, 400, { error: e.code, message: e.message });
    if (e instanceof SyntaxError) return send(res, 400, { error: 'bad_json', message: 'Invalid JSON' });
    console.error(e);
    send(res, 500, { error: 'server_error', message: 'Something went wrong on our side.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Prototype running (local only):`);
  console.log(`  Demo, 3 phones + safety console:  http://localhost:${PORT}/demo.html`);
  console.log(`  One phone (new sign-up):          http://localhost:${PORT}/`);
  console.log(`  Safety team console:              http://localhost:${PORT}/admin`);
  if (HOST !== '127.0.0.1') console.log(`  Phones on this Wi-Fi can connect (listening on ${HOST}:${PORT}).`);
});
