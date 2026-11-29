import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Briefcase, ChevronRight, Clock, Gift, Home, Lock, MapPin, Menu, Minus, Moon, Plus, Search, UsersRound, Wallet, X } from 'lucide-react';
import { suggestFare, minRiderFare } from '@core/offers.js';
import { promoSplit } from '@core/promo.js';
import { roadKm, etaMinutes, haversineKm } from '@core/geo.js';
import { MapView } from '../MapView.jsx';
import { PlacePicker, inArea } from '../PlacePicker.jsx';
import { useHere } from '../gps.jsx';
import { useDeviceZone, WaitlistCard } from '../Zone.jsx';
import { api } from '../api.js';
import { Avatar, Sheet, useApp, useNav } from '../ui.jsx';
import { cx, greeting, money } from '../lib.js';
import { VehicleIcon, aVehicle } from '../vehicles.jsx';

export function RiderHome({ goTab }) {
  const { snap, me } = useApp();
  const nav = useNav();
  const home = me.savedPlaces.home;
  const work = me.savedPlaces.work;
  const recent = useMemo(() => {
    const seen = new Set([home?.name, work?.name]);
    return snap.history.map((h) => h.dropoffPlace).filter((p) => p && !seen.has(p.name) && seen.add(p.name)).slice(0, 3);
  }, [snap.history, home?.name, work?.name]);
  const [booking, setBooking] = useState(null); // { pickup?, dropoff? }
  // Her phone's live position: the blue dot, and the default pickup when she's inside the service area.
  const here = useHere();
  const hereIn = Boolean(here && inArea(here, snap));
  const [herePlace, setHerePlace] = useState(null);
  const hereKey = hereIn ? `${here.lat.toFixed(3)},${here.lng.toFixed(3)}` : '';
  useEffect(() => {
    if (!hereKey) return undefined;
    let live = true;
    const at = { lat: here.lat, lng: here.lng };
    api(`places/reverse?lat=${at.lat}&lng=${at.lng}`)
      .then((p) => live && setHerePlace({ ...p, ...at, name: !p?.name || p.name === 'Pinned location' ? 'My location' : p.name }))
      .catch(() => live && setHerePlace({ ...at, name: 'My location', area: '' }));
    return () => { live = false; };
  }, [hereKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const origin = (hereIn && herePlace) || home || snap.places[0];
  const device = useDeviceZone(snap.zone);
  const locked = Boolean(snap.zone) && device.status !== 'off' && device.status !== 'inside';

  // Outside the beta zone (or location off): the home stays visible, only booking waits.
  const [waitlist, setWaitlist] = useState(false);
  const book = (b) => (locked ? setWaitlist(true) : setBooking(b));
  const unsure = device.status === 'denied' || device.status === 'failed';
  const nearby = snap.nearby.length;
  // One short line, only when it matters: night sharing, or no trusted contact yet.
  const tip = !me.trustedContacts.length
    ? { icon: <UsersRound size={16} />, text: 'Add a trusted contact for SOS alerts', go: 'safety' }
    : snap.night ? { icon: <Moon size={16} />, text: me.settings.autoShare === 'off' ? 'Night: turn on auto-share in Safety' : `Night: trips shared with ${me.trustedContacts[0].name}`, go: 'safety' } : null;

  return (
    <div className="home">
      <header className="home-top">
        <button className="icon-btn" aria-label="Open menu" onClick={nav.openMenu}><Menu size={20} /></button>
        <span className="home-brand"><span className="logo-mark sm">N</span> Nisa</span>
        <button className="icon-btn" aria-label="Account" onClick={() => goTab('account')}><Avatar name={me.name} id={me.id} /></button>
      </header>
      <div className="home-hello">
        <div className="tiny muted strong">{new Date(snap.now).toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', weekday: 'long', day: 'numeric', month: 'long' })}</div>
        <h1>{greeting(snap.now)},<br /><span className="hl">{me.name}</span></h1>
      </div>

      <div className="home-map">
        <MapView height="100%" label="Women drivers near you" zone={snap.zone?.polygon}
          points={[here ? { at: here, kind: 'me', label: 'You' } : { at: origin, kind: 'pickup', label: home ? 'Home' : origin.name }, ...snap.nearby.map((n) => ({ at: n.location, kind: 'car', vehicle: n.vehicleType }))]} />
        <span className="map-chip"><span className="live-dot" /> {nearby ? `${nearby} women driving nearby` : 'No drivers online right now'}</span>
      </div>

      {locked && device.status !== 'checking' && (
        <div className="banner warn"><MapPin size={18} /><div className="small grow">
          {unsure ? <>Turn on location to check you're at {snap.zone.short}.</> : <>You're outside {snap.zone.short}.</>}{' '}
          <button className="link-btn" onClick={unsure ? device.recheck : () => setWaitlist(true)}>{unsure ? 'Check again' : 'Join the waitlist'}</button>
        </div></div>
      )}

      <button className="where" onClick={() => book({})}>
        <Search size={20} /> <span className="grow">Where to?</span>
        <span className="go"><ArrowRight size={20} /></span>
      </button>
      <div className="chips">
        {home && <button className="chip" onClick={() => book({ pickup: work ?? snap.places[0], dropoff: home })}><Home size={16} /> Home</button>}
        {work && <button className="chip" onClick={() => book({ dropoff: work })}><Briefcase size={16} /> Work</button>}
        {recent.map((p) => (
          <button key={p.name} className="chip" onClick={() => book({ dropoff: p })}><Clock size={16} /> {p.name}</button>
        ))}
      </div>

      <div className="vehicle-strip" role="list" aria-label="Ride types">
        {Object.values(snap.vehicles).map((v) => (
          <button key={v.id} role="listitem" className="vs-item" onClick={() => book({ vehicle: v.id })}>
            <VehicleIcon type={v.id} size={44} />
            <span>{v.id === 'premium' ? 'Premium' : v.label}</span>
          </button>
        ))}
      </div>

      {tip && <button className="tip" onClick={() => goTab(tip.go)}>{tip.icon}<span className="grow">{tip.text}</span><ChevronRight size={16} /></button>}

      <Sheet open={waitlist} onClose={() => setWaitlist(false)} title="Not in the beta zone yet">
        <WaitlistCard zone={snap.zone} device={device} signedIn maskedPhone={me.phone} as={me.id} />
      </Sheet>
      {booking && !locked && <BookingSheet initial={{ pickup: booking.pickup ?? origin, dropoff: booking.dropoff ?? null, vehicle: booking.vehicle }} onClose={() => setBooking(null)} />}
    </div>
  );
}

// ------------------------------------------------------------- booking
function BookingSheet({ initial, onClose }) {
  const { snap, act } = useApp();
  const [from, setFrom] = useState(initial.pickup);
  const [to, setTo] = useState(initial.dropoff);
  const [picking, setPicking] = useState(initial.dropoff ? null : 'dropoff');
  const [vehicle, setVehicle] = useState(initial.vehicle ?? 'car');
  const [extras, setExtras] = useState(false);
  const [fare, setFare] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [route, setRoute] = useState(null); // { km, min, coords, source }
  const [promo, setPromo] = useState(null); // checked by the server: { code, title, capPkr, percentOff }

  // Real road distance and time for the fare suggestion and the map.
  useEffect(() => {
    setRoute(null);
    if (!from || !to) return undefined;
    let live = true;
    api(`route?from=${from.lat},${from.lng}&to=${to.lat},${to.lng}`).then((r) => live && setRoute(r)).catch(() => {});
    return () => { live = false; };
  }, [from?.lat, from?.lng, to?.lat, to?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const tooClose = from && to && haversineKm(from, to) < 0.25;
  const km = from && to && !tooClose ? Math.round((route?.km ?? roadKm(from, to)) * 10) / 10 : 0;
  const options = Object.values(snap.vehicles).map((v) => {
    const sug = suggestFare(km || 1, v.id);
    const near = snap.nearby.filter((n) => n.vehicleType === v.id);
    const closest = near.length && from ? Math.min(...near.map((n) => haversineKm(n.location, from))) : null;
    return { ...v, suggested: sug, min: minRiderFare(sug, v.id), count: near.length, eta: closest == null ? null : etaMinutes(closest * 1.3, v.speedKmh) };
  });
  const opt = options.find((o) => o.id === vehicle);
  const value = fare ?? opt.suggested;
  const ratio = value / opt.suggested;
  const chance = ratio >= 1.1 ? { t: 'Great: drivers will answer fast', w: 100, tone: 'ok' } : ratio >= 0.95 ? { t: 'Fair price', w: 70, tone: 'ok' } : ratio >= 0.85 ? { t: 'Low: you may wait longer', w: 40, tone: 'warn' } : { t: 'Very low: few drivers will accept', w: 18, tone: 'warn' };
  const tripMin = route?.min ? Math.max(1, Math.round(route.min)) : etaMinutes(km, opt.speedKmh);

  if (picking) {
    return <PlacePicker title={picking === 'pickup' ? 'Pickup point' : 'Where to?'} near={from} exclude={picking === 'pickup' ? to : from}
      onPick={(p) => { if (picking === 'pickup') setFrom(p); else setTo(p); setPicking(null); setFare(null); }}
      onClose={() => (to ? setPicking(null) : onClose())} />;
  }

  const split = promo ? promoSplit(value, promo) : null;
  async function submit() {
    setBusy(true);
    await act('requests', { pickup: from, dropoff: to, vehicle, fare: value, note, promoCode: promo?.code ?? null },
      promo ? `Request sent · ${promo.code} applied` : 'Request sent to nearby drivers');
    setBusy(false);
  }

  return (
    <Sheet open onClose={onClose} title="Your ride">
      <div className="book">
        <div className="card tight route-card">
          <span className="route-dot from" />
          <button className="place-btn" onClick={() => setPicking('pickup')}><div className="lbl">Pickup</div><div className="val ellipsis">{from?.name}</div></button>
          <span className="route-line" /><span />
          <span className="route-dot to" />
          <button className="place-btn" onClick={() => setPicking('dropoff')}><div className="lbl">Drop-off</div><div className="val ellipsis">{to?.name ?? 'Choose drop-off'}</div></button>
        </div>
        {tooClose && <p className="small" style={{ color: 'var(--danger)' }}>Pickup and drop-off are too close. Change one of them.</p>}
        {km > 0 && <MapView height={100} points={[{ at: from, kind: 'pickup' }, { at: to, kind: 'dropoff' }]} route={{ from, to, coords: route?.coords }} interactive={false} label="Route preview" />}

        <div className="vgrid" role="radiogroup" aria-label="Ride type">
          {options.map((o) => (
            <button key={o.id} role="radio" aria-checked={vehicle === o.id} className={cx('vcell', !o.count && 'none')} onClick={() => { setVehicle(o.id); setFare(null); }}>
              <VehicleIcon type={o.id} size={40} />
              <span className="vname">{o.id === 'premium' ? 'Premium' : o.label}</span>
              <span className="vprice num">{km ? o.suggested : '—'}</span>
            </button>
          ))}
        </div>
        <div className="tiny muted center">{opt.blurb} · {opt.seats === 1 ? '1 passenger' : `up to ${opt.seats}`} · {opt.count ? `${opt.count} nearby, ${opt.eta} min away` : 'none nearby right now'}</div>

        {km > 0 && (
          <div className="card tight">
            <div className="between"><b>Your offer</b><span className="tiny muted">{km} km · ~{tripMin} min</span></div>
            <div className="fare">
              <button className="round-btn" aria-label="Lower by 10" disabled={value - 10 < opt.min} onClick={() => setFare(value - 10)}><Minus /></button>
              <div className="amount"><small>PKR</small>{value}</div>
              <button className="round-btn" aria-label="Raise by 10" onClick={() => setFare(value + 10)}><Plus /></button>
            </div>
            <div className="meter" aria-hidden><i style={{ width: `${chance.w}%` }} /></div>
            <div className="between" style={{ marginTop: 8, gap: 6 }}>
              <span className={cx('badge', chance.tone)}>{chance.t}</span>
              <div className="row" style={{ gap: 6 }}>
                {[1.1, 1.2].map((f) => {
                  const v = Math.round((opt.suggested * f) / 10) * 10;
                  return <button key={f} className="chip sm" aria-pressed={value === v} onClick={() => setFare(v)}>+{Math.round((f - 1) * 100)}%</button>;
                })}
              </div>
            </div>
            {extras ? (
              <>
                <PromoField fare={value} promo={promo} onChange={setPromo} />
                <input className="input" style={{ marginTop: 8, minHeight: 44 }} maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for her, e.g. gate 2, blue dupatta" aria-label="Note for your driver" />
              </>
            ) : (
              <button className="link-btn small" onClick={() => setExtras(true)}><Plus size={14} style={{ verticalAlign: -2 }} /> Note or promo code</button>
            )}
            <div className="between tiny muted" style={{ marginTop: 4 }}><span className="row" style={{ gap: 6 }}><Wallet size={14} /> {split ? `You pay ${money(split.riderPays)} cash` : 'Cash'}</span><span className="row" style={{ gap: 6 }}><Lock size={12} /> Fare locks when you choose</span></div>
          </div>
        )}
        <button className="btn accent" disabled={!km || busy || !opt.count} onClick={submit}>
          {busy ? 'Sending…' : !opt.count && km ? `No ${opt.label.toLowerCase()} drivers nearby` : `Find ${aVehicle(opt.id)} · ${split ? `you pay ${money(split.riderPays)}` : money(value)}`}
        </button>
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------------- promo code
/** "Have a promo code?" The server checks the code; the app only shows the result. */
function PromoField({ fare, promo, onChange }) {
  const { me } = useApp();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  async function apply(e) {
    e?.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await api('promo/check', { code, fare }, me.id);
      onChange(r); setOpen(false);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  if (promo) {
    const s = promoSplit(fare, promo);
    return (
      <div className="banner ok mt" role="status">
        <Gift size={20} color="var(--ok)" />
        <div className="grow small">
          <b>{promo.code} applied · you pay {money(s.riderPays)}</b>
          {s.riderPays === 0
            ? <>This ride is on us. Your driver still gets her full {money(fare)}.</>
            : <>We cover {money(s.covered)} (up to {money(promo.capPkr)} per ride). Pay {money(s.riderPays)} in cash.</>}
        </div>
        <button className="icon-btn" style={{ width: 36, height: 36, flexBasis: 36 }} aria-label="Remove promo code" onClick={() => onChange(null)}><X size={16} /></button>
      </div>
    );
  }
  if (!open) return <button className="link-btn mt" onClick={() => setOpen(true)}><Gift size={15} style={{ verticalAlign: -2 }} /> Have a promo code?</button>;
  return (
    <form className="mt" onSubmit={apply}>
      <label className="field"><span>Promo code</span>
        <div className="row" style={{ gap: 8 }}>
          <input className="input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. SAFE-LAUNCH" autoCapitalize="characters" autoComplete="off" autoFocus aria-invalid={Boolean(error)} style={{ letterSpacing: '.06em', fontWeight: 700 }} />
          <button className="btn sm" style={{ minHeight: 52 }} disabled={busy || code.trim().length < 3}>{busy ? 'Checking…' : 'Apply'}</button>
        </div>
      </label>
      {error && <p className="small mt" style={{ color: 'var(--danger)' }} role="alert">{error}</p>}
    </form>
  );
}
