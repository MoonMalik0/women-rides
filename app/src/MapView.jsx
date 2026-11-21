// Real map: MapLibre (free, open source) with OpenStreetMap tiles from OpenFreeMap
// (free, no account, no API key). Road routes come from our server (see mock-server/maps.js).
// For launch the same map can use self-hosted tiles on Cloudflare R2 (see PLAN.md).
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { SchematicMap } from './SchematicMap.jsx';
import { iconUrl } from './vehicles.jsx';

const STYLES = {
  // For launch these can point at our own map files (for example on Cloudflare R2): set VITE_MAP_STYLE_LIGHT / _DARK when building.
  light: import.meta.env.VITE_MAP_STYLE_LIGHT || 'https://tiles.openfreemap.org/styles/positron',
  dark: import.meta.env.VITE_MAP_STYLE_DARK || 'https://tiles.openfreemap.org/styles/dark',
};
const LAHORE = [74.3436, 31.5204];
// Bundled map worker (keeps the map working inside the Android app, no CDN needed).
maplibregl.setWorkerUrl(workerUrl);
const isDark = () => document.documentElement.classList.contains('dark');
/** Her chosen colour (set on <html> by applyTheme). */
const brand = () => getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || '#e5487f';
const INK = '#1b181e';

const CAR_SVG = '<svg viewBox="0 0 24 24" width="60%" height="60%" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17h14v-5l-2-5H7l-2 5z"/><circle cx="8" cy="17" r="1.6" fill="#fff"/><circle cx="16" cy="17" r="1.6" fill="#fff"/></svg>';

function markerEl(kind, label, vehicle) {
  const el = document.createElement('div');
  el.className = `mk mk-${kind}`;
  if ((kind === 'driver' || kind === 'car') && vehicle) {
    // The driver's own vehicle as a small 3D picture.
    const dot = document.createElement('span');
    dot.className = 'mk-vehicle';
    const img = document.createElement('img');
    img.src = iconUrl(vehicle); img.alt = ''; img.draggable = false;
    dot.appendChild(img);
    el.appendChild(dot);
  } else if (kind === 'driver' || kind === 'car') el.innerHTML = `<span class="mk-dot">${CAR_SVG}</span>`;
  else el.innerHTML = '<span class="mk-dot"></span>';
  if (label) {
    const l = document.createElement('span');
    l.className = 'mk-label';
    l.textContent = label;
    el.appendChild(l);
  }
  return el;
}

function curve(a, b) {
  // Gentle arc used only while the road route is loading or unavailable.
  const out = [];
  const mx = (a.lng + b.lng) / 2 - (b.lat - a.lat) * 0.15, my = (a.lat + b.lat) / 2 + (b.lng - a.lng) * 0.15;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    out.push([(1 - t) ** 2 * a.lng + 2 * (1 - t) * t * mx + t ** 2 * b.lng, (1 - t) ** 2 * a.lat + 2 * (1 - t) * t * my + t ** 2 * b.lat]);
  }
  return out;
}
const line = (coords) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords ?? [] } });

/**
 * points:   [{ at:{lat,lng}, kind:'pickup'|'dropoff'|'driver'|'car'|'me', label?, key? }]  (key: when several share a kind)
 * route:    { from, to, coords?, live? }   (the trip; dashed until it is live)
 * approach: { from, to, coords? }          (driver's way to the pickup)
 * onMoveEnd(center) + pin: picking a spot by moving the map under a centre pin
 */
