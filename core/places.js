// Demo places (approximate coordinates, Lahore). Only for the local prototype;
// the real app will use a map pin and address search.
export const PLACES = [
  { id: 'liberty', name: 'Liberty Market', area: 'Gulberg III', lat: 31.5106, lng: 74.3436 },
  { id: 'modeltown', name: 'Model Town Park', area: 'Model Town', lat: 31.4831, lng: 74.3256 },
  { id: 'emporium', name: 'Emporium Mall', area: 'Johar Town', lat: 31.4672, lng: 74.266 },
  { id: 'packages', name: 'Packages Mall', area: 'Walton Road', lat: 31.4712, lng: 74.3553 },
  { id: 'pu', name: 'Punjab University', area: 'New Campus', lat: 31.4996, lng: 74.2979 },
  { id: 'ichhra', name: 'Ichhra Bazaar', area: 'Ichhra', lat: 31.5302, lng: 74.3168 },
  { id: 'fortress', name: 'Fortress Stadium', area: 'Cantt', lat: 31.5317, lng: 74.3655 },
  { id: 'anarkali', name: 'Anarkali Bazaar', area: 'Old City', lat: 31.5677, lng: 74.309 },
  { id: 'dha5', name: 'DHA Phase 5', area: 'Defence', lat: 31.4626, lng: 74.4085 },
  { id: 'airport', name: 'Allama Iqbal Airport', area: 'Airport Road', lat: 31.5216, lng: 74.4036 },
];

export const placeById = (id) => PLACES.find((p) => p.id === id);

/** Where the service runs (Lahore for the pilot; the owner picks the launch city). */
export const SERVICE_AREA = Object.freeze({ name: 'Lahore', minLat: 31.25, maxLat: 31.75, minLng: 74.0, maxLng: 74.6 });

export const inServiceArea = (p, a = SERVICE_AREA) =>
  Boolean(p) && p.lat >= a.minLat && p.lat <= a.maxLat && p.lng >= a.minLng && p.lng <= a.maxLng;

/**
 * Turn whatever the phone sent into a safe place object, or return null.
 * Accepts a demo place id or { name, area?, lat, lng } from address search / map pin.
 */
export function cleanPlace(input) {
  if (typeof input === 'string') return placeById(input) ?? null;
  if (!input || typeof input !== 'object') return null;
  const lat = Number(input.lat), lng = Number(input.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const name = String(input.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Pinned location';
  const area = String(input.area ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return { id: input.id && placeById(input.id) ? input.id : null, name, area, lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}
