// Talks to the server.
//  - Prototype (PC): the app says who it is with the demo "as" user id; changes arrive as pings.
//  - Pilot (Cloudflare, built with VITE_LIVE=1): sign-in token, and the server pushes each
//    screen over one live connection (WebSocket). Captains' phones send their location on it.
import { useCallback, useEffect, useRef, useState } from 'react';

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } },
};
export { store as localStore };

/** True in the real pilot build. */
export const LIVE = import.meta.env.VITE_LIVE === '1';

/** Pilot: app errors are sent to the safety console (Log tab) so we hear about problems. */
export function reportErrors() {
  if (!LIVE) return;
  let sent = 0;
  const send = (message, where) => {
    if (sent++ >= 5) return; // a few per session is enough
    api('client-error', { message: String(message).slice(0, 300), where: `${where ?? ''} · ${location.pathname} · v${import.meta.env.VITE_VERSION ?? '1'}` }).catch(() => {});
  };
  window.addEventListener('error', (e) => send(e.message, e.filename ? `${e.filename.split('/').pop()}:${e.lineno}` : 'page'));
  window.addEventListener('unhandledrejection', (e) => { if (e.reason?.code === 'network') return; send(e.reason?.message ?? e.reason, 'promise'); });
}

/** Privacy policy, terms and account deletion pages (on the server; open in the browser). */
export const legalUrl = (page) => `${apiBase()}/legal/${page}.html`;
export const openLegal = (page) => window.open(legalUrl(page), '_blank');

/** Who is using this phone? Demo phones pass ?as=<id>; a real sign-in is remembered on the device. */
export function getSession() {
  if (LIVE) return store.get('wr.token') ? store.get('wr.session') : null;
  const p = new URLSearchParams(location.search).get('as');
  if (p) return p;
  return store.get('wr.session');
}
export function setSession(id, token) {
  if (LIVE) {
    store.set('wr.session', id);
    store.set('wr.token', id ? token ?? store.get('wr.token') : null);
    return;
  }
  const url = new URL(location.href);
  if (url.searchParams.has('as') || !id) {
    if (id) url.searchParams.set('as', id); else url.searchParams.delete('as');
    history.replaceState(null, '', url);
  }
  store.set('wr.session', id);
}
export const adminToken = () => store.get('wr.adminToken');
export const setAdminToken = (t) => store.set('wr.adminToken', t);

export class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Where the backend lives. Same site in the browser; the Android app gets it at build time
 *  (VITE_API_BASE) or, in the prototype, from the demo "Server" setting on the welcome screen. */
