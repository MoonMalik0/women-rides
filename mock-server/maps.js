// Map services for the prototype, called by OUR server (not the phone) so they can be
// swapped or paid for later without changing the app. All free, no account, no API key:
//   - Road routes: OSRM (routing.openstreetmap.de, with router.project-osrm.org as backup).
//     Fair use only; for launch we self-host OSRM or pay a provider (see PLAN.md).
//   - Address search + "what's at this pin": Photon (photon.komoot.io), OpenStreetMap data.
// Only map coordinates and search words are sent, never anything about the user.
//
// For launch, point these at our own or a paid server without changing code (Worker vars):
//   ROUTER_URL    an OSRM-compatible ".../route/v1/driving" address (tried first; the public ones stay as backup)
//   GEOCODER_URL  a Photon-compatible address (for example a self-hosted Photon)
import { SERVICE_AREA, inServiceArea } from '../core/places.js';
import { roadKm } from '../core/geo.js';

const UA = { 'user-agent': 'Nisa/1.0 (ride app for women, Lahore)' };
const cache = new Map();
const CACHE_MAX = 500;

async function cached(key, fn) {
  if (cache.has(key)) return cache.get(key);
  const v = await fn();
  if (v != null) {
    cache.set(key, v);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }
  return v;
}

// Offline mode (load tests): never call the public services; estimates only.
let offline = false;
export const setOffline = (v) => { offline = Boolean(v); };

async function getJson(url, ms = 5000) {
  if (offline) return null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { headers: UA, signal: ctl.signal });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

const PUBLIC_ROUTERS = [
  'https://routing.openstreetmap.de/routed-car/route/v1/driving',
  'https://router.project-osrm.org/route/v1/driving',
];
let ROUTERS = PUBLIC_ROUTERS;
let GEOCODER = 'https://photon.komoot.io';
/** Own or paid map servers (see the top of this file). Empty values keep the public ones. */
export function configure({ router, geocoder } = {}) {
  const clean = (u) => (u && /^https?:\/\//.test(u) ? String(u).replace(/\/$/, '') : null);
  ROUTERS = clean(router) ? [clean(router), ...PUBLIC_ROUTERS] : PUBLIC_ROUTERS;
  GEOCODER = clean(geocoder) ?? 'https://photon.komoot.io';
  cache.clear();
}
export const mapServers = () => ({ routers: [...ROUTERS], geocoder: GEOCODER });

/** Road route between two {lat,lng}: { km, min, coords:[[lng,lat],...] } or null (caller falls back). */
export async function route(a, b) {
  if (!a || !b) return null;
  const f = (n) => Number(n).toFixed(5);
  const key = `r:${f(a.lng)},${f(a.lat)};${f(b.lng)},${f(b.lat)}`;
  return cached(key, async () => {
    for (const base of ROUTERS) {
      const j = await getJson(`${base}/${f(a.lng)},${f(a.lat)};${f(b.lng)},${f(b.lat)}?overview=full&geometries=geojson`);
      const r = j?.routes?.[0];
      if (r?.geometry?.coordinates?.length > 1) {
        // Simplify to at most ~150 points to keep phone data small.
        const c = r.geometry.coordinates;
        const step = Math.max(1, Math.ceil(c.length / 150));
        const coords = c.filter((_, i) => i % step === 0 || i === c.length - 1).map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]);
        // OSRM's car times assume empty roads; Lahore traffic is slower (x1.5).
        return { km: r.distance / 1000, min: (r.duration / 60) * 1.5, coords, source: 'osm' };
      }
    }
    return null;
  });
}

/** Route, or a straight-line estimate when the routing service is unreachable. */
export async function routeOrEstimate(a, b) {
  const r = await route(a, b);
  if (r) return r;
  const km = roadKm(a, b);
  return { km, min: (km / 22) * 60, coords: null, source: 'estimate' };
}

function toPlace(feature) {
  const p = feature.properties || {};
  const [lng, lat] = feature.geometry?.coordinates || [];
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const name = p.name || street || p.district || p.city;
  const area = [p.name && street ? street : null, p.district || p.locality, p.city].filter(Boolean).filter((x, i, arr) => arr.indexOf(x) === i && x !== name).slice(0, 2).join(', ');
  return name && Number.isFinite(lat) ? { name, area, lat, lng } : null;
}

/** Address / place search, limited to the service area. */
export async function search(q, near) {
  const text = String(q ?? '').trim().slice(0, 80);
  if (text.length < 2) return [];
  const a = SERVICE_AREA;
  const lat = near?.lat ?? (a.minLat + a.maxLat) / 2, lng = near?.lng ?? (a.minLng + a.maxLng) / 2;
  return cached(`s:${text.toLowerCase()}`, async () => {
    const j = await getJson(`${GEOCODER}/api/?q=${encodeURIComponent(text)}&lat=${lat}&lon=${lng}&limit=10&lang=en&bbox=${a.minLng},${a.minLat},${a.maxLng},${a.maxLat}`);
    if (!j) return null;
    const seen = new Set();
    return (j.features || []).map(toPlace).filter((p) => p && inServiceArea(p) && !seen.has(p.name + p.area) && seen.add(p.name + p.area)).slice(0, 8);
  }) ?? [];
}

/** What is at this point? (for "use my location" and the map pin) */
export async function reverse(lat, lng) {
  const key = `v:${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`;
  const found = await cached(key, async () => {
    const j = await getJson(`${GEOCODER}/reverse?lat=${lat}&lon=${lng}&lang=en&limit=1`);
    return j?.features?.[0] ? toPlace(j.features[0]) : null;
  });
  return { name: found?.name ?? 'Pinned location', area: found?.area ?? '', lat: Number(lat), lng: Number(lng) };
}
