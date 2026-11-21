import { useEffect, useMemo, useState } from 'react';
import { Bike, Briefcase, CarFront, ChevronRight, Clock, Gift, Home, LocateFixed, Lock, MapPin, Minus, Moon, Plus, Search, ShieldCheck, Star, UsersRound, Wallet, X } from 'lucide-react';
import { suggestFare, minRiderFare } from '@core/offers.js';
import { promoSplit } from '@core/promo.js';
import { roadKm, etaMinutes, haversineKm } from '@core/geo.js';
import { MapView } from '../MapView.jsx';
import { PlacePicker } from '../PlacePicker.jsx';
import { useDeviceZone, WaitlistCard } from '../Zone.jsx';
import { api } from '../api.js';
import { Avatar, Banner, Sheet, Tile, SectionTitle, useApp } from '../ui.jsx';
import { cx, greeting, money, trips } from '../lib.js';

export function RiderHome({ goTab }) {
  const { snap, me } = useApp();
  const home = me.savedPlaces.home;
  const work = me.savedPlaces.work;
  const recent = useMemo(() => {
    const seen = new Set([home?.name, work?.name]);
    return snap.history.map((h) => h.dropoffPlace).filter((p) => p && !seen.has(p.name) && seen.add(p.name)).slice(0, 3);
  }, [snap.history, home?.name, work?.name]);
  const [booking, setBooking] = useState(null); // { pickup?, dropoff? }
  const origin = home ?? snap.places[0];
  const nearCars = snap.nearby.filter((n) => n.vehicleType === 'car').length;
  const nearBikes = snap.nearby.filter((n) => n.vehicleType === 'bike').length;
  const device = useDeviceZone(snap.zone);
  const locked = Boolean(snap.zone) && device.status !== 'off' && device.status !== 'inside';

  // Outside the beta zone (or location off): the home stays visible, only booking waits.
  const [waitlist, setWaitlist] = useState(false);
  const book = (b) => (locked ? setWaitlist(true) : setBooking(b));
  const unsure = device.status === 'denied' || device.status === 'failed';

  return (
    <>
      <header className="topbar">
        <div className="grow">
          <div className="tiny muted strong">{new Date(snap.now).toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <h1 style={{ fontSize: 26 }}>{greeting(snap.now)}, {me.name}</h1>
        </div>
        <button className="icon-btn" aria-label="Account" onClick={() => goTab('account')}><Avatar name={me.name} id={me.id} /></button>
      </header>
      <div className="page">
        <div className="card tight" style={{ padding: 0, overflow: 'hidden' }}>
          <MapView height={190} label="Women drivers near you" zone={snap.zone?.polygon}
            points={[{ at: origin, kind: 'pickup', label: home ? 'Home' : origin.name }, ...snap.nearby.map((n) => ({ at: n.location, kind: 'car' }))]} />
          <div style={{ padding: 14 }}>
            <button className="input row" style={{ cursor: 'pointer', textAlign: 'left', fontWeight: 750, fontSize: 17, minHeight: 58 }} onClick={() => book({})}>
              <Search size={20} color="var(--brand)" /> Where to?
            </button>
            {snap.zone && <div className="tiny muted mt" style={{ paddingLeft: 4 }}>Private beta: rides inside {snap.zone.short} (the shaded area)</div>}
            {locked && device.status !== 'checking' && (
              <div className="banner warn mt"><MapPin size={18} /><div className="small grow">
                {unsure ? <>Turn on location so we can check you're at {snap.zone.short}. You need to be there to book.</> : <>You're outside {snap.zone.short}. Rides start and end inside the shaded area.</>}
                <div className="row mt" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn sm" onClick={device.recheck}><LocateFixed size={16} /> Check again</button>
                  {!unsure && <button className="btn sm quiet" onClick={() => setWaitlist(true)}>Join the waitlist</button>}
                </div>
              </div></div>
            )}
            <div className="chips mt">
              {home && <button className="chip" onClick={() => book({ pickup: work ?? snap.places[0], dropoff: home })}><Home size={16} /> Home</button>}
              {work && <button className="chip" onClick={() => book({ dropoff: work })}><Briefcase size={16} /> Work</button>}
              {recent.map((p) => (
                <button key={p.name} className="chip" onClick={() => book({ dropoff: p })}><Clock size={16} /> {p.name}</button>
              ))}
            </div>
          </div>
        </div>

        {snap.night && (me.trustedContacts.length
          ? <div className="mt"><Banner icon={<Moon size={18} />} title="Night mode is on">{me.settings.autoShare === 'off' ? 'Tip: turn on auto-share in Safety so someone always knows where you are.' : `Your trips are shared with ${me.trustedContacts.map((c) => c.name).join(', ')} automatically.`}</Banner></div>
          : <div className="mt"><Banner tone="warn" icon={<Moon size={18} />} title="Riding at night?" action={<button className="btn sm" onClick={() => goTab('safety')}>Add a trusted contact</button>}>Add someone who gets your live trip automatically.</Banner></div>)}
        {!snap.night && !me.trustedContacts.length && (
          <div className="mt"><Banner icon={<UsersRound size={18} />} title="Add a trusted contact" action={<button className="btn sm" onClick={() => goTab('safety')}>Add now</button>}>They can follow your trip live and get your SOS alerts.</Banner></div>
        )}

        <SectionTitle>Your rides</SectionTitle>
        <div className="bento">
          <Tile tone={1} label="Drivers nearby" value={nearCars + nearBikes} sub={`${nearCars} car${nearCars === 1 ? "" : "s"} · ${nearBikes} bike${nearBikes === 1 ? "" : "s"}`} icon={<CarFront size={18} />} />
          <Tile tone={2} label="Your rating" value={me.rating == null ? 'New' : Number(me.rating).toFixed(1)} sub={`${trips(me.trips)}`} icon={<Star size={18} />} />
          <Tile tone={3} label="Safety" value={me.trustedContacts.length} sub={me.trustedContacts.length === 1 ? 'trusted contact' : 'trusted contacts'} icon={<ShieldCheck size={18} />} onClick={() => goTab('safety')} />
          <Tile tone={4} label="Price promise" sub="The fare you agree is locked. Report anyone who asks for more." icon={<Lock size={18} />} />
        </div>
      </div>
      <Sheet open={waitlist} onClose={() => setWaitlist(false)} title="Not in the beta zone yet">
        <WaitlistCard zone={snap.zone} device={device} signedIn maskedPhone={me.phone} as={me.id} />
      </Sheet>
      {booking && !locked && <BookingSheet initial={{ pickup: booking.pickup ?? origin, dropoff: booking.dropoff ?? null }} onClose={() => setBooking(null)} />}
    </>
  );
}

// ------------------------------------------------------------- booking
function BookingSheet({ initial, onClose }) {
  const { snap, act } = useApp();
  const [from, setFrom] = useState(initial.pickup);
  const [to, setTo] = useState(initial.dropoff);
  const [picking, setPicking] = useState(initial.dropoff ? null : 'dropoff');
  const [vehicle, setVehicle] = useState('car');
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
      <div className="card tight route-card">
        <span className="route-dot from" />
        <button className="place-btn" onClick={() => setPicking('pickup')}><div className="lbl">Pickup</div><div className="val ellipsis">{from?.name}</div></button>
        <span className="route-line" /><span />
        <span className="route-dot to" />
        <button className="place-btn" onClick={() => setPicking('dropoff')}><div className="lbl">Drop-off</div><div className="val ellipsis">{to?.name ?? 'Choose drop-off'}</div></button>
      </div>
      {tooClose && <p className="small mt" style={{ color: 'var(--danger)' }}>Pickup and drop-off are too close. Change one of them.</p>}
      {km > 0 && <MapView height={170} className="mt" points={[{ at: from, kind: 'pickup' }, { at: to, kind: 'dropoff' }]} route={{ from, to, coords: route?.coords }} interactive={false} label="Route preview" />}

      <div className="stack-sm mt">
        {options.map((o) => (
          <button key={o.id} className={cx('doc-tile', vehicle === o.id && 'done')} aria-pressed={vehicle === o.id} onClick={() => { setVehicle(o.id); setFare(null); }}>
            <span className="icon-bubble">{o.id === 'bike' ? <Bike size={22} /> : <CarFront size={22} />}</span>
            <span className="grow">
              <b>{o.label}</b> <span className="small muted">· {o.seats === 1 ? '1 passenger' : `up to ${o.seats}`}</span><br />
              <span className="small muted">{o.count ? `${o.count} nearby · ${o.eta} min away` : 'No drivers nearby right now'}</span>
            </span>
            <span className="strong num">{km ? money(o.suggested) : ''}</span>
          </button>
        ))}
      </div>

      {km > 0 && (
        <div className="card mt">
          <div className="between"><h3>Offer your fare</h3><span className="small muted">{km} km · ~{tripMin} min{route?.source === 'osm' ? ' by road' : ''}</span></div>
          <div className="fare">
            <button className="round-btn" aria-label="Lower by 10" disabled={value - 10 < opt.min} onClick={() => setFare(value - 10)}><Minus /></button>
            <div className="amount"><small>PKR</small>{value}</div>
            <button className="round-btn" aria-label="Raise by 10" onClick={() => setFare(value + 10)}><Plus /></button>
          </div>
          <div className="meter" aria-hidden><i style={{ width: `${chance.w}%` }} /></div>
          <div className="between mt"><span className={cx('badge', chance.tone)}>{chance.t}</span><span className="tiny muted">Suggested {money(opt.suggested)}</span></div>
          <div className="chips mt">
            {[1, 1.1, 1.2].map((f) => {
              const v = Math.round((opt.suggested * f) / 10) * 10;
              return <button key={f} className="chip" aria-pressed={value === v} onClick={() => setFare(v)}>{f === 1 ? 'Suggested' : `+${Math.round((f - 1) * 100)}%`} · {v}</button>;
            })}
          </div>
          <PromoField fare={value} promo={promo} onChange={setPromo} />
          <label className="field mt"><span>Note for your driver (optional)</span>
            <input className="input" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I'm at gate 2, blue dupatta" />
          </label>
          <div className="between mt small"><span className="row" style={{ gap: 6 }}><Wallet size={16} /> {split ? `You pay ${money(split.riderPays)} cash` : 'Cash'}</span><span className="row muted" style={{ gap: 6 }}><Lock size={14} /> Fare locks when you choose a driver</span></div>
        </div>
      )}
      <button className="btn accent mt" disabled={!km || busy || !opt.count} onClick={submit}>
        {busy ? 'Sending…' : !opt.count && km ? `No ${opt.label.toLowerCase()}s nearby` : `Find a ${opt.label.toLowerCase()} · ${split ? `you pay ${money(split.riderPays)}` : money(value)}`}
      </button>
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
