// Launch zone (private beta): rides only start and end inside this shape.
// Change LAUNCH_ZONE to move the beta: draw the outline on a map (e.g. geojson.io),
// copy the corner points here as [longitude, latitude], and update the places.
//
// PLACEHOLDER: an APPROXIMATE outline around Punjab University's New Campus (Lahore)
// and approximate demo stops. Confirm the real sector and redraw before launch.
export const LAUNCH_ZONE = Object.freeze({
  id: 'pu-new-campus',
  name: 'Punjab University New Campus',
  short: 'PU New Campus',
  polygon: [
    [74.2845, 31.4905], [74.2960, 31.4865], [74.3105, 31.4895],
    [74.3135, 31.5020], [74.3060, 31.5115], [74.2905, 31.5110], [74.2830, 31.5010],
    [74.2845, 31.4905],
  ],
  // Approximate demo stops inside the zone (replace with the real gates and stops).
  places: [
    { id: 'z-gate', name: 'Main Gate', area: 'PU New Campus', lat: 31.4996, lng: 74.2979 },
    { id: 'z-hostels', name: 'Girls Hostels', area: 'PU New Campus', lat: 31.4925, lng: 74.2925 },
    { id: 'z-library', name: 'Central Library', area: 'PU New Campus', lat: 31.5035, lng: 74.3015 },
    { id: 'z-admin', name: 'Admin Block', area: 'PU New Campus', lat: 31.5065, lng: 74.2950 },
    { id: 'z-canal', name: 'Canal Road stop', area: 'PU New Campus', lat: 31.4960, lng: 74.3090 },
    { id: 'z-sports', name: 'Sports Complex', area: 'PU New Campus', lat: 31.5080, lng: 74.3070 },
  ],
  // Both pickup and drop-off must be inside, so the 5 Captains stay close together.
  dropoffInside: true,
});

/** Is {lat,lng} inside the polygon ([lng,lat] corners)? Ray casting; good for small zones. */
export function insideZone(point, polygon) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng) || !polygon?.length) return false;
  const x = point.lng, y = point.lat;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A random point inside the zone (demo: where the seed Captains wait). */
export function randomPointInZone(zone, random = Math.random) {
  const xs = zone.polygon.map((p) => p[0]), ys = zone.polygon.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  for (let i = 0; i < 200; i++) {
    const p = { lat: minY + random() * (maxY - minY), lng: minX + random() * (maxX - minX) };
    if (insideZone(p, zone.polygon)) return { lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6 };
  }
  return { lat: zone.places[0].lat, lng: zone.places[0].lng };
}

/** Waitlist "sector" text: trimmed, one line, max 60 characters. */
export function cleanSector(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
}
