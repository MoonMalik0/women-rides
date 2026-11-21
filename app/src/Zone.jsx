// Private beta: riders whose phone is outside the launch zone don't see the ride
// screen; they get the waitlist instead. The server also refuses rides outside the
// zone, so this is about a good first impression, not the only check.
import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, LocateFixed, MapPin, Share2, Sparkles, Users } from 'lucide-react';
import { insideZone } from '@core/zone.js';
import { api } from './api.js';
import { locationNotice } from './gps.jsx';
import { Mascot } from './Mascot.jsx';

const SECTORS = ['Johar Town', 'Gulberg', 'DHA', 'Model Town', 'Bahria Town', 'Wapda Town', 'Township', 'Iqbal Town'];

function locate() {
  return locationNotice().then((ok) => (!ok ? Promise.reject(new Error('denied')) : new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('unavailable'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1 ? 'denied' : 'failed')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  })));
}

/**
 * Where is this phone, compared with the zone?
 * 'off' (no beta zone, or the safety team switched the phone check off for testing),
 * 'checking', 'inside', 'outside', 'denied' (no permission) or 'failed'.
 */
export function useDeviceZone(zone) {
  const active = Boolean(zone?.polygon && zone.deviceCheck);
  const [state, setState] = useState({ status: active ? 'checking' : 'off', at: null });
  const check = useCallback(async () => {
    if (!active) { setState({ status: 'off', at: null }); return; }
    setState((s) => ({ ...s, status: 'checking' }));
    try {
      const at = await locate();
      setState({ status: insideZone(at, zone.polygon) ? 'inside' : 'outside', at });
    } catch (e) {
      setState({ status: e.message === 'denied' ? 'denied' : 'failed', at: null });
    }
  }, [active, zone?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { check(); }, [check]);
  return { ...state, recheck: check };
}

/** Shown instead of the ride screen when the phone is outside the beta zone (or we can't tell). */
export function WaitlistCard({ zone, device, signedIn = false, maskedPhone = null, as = null }) {
  const [sector, setSector] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [copied, setCopied] = useState(false);
  const unsure = device.status === 'denied' || device.status === 'failed';

  async function join(e) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await api('waitlist', { sector, phone: signedIn ? undefined : phone || undefined, location: device.at ?? undefined }, as ?? undefined);
      setDone(r);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  const invite = done && `I just joined the waitlist for Nisa: rides by ID-verified women drivers, only for women. They open the sectors with the most sign-ups first, so join for ${done.sector} too!`;
  async function share() {
    try {
      if (navigator.share) { await navigator.share({ title: 'Nisa', text: invite }); return; }
      await navigator.clipboard.writeText(invite);
      setCopied(true); setTimeout(() => setCopied(false), 2500);
    } catch { /* user closed the share sheet */ }
  }

  if (device.status === 'checking') {
    return (
      <div className="card center" style={{ padding: 28 }}>
        <div className="pulse"><LocateFixed size={34} /></div>
        <h3 className="mt">Checking where you are…</h3>
        <p className="small muted mt">We're in a private beta at {zone.name}.</p>
      </div>
    );
  }

  if (done) {
    return (
      <div className="card center" style={{ padding: 24 }}>
        <Mascot pose="happy" size={110} />
        <h2 className="mt">You're on the list!</h2>
        <p className="muted mt">You're <b>#{done.position}</b> in {done.sector}.{' '}
          {done.inSector > 1 ? <><b>{done.inSector} women</b> there are waiting.</> : 'You are the first one there!'}</p>
        <div className="banner mt" style={{ textAlign: 'left' }}><Users size={18} /><div className="small">We open the sectors with the most sign-ups first. Invite friends from {done.sector} to bring us there sooner.</div></div>
        <button className="btn accent mt" onClick={share}>{copied ? <><Check size={18} /> Invite copied</> : <>{navigator.share ? <Share2 size={18} /> : <Copy size={18} />} Invite friends</>}</button>
        {done.notify && <p className="tiny muted mt">We'll send an SMS when we open in your sector. No other messages.</p>}
      </div>
    );
  }

  return (
    <form className="card" onSubmit={join}>
      <div className="row" style={{ gap: 8 }}><span className="badge accent"><Sparkles size={12} /> Private beta</span>{unsure ? <span className="badge warn">Location off</span> : <span className="badge">Outside the beta zone</span>}</div>
      <h2 style={{ marginTop: 10 }}>We're not in your area yet</h2>
      <p className="muted mt">We are currently operating a private beta in <b>{zone.name}</b>. Enter your sector to join the waitlist.</p>
      {unsure && (
        <div className="banner warn mt"><MapPin size={18} /><div className="small grow">
          {device.status === 'denied' ? 'Location permission is off, so we can’t tell if you’re on campus.' : 'We couldn’t find your location.'} If you are at {zone.short}, turn location on and check again.
          <div><button type="button" className="btn sm mt" onClick={device.recheck}><LocateFixed size={16} /> Check again</button></div>
        </div></div>
      )}
      <label className="field mt"><span>Your sector or area</span>
        <input className="input" value={sector} onChange={(e) => setSector(e.target.value)} placeholder="e.g. Johar Town" maxLength={60} autoComplete="address-level3" aria-invalid={Boolean(error)} />
      </label>
      <div className="chips mt" aria-label="Popular sectors">
        {SECTORS.map((s) => <button type="button" key={s} className="chip" aria-pressed={sector === s} onClick={() => setSector(s)}>{s}</button>)}
      </div>
      {signedIn
        ? <p className="tiny muted mt">We'll SMS {maskedPhone} when we open in your sector.</p>
        : (
          <label className="field mt"><span>Mobile number (optional, to tell you when we open)</span>
            <input className="input" inputMode="tel" autoComplete="tel" placeholder="0300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
        )}
      {error && <p className="small mt" style={{ color: 'var(--danger)' }} role="alert">{error}</p>}
      <button className="btn mt" disabled={busy || sector.trim().length < 2}>{busy ? 'Joining…' : 'Join the waitlist'}</button>
      {!unsure && <button type="button" className="link-btn mt" style={{ width: '100%' }} onClick={device.recheck}>I'm at {zone.short} now · check again</button>}
    </form>
  );
}
