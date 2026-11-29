// Pick a place: search any address, use current location, choose on the map,
// or tap a saved / popular place. Returns { name, area, lat, lng }.
import { useEffect, useRef, useState } from 'react';
import { Briefcase, ChevronRight, Crosshair, Home, LocateFixed, Map as MapIcon, MapPin, Search, WifiOff } from 'lucide-react';
import { api } from './api.js';
import { MapView } from './MapView.jsx';
import { Sheet, useApp } from './ui.jsx';
import { insideZone } from '@core/zone.js';
import { locationNotice } from './gps.jsx';

function currentPosition() {
  return locationNotice().then((ok) => (!ok ? Promise.reject(new Error('Location is off. You can search or choose on the map instead.')) : new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available on this device'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1 ? 'Location permission was not given. You can search or choose on the map instead.' : 'Could not find your location. Try again outside or near a window.')),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  })));
}

const inBox = (p, a) => p.lat >= a.minLat && p.lat <= a.maxLat && p.lng >= a.minLng && p.lng <= a.maxLng;
/** Inside the city, and inside the beta zone when there is one. */
export const inArea = (p, snap) => inBox(p, snap.serviceArea) && (!snap.zone || insideZone(p, snap.zone.polygon));
const areaName = (snap) => snap.zone?.short ?? snap.serviceArea.name;

export function PlacePicker({ title, onPick, onClose, near, exclude }) {
  const { snap, me } = useApp();
  const area = { name: areaName(snap) };
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null); // null = not searched
  const [searching, setSearching] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState(null);
  const [locating, setLocating] = useState(false);
  const [mapMode, setMapMode] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { setResults(null); return undefined; }
    const my = ++seq.current;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ q: text, ...(near ? { lat: near.lat, lng: near.lng } : {}) });
        const r = await api(`places/search?${qs}`);
        if (my === seq.current) { setResults(r.filter((p) => inArea(p, snap))); setOffline(false); }
      } catch {
        if (my === seq.current) { setResults([]); setOffline(true); }
      } finally {
        if (my === seq.current) setSearching(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  async function useMyLocation() {
    setError(null); setLocating(true);
    try {
      const pos = await currentPosition();
      if (!inArea(pos, snap)) throw new Error(`You seem to be outside ${area.name}. We only serve ${area.name} for now.`);
      const place = await api(`places/reverse?lat=${pos.lat}&lng=${pos.lng}`).catch(() => ({ ...pos, name: 'My location', area: '' }));
      onPick({ ...place, name: place.name === 'Pinned location' ? 'My location' : place.name });
    } catch (e) {
      setError(e.message);
    } finally {
      setLocating(false);
    }
  }

  if (mapMode) return <MapPick title={title} start={near ?? snap.places[0]} onPick={onPick} onBack={() => setMapMode(false)} />;

  const saved = [['home', 'Home', Home], ['work', 'Work', Briefcase]].map(([k, l, I]) => me.savedPlaces?.[k] && { key: k, label: l, Icon: I, place: me.savedPlaces[k] }).filter(Boolean);
  const same = (p) => exclude && Math.abs(p.lat - exclude.lat) < 1e-4 && Math.abs(p.lng - exclude.lng) < 1e-4;
  const Row = ({ p, Icon = MapPin, tag }) => (
    <button className="list-item" onClick={() => onPick(p)} disabled={same(p)} style={same(p) ? { opacity: 0.45 } : undefined}>
      <span className="icon-bubble"><Icon size={18} /></span>
      <span className="grow" style={{ minWidth: 0 }}>{tag && <span className="badge" style={{ marginRight: 6 }}>{tag}</span>}<b>{p.name}</b><br /><span className="small muted ellipsis" style={{ display: 'block' }}>{p.area || area.name}</span></span>
      <ChevronRight size={18} className="chev" />
    </button>
  );

  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="row" style={{ position: 'relative' }}>
        <Search size={18} style={{ position: 'absolute', left: 14, color: 'var(--muted)' }} aria-hidden />
        <input className="input" style={{ paddingLeft: 42 }} placeholder={`Search a place in ${area.name}`} value={q} onChange={(e) => setQ(e.target.value)} autoFocus aria-label="Search a place" />
      </div>
      {error && <div className="banner warn mt"><Crosshair size={18} /><div className="small">{error}</div></div>}
      <div className="list mt">
        <button className="list-item" onClick={useMyLocation} disabled={locating}>
          <span className="icon-bubble ok"><LocateFixed size={18} /></span>
          <span className="grow"><b>{locating ? 'Finding you…' : 'Use my current location'}</b></span>
        </button>
        <button className="list-item" onClick={() => setMapMode(true)}>
          <span className="icon-bubble"><MapIcon size={18} /></span>
          <span className="grow"><b>Choose on the map</b><br /><span className="small muted">Move the map to put the pin on the exact gate</span></span>
          <ChevronRight size={18} className="chev" />
        </button>
      </div>
      {results !== null ? (
        <>
          <div className="section-title" style={{ marginTop: 16 }}><h2 style={{ fontSize: 15 }}>{searching ? 'Searching…' : 'Results'}</h2></div>
          <div className="list">
            {results.map((p, i) => <Row key={`${p.name}${i}`} p={p} />)}
            {!searching && results.length === 0 && (
              <div className="list-item">{offline ? <><WifiOff size={18} /> <span className="small">Search isn't available right now. Choose on the map instead.</span></> : <span className="small muted">Nothing found in {area.name}. Try a nearby landmark, or choose on the map.</span>}</div>
            )}
          </div>
        </>
      ) : (
        <>
          {saved.length > 0 && (<><div className="section-title" style={{ marginTop: 16 }}><h2 style={{ fontSize: 15 }}>Saved</h2></div>
            <div className="list">{saved.map((s) => <Row key={s.key} p={s.place} Icon={s.Icon} tag={s.label} />)}</div></>)}
          <div className="section-title" style={{ marginTop: 16 }}><h2 style={{ fontSize: 15 }}>Popular in {area.name}</h2></div>
          <div className="list">{snap.places.map((p) => <Row key={p.id} p={p} />)}</div>
        </>
      )}
    </Sheet>
  );
}

function MapPick({ title, start, onPick, onBack }) {
  const { snap } = useApp();
  const [center, setCenter] = useState({ lat: start.lat, lng: start.lng });
  const [place, setPlace] = useState(null);
  const [busy, setBusy] = useState(false);
  const ok = inArea(center, snap);
  useEffect(() => {
    setBusy(true);
    const t = setTimeout(async () => {
      const p = await api(`places/reverse?lat=${center.lat}&lng=${center.lng}`).catch(() => ({ name: 'Pinned location', area: '', ...center }));
      setPlace(p); setBusy(false);
    }, 400);
    return () => clearTimeout(t);
  }, [center.lat, center.lng]);
  return (
    <Sheet open onClose={onBack} title={title}>
      <MapView height={360} points={[]} center={start} pin onMoveEnd={setCenter} follow={false} zone={snap.zone?.polygon} label="Move the map to choose a spot" />
      <div className="card mt">
        <div className="tiny muted strong">PIN IS AT</div>
        <b>{busy ? 'Finding the address…' : place?.name}</b>
        <div className="small muted">{busy ? '' : place?.area}</div>
        {!ok && <p className="small mt" style={{ color: 'var(--danger)' }}>This spot is outside {areaName(snap)}.</p>}
      </div>
      <button className="btn mt" disabled={busy || !ok} onClick={() => onPick({ ...place, lat: center.lat, lng: center.lng })}>Confirm this spot</button>
    </Sheet>
  );
}
