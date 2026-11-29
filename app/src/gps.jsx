// Pilot: a Captain's phone tells the server where she is while she's online.
// (The PC prototype simulates driving instead.) The app must stay open: Android pauses
// the app's location when it is in the background.
import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { sendLocation, localStore } from './api.js';
import { Sheet } from './ui.jsx';

// ---------------------------------------------------------------- location notice
// Before Android asks "Allow Nisa to use location?", we say in plain words why (Google Play
// "prominent disclosure"). Shown once per phone; she can say "Not now" and type addresses instead.
const NOTICE_KEY = 'wr.locNotice';
let waiting = [];
export function locationNotice() {
  if (localStore.get(NOTICE_KEY) === 'yes' || typeof window === 'undefined') return Promise.resolve(true);
  return new Promise((resolve) => { waiting.push(resolve); window.dispatchEvent(new Event('wr:loc-notice')); });
}
export function LocationNotice() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener('wr:loc-notice', show);
    return () => window.removeEventListener('wr:loc-notice', show);
  }, []);
  const answer = (ok) => {
    if (ok) localStore.set(NOTICE_KEY, 'yes');
    setOpen(false);
    const w = waiting; waiting = [];
    w.forEach((r) => r(ok));
  };
  return (
    <Sheet open={open} onClose={() => answer(false)} title="Nisa uses your location"
      footer={<div className="stack-sm"><button className="btn" onClick={() => answer(true)}>Continue</button><button className="btn quiet" onClick={() => answer(false)}>Not now</button></div>}>
      <div className="stack-sm">
        <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}><span className="icon-bubble"><MapPin size={20} /></span>
          <p className="muted" style={{ margin: 0 }}>We use your phone's location to <b>find your pickup point</b>, to <b>show drivers where you are</b> during a ride, and to <b>send your position with an SOS</b>.</p></div>
        <p className="small muted" style={{ margin: 0 }}>Drivers: while you are online, your location is shared so riders nearby can find you and see you coming. Location is only used while the app is open, never in the background, and never sold or used for ads.</p>
        <p className="tiny muted" style={{ margin: 0 }}>Next, your phone asks for permission. You can change it any time in your phone's settings.</p>
      </div>
    </Sheet>
  );
}
const askFirst = (run) => locationNotice().then((ok) => (ok ? run() : Promise.reject(new Error('Location is off. You can type an address or choose on the map instead.'))));

export function currentPosition() {
  return askFirst(() => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available on this phone.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1 ? 'Allow location for Nisa so riders can find you.' : 'Could not find your location. Try again outside or near a window.')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 },
    );
  }));
}

/**
 * Where this phone is right now, kept up to date while the screen is open (null until known,
 * or when location is off). Used for the blue "you are here" dot and the default pickup.
 */
export function useHere() {
  const [here, setHere] = useState(null);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return undefined;
    let id = null, gone = false;
    locationNotice().then((ok) => {
      if (!ok || gone) return;
      id = navigator.geolocation.watchPosition(
        (p) => setHere((h) => (h && metres(h, { lat: p.coords.latitude, lng: p.coords.longitude }) < 10 ? h : { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy })),
        () => { /* no permission or no signal: the map just shows no dot */ },
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 },
      );
    });
    return () => { gone = true; if (id != null) navigator.geolocation.clearWatch(id); };
  }, []);
  return here;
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