export function apiBase() {
  const saved = LIVE ? null : store.get('wr.api');
  return (saved || import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
}

export async function api(path, body, as) {
  const headers = { 'content-type': 'application/json' };
  if (LIVE) {
    const t = path.startsWith('admin/') ? adminToken() : store.get('wr.token');
    if (t) headers.authorization = `Bearer ${t}`;
  }
  let res;
  try {
    res = await fetch(`${apiBase()}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(LIVE ? body : { as, ...body }) : undefined,
    });
  } catch {
    throw new ApiError('network', 'No internet connection. Please try again.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) {
    if (data?.error === 'signed_out') window.dispatchEvent(new Event('wr:signed-out'));
    if (data?.error === 'admin_signed_out') { setAdminToken(null); window.dispatchEvent(new Event('wr:admin-signed-out')); }
    throw new ApiError(data?.error ?? 'network', data?.message ?? 'Something went wrong. Please try again.');
  }
  return data;
}

// ------------------------------------------------------------------ live connection (pilot)
const sockets = { user: null, admin: null };

function openSocket(kind) {
  const s = { kind, ws: null, listeners: new Set(), closed: false, retry: 1000, last: null, connected: false };
  const base = apiBase() || location.origin;
  const connect = () => {
    if (s.closed) return;
    let ws;
    try { ws = new WebSocket(`${base.replace(/^http/, 'ws')}/api/live`); } catch { setTimeout(connect, s.retry); return; }
    s.ws = ws;
    ws.onopen = () => {
      s.retry = 1000; s.connected = true;
      ws.send(JSON.stringify({ type: 'hello', admin: kind === 'admin', token: kind === 'admin' ? adminToken() : store.get('wr.token') }));
    };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'data') { s.last = m.data; s.listeners.forEach((fn) => fn(m.data)); }
      if (m.type === 'signed_out') {
        if (kind === 'admin') { setAdminToken(null); window.dispatchEvent(new Event('wr:admin-signed-out')); } else window.dispatchEvent(new Event('wr:signed-out'));
      }
    };
    ws.onclose = () => {
      s.connected = false;
      if (s.closed) return;
      setTimeout(connect, s.retry);
      s.retry = Math.min(s.retry * 2, 15_000);
    };
  };
  connect();
  // Keep mobile networks from dropping a quiet connection.
  s.ping = setInterval(() => { if (s.connected) try { s.ws.send('{"type":"ping"}'); } catch { /* reconnecting */ } }, 30_000);
  s.close = () => { s.closed = true; clearInterval(s.ping); try { s.ws?.close(); } catch { /* already closed */ } sockets[kind] = null; };
  return s;
}
function socketFor(kind) {
  if (!sockets[kind]) sockets[kind] = openSocket(kind);
  return sockets[kind];
}
/** Close the live connection (sign-out). */
export function closeLive(kind = 'user') { sockets[kind]?.close(); }

/** Captain's phone -> server: where she is now (pilot only). */
export function sendLocation(lat, lng) {
  const s = sockets.user;
  if (s?.connected) { try { s.ws.send(JSON.stringify({ type: 'loc', lat, lng })); return; } catch { /* fall through */ } }
  api('driver/location', { location: { lat, lng } }).catch(() => {});
}

function useSocketLive(kind, path, enabled) {
  const s = enabled ? socketFor(kind) : null;
  const [data, setData] = useState(() => s?.last ?? null);
  const [error, setError] = useState(null);
  const poll = useCallback(async () => {
    if (!enabled) return;
    try { setData(await api(path)); setError(null); } catch (e) { setError(e); }
  }, [path, enabled]);
  useEffect(() => {
    if (!s) return undefined;
    const fn = (d) => { setData(d); setError(null); };
    s.listeners.add(fn);
    if (!s.last) poll();
    // Safety net: if the live connection is down, ask every 10 s.
    const slow = setInterval(() => { if (!s.connected) poll(); }, 10_000);
    return () => { s.listeners.delete(fn); clearInterval(slow); };
  }, [s, poll]);
  const reload = useCallback(() => { if (!s?.connected) poll(); }, [s, poll]);
  return { data, error, reload };
}

/** Live state for one user: loads once, then re-loads whenever the server says something changed. */
export function useLive(path, enabled = true) {
  if (LIVE) {
    const kind = path === 'admin/state' ? 'admin' : path.startsWith('state') ? 'user' : null;
    // eslint-disable-next-line react-hooks/rules-of-hooks
    if (kind) return useSocketLive(kind, kind === 'admin' ? path : 'state', enabled);
  }
  return usePollLive(path, enabled);
}

function usePollLive(path, enabled) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const inFlight = useRef(false);
  const again = useRef(false);

  const load = useCallback(async () => {
    if (!enabled) return;
    if (inFlight.current) { again.current = true; return; }
    inFlight.current = true;
    try {
      const d = await api(path);
      setData(d);
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      inFlight.current = false;
      if (again.current) { again.current = false; load(); }
    }
  }, [path, enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    load();
    if (LIVE) {
      // Pilot: trip links for trusted contacts just refresh every 10 s.
      const slow = setInterval(load, 10_000);
      return () => clearInterval(slow);
    }
    // Inside the demo page (phones in frames) the parent page holds ONE live connection
    // and forwards "change" pings; browsers allow only ~6 connections per site.
    let es = null;
    const onMsg = (e) => { if (e.data === 'wr:change') load(); };
    if (window.parent !== window) window.addEventListener('message', onMsg);
    else {
      es = new EventSource(`${apiBase()}/api/events`);
      es.addEventListener('change', load);
    }
    const slow = setInterval(load, 5000); // safety net if the live connection drops
    return () => { es?.close(); window.removeEventListener('message', onMsg); clearInterval(slow); };
  }, [load, enabled]);

  return { data, error, reload: load };
}
