// Pilot: a Captain's phone tells the server where she is while she's online.
// (The PC prototype simulates driving instead.) The app must stay open: Android pauses
// the app's location when it is in the background.
import { useEffect, useRef } from 'react';
import { sendLocation } from './api.js';

export function currentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available on this phone.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1 ? 'Allow location for Nisa so riders can find you.' : 'Could not find your location. Try again outside or near a window.')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 },
    );
  });
}

const MIN_GAP_MS = 8000; // at most one update every 8 s
const MAX_GAP_MS = 60000; // and at least one a minute, so the server knows she's still there
const MIN_MOVE_M = 25;

function metres(a, b) {
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Invisible: while mounted, sends the phone's location. */
export function DriverGps() {
  const last = useRef(null);
  useEffect(() => {
    if (!navigator.geolocation) return undefined;
    let latest = null;
    const send = (force) => {
      if (!latest) return;
      const t = Date.now(), prev = last.current;
      if (!force && prev && (t - prev.at < MIN_GAP_MS || metres(prev, latest) < MIN_MOVE_M) && t - prev.at < MAX_GAP_MS) return;
      last.current = { ...latest, at: t };
      sendLocation(latest.lat, latest.lng);
    };
    const id = navigator.geolocation.watchPosition(
      (p) => { latest = { lat: p.coords.latitude, lng: p.coords.longitude }; send(false); },
      () => { /* permission or signal problem: the server takes her offline after 3 min */ },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 },
    );
    const keepAlive = setInterval(() => send(false), 20000);
    // Keep the screen on while she's online (Android pauses the app's location when the screen sleeps).
    let lock = null;
    const awake = async () => { try { if (document.visibilityState === 'visible' && navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ } };
    awake();
    document.addEventListener('visibilitychange', awake);
    return () => { navigator.geolocation.clearWatch(id); clearInterval(keepAlive); document.removeEventListener('visibilitychange', awake); lock?.release?.().catch(() => {}); };
  }, []);
  return null;
}