export function MapView({ points = [], center, route, approach, zone, height = 200, className = '', label = 'Map', interactive = true, follow = true, onMoveEnd, pin, note, fallback }) {
  const box = useRef(null);
  const map = useRef(null);
  const markers = useRef(new Map());
  const lastFit = useRef('');
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const valid = points.filter((p) => p.at && Number.isFinite(p.at.lat));
  // When the driver is right next to a labelled spot, show only her label (the two would overlap).
  const drv = valid.find((p) => p.kind === 'driver');
  const near = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 95) < 0.45;
  const pts = valid.map((p) => (drv && p !== drv && p.label && near(p.at, drv.at) ? { ...p, label: undefined } : p));

  // Create the map once.
  useEffect(() => {
    let m;
    try {
      m = new maplibregl.Map({
        container: box.current,
        style: STYLES[isDark() ? 'dark' : 'light'],
        center: pts[0] ? [pts[0].at.lng, pts[0].at.lat] : center ? [center.lng, center.lat] : LAHORE,
        zoom: center && !pts.length ? 15.5 : 13,
        interactive,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: false,
        fadeDuration: 0,
      });
    } catch {
      setFailed(true);
      return undefined;
    }
    m.touchZoomRotate?.disableRotation();
    // Map credits in the top corner, where cards that overlap the map's bottom edge can't cover them.
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-right');
    map.current = m;
    // Some phones (and WebViews) stop drawing before the tiles arrive, which left the map blank until
    // someone moved it. Keep asking for a redraw (for up to 10 s) until the map says it is fully loaded.
    let nudges = 0;
    const nudge = setInterval(() => {
      if (m.loaded() || ++nudges > 20) { clearInterval(nudge); return; }
      m.triggerRepaint();
    }, 500);
    m.once('remove', () => clearInterval(nudge));
    // Dark mode: the stock dark map is nearly black, so lift the ground and make roads and labels readable.
    const tuneDark = () => {
      for (const l of m.getStyle()?.layers ?? []) {
        try {
          if (l.type === 'background') m.setPaintProperty(l.id, 'background-color', '#1c1a1f');
          else if (l.type === 'fill' && /water/.test(l.id)) m.setPaintProperty(l.id, 'fill-color', '#1d3142');
          else if (l.type === 'fill' && /park|wood|grass/.test(l.id)) m.setPaintProperty(l.id, 'fill-color', '#27362c');
          else if (l.type === 'fill' && /building/.test(l.id)) m.setPaintProperty(l.id, 'fill-color', '#29262d');
          else if (l.type === 'line' && /highway|road|street|bridge|tunnel/.test(l.id)) {
            m.setPaintProperty(l.id, 'line-color', /casing/.test(l.id) ? '#17151a' : '#45414b');
          } else if (l.type === 'symbol' && l.paint?.['text-color'] !== undefined) {
            m.setPaintProperty(l.id, 'text-color', '#d6d2da');
            m.setPaintProperty(l.id, 'text-halo-color', '#1c1a1f');
          }
        } catch { /* a layer we don't know: leave it */ }
      }
    };
    // Light mode: the soft "positron" map, with a tinted ground and outlined roads so streets stand out.
    const tuneLight = () => {
      if (isDark()) { tuneDark(); return; }
      for (const l of m.getStyle()?.layers ?? []) {
        try {
          if (l.type === 'background') m.setPaintProperty(l.id, 'background-color', '#efece8');
          else if (l.type === 'fill' && /water/.test(l.id)) m.setPaintProperty(l.id, 'fill-color', '#c9dcea');
          else if (l.type === 'fill' && /park|wood|grass/.test(l.id)) m.setPaintProperty(l.id, 'fill-color', '#dcead8');
          else if (l.type === 'line' && /highway|road|street|bridge|tunnel/.test(l.id)) {
            m.setPaintProperty(l.id, 'line-color', /casing/.test(l.id) ? '#d9d4ce' : '#ffffff');
          }
        } catch { /* a layer we don't know: leave it */ }
      }
    };
    const addLayers = () => {
      tuneLight();
      if (m.getSource('route')) return;
      m.addSource('zone', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'zone-fill', type: 'fill', source: 'zone', paint: { 'fill-color': brand(), 'fill-opacity': 0.1 } });
      m.addLayer({ id: 'zone-line', type: 'line', source: 'zone', paint: { 'line-color': brand(), 'line-width': 2, 'line-dasharray': [2, 1.5], 'line-opacity': 0.7 } });
      m.addSource('route', { type: 'geojson', data: line([]) });
      m.addSource('approach', { type: 'geojson', data: line([]) });
      m.addLayer({ id: 'approach', type: 'line', source: 'approach', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': INK, 'line-width': 4, 'line-dasharray': [0.6, 1.6], 'line-opacity': 0.75 } });
      m.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': INK, 'line-width': 9, 'line-opacity': 0.9 } });
      m.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': brand(), 'line-width': 5 } });
      setReady((n) => n + 1);
    };
    m.on('style.load', addLayers);
    // Start with the map credits folded into the small (i) button so they don't cover the map.
    m.once('load', () => box.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    m.on('error', (e) => { if (String(e?.error?.message || '').includes('WebGL')) setFailed(true); });
    if (onMoveEnd) m.on('moveend', () => onMoveEnd({ lat: m.getCenter().lat, lng: m.getCenter().lng }));
    // Follow the phone's light/dark setting.
    const obs = new MutationObserver(() => {
      const want = STYLES[isDark() ? 'dark' : 'light'];
      if (m.__style !== want) { m.__style = want; m.setStyle(want); return; }
      // She picked a new colour: repaint the route and zone.
      try {
        for (const [id, prop] of [['route', 'line-color'], ['zone-line', 'line-color'], ['zone-fill', 'fill-color']]) if (m.getLayer(id)) m.setPaintProperty(id, prop, brand());
      } catch { /* style still loading */ }
    });
    m.__style = STYLES[isDark() ? 'dark' : 'light'];
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-accent'] });
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(box.current);
    return () => { obs.disconnect(); ro.disconnect(); markers.current.clear(); m.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Lines.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !m.getSource('route')) return;
    const r = route?.from && route?.to ? (route.coords?.length > 1 ? route.coords : curve(route.from, route.to)) : [];
    m.getSource('route').setData(line(r));
    m.setPaintProperty('route', 'line-dasharray', route?.live || route?.coords ? [1, 0] : [1.2, 1.2]);
    const a = approach?.from && approach?.to ? (approach.coords?.length > 1 ? approach.coords : curve(approach.from, approach.to)) : [];
    m.getSource('approach').setData(line(a));
  }, [ready, route?.from?.lat, route?.to?.lat, route?.coords, route?.live, approach?.from?.lat, approach?.from?.lng, approach?.coords]); // eslint-disable-line react-hooks/exhaustive-deps

  // Beta zone outline.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !m.getSource('zone')) return;
    m.getSource('zone').setData(zone?.length ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [zone] } } : { type: 'FeatureCollection', features: [] });
  }, [ready, zone]);

  // Markers (moving ones glide to their new spot).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set();
    pts.forEach((p, i) => {
      const key = p.key ?? (p.kind === 'car' ? `car${i}` : p.kind);
      seen.add(key);
      let entry = markers.current.get(key);
      if (!entry || entry.label !== p.label || entry.vehicle !== p.vehicle) {
        entry?.marker.remove();
        const marker = new maplibregl.Marker({ element: markerEl(p.kind, p.label, p.vehicle), anchor: 'center' }).setLngLat([p.at.lng, p.at.lat]).addTo(m);
        entry = { marker, label: p.label, vehicle: p.vehicle, at: p.at };
        markers.current.set(key, entry);
        return;
      }
      if (entry.at.lat !== p.at.lat || entry.at.lng !== p.at.lng) {
        const from = entry.marker.getLngLat(), to = p.at, t0 = performance.now();
        cancelAnimationFrame(entry.raf);
        const stepFn = (t) => {
          const k = Math.min(1, (t - t0) / 900);
          entry.marker.setLngLat([from.lng + (to.lng - from.lng) * k, from.lat + (to.lat - from.lat) * k]);
          if (k < 1) entry.raf = requestAnimationFrame(stepFn);
        };
        entry.raf = requestAnimationFrame(stepFn);
        entry.at = to;
      }
    });
    for (const [key, entry] of markers.current) if (!seen.has(key)) { entry.marker.remove(); markers.current.delete(key); }

    // Keep everything important in view (only re-fit when the picture changes noticeably).
    if (!follow) return;
    const coords = pts.map((p) => [p.at.lng, p.at.lat]);
    if (route?.coords?.length) coords.push(...route.coords.filter((_, i) => i % 5 === 0));
    if (!coords.length) return;
    const fitKey = coords.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('|');
    if (fitKey === lastFit.current) return;
    const first = lastFit.current === '';
    lastFit.current = fitKey;
    if (coords.length === 1) { m.jumpTo({ center: coords[0], zoom: 14 }); return; }
    const b = coords.reduce((acc, c) => acc.extend(c), new maplibregl.LngLatBounds(coords[0], coords[0]));
    // Padding scales with the map, so small maps (request cards) don't zoom out to the whole region.
    const h = box.current?.clientHeight || height, w = box.current?.clientWidth || 320;
    const py = Math.round(Math.max(14, Math.min(50, h * 0.2))), px = Math.round(Math.max(14, Math.min(40, w * 0.12)));
    m.fitBounds(b, { padding: { top: py, bottom: py, left: px, right: px }, maxZoom: 15.5, duration: first ? 0 : 700 });
  });

  if (failed) {
    return fallback ?? <SchematicMap points={points} height={height} className={className} label={label} note={note}
      route={route?.from ? [route.from, route.to, route.live ? 'live' : 'plan'] : undefined} approach={approach?.from ? [approach.from, approach.to] : undefined} />;
  }
  return (
    <div className={`map ${className}`} style={{ height }} role="img" aria-label={label}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      {pin && <div className="center-pin" aria-hidden><span /></div>}
    </div>
  );
}
