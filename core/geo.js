// Distance and arrival-time helpers. Pure functions, no dependencies.

const EARTH_RADIUS_KM = 6371;

/** Straight-line distance between two {lat, lng} points, in km. */
export function haversineKm(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Road distance estimate: straight line x a city detour factor (MVP, no routing service). */
export function roadKm(a, b, detourFactor = 1.3) {
  return Math.round(haversineKm(a, b) * detourFactor * 10) / 10;
}

/** Point a fraction `t` (0..1) of the way from a to b. */
export function lerpPoint(a, b, t) {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

/** Move from `from` towards `to` by at most `stepKm`. */
export function stepTowards(from, to, stepKm) {
  const d = haversineKm(from, to);
  if (d <= stepKm || d === 0) return { ...to };
  return lerpPoint(from, to, stepKm / d);
}

/** Minutes to drive `km` at an average city speed. Always at least 1. */
export function etaMinutes(km, avgSpeedKmh = 22) {
  return Math.max(1, Math.round((km / avgSpeedKmh) * 60));
}

// ---- road paths: arrays of [lng, lat] (GeoJSON order), as routing services return them
const toPoint = ([lng, lat]) => ({ lat, lng });

/** Length of a path in km. */
export function pathKm(coords) {
  let km = 0;
  for (let i = 1; i < (coords?.length ?? 0); i++) km += haversineKm(toPoint(coords[i - 1]), toPoint(coords[i]));
  return km;
}

/** The point `km` along a path (clamped to its ends). */
export function pointAlongPath(coords, km) {
  if (!coords?.length) return null;
  let left = Math.max(0, km);
  for (let i = 1; i < coords.length; i++) {
    const a = toPoint(coords[i - 1]), b = toPoint(coords[i]);
    const seg = haversineKm(a, b);
    if (left <= seg) return seg === 0 ? b : lerpPoint(a, b, left / seg);
    left -= seg;
  }
  return toPoint(coords.at(-1));
}
