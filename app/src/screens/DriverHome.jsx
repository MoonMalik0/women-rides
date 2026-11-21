import { useState } from 'react';
import { BadgeCheck, CheckCircle2, Clock, Gauge, MapPin, Moon, Percent, Plus, Power, Route, Star, StickyNote, Users, Wallet } from 'lucide-react';
import { maxCounterFare } from '@core/offers.js';
import { MapView } from '../MapView.jsx';
import { LIVE } from '../api.js';
import { currentPosition } from '../gps.jsx';
import { Mascot } from '../Mascot.jsx';
import { VehicleIcon, aVehicle } from '../vehicles.jsx';
import { Avatar, Banner, EmptyState, Rating, SectionTitle, Segmented, Sheet, Tile, useApp } from '../ui.jsx';
import { dayName, greeting, mmss, money, relDay, time, trips, useCountdown } from '../lib.js';

export function DriverHome({ goTab }) {
  const { snap, me, act } = useApp();
  const d = snap.driver;
  const [setup, setSetup] = useState(false);
  const until = me.driver.prefs.onlineUntil;
  return (
    <>
      <header className="topbar">
        <div className="grow">
          <div className="tiny muted strong row" style={{ gap: 6 }}><VehicleIcon type={me.driver.vehicleType} size={22} /> {me.driver.colour} {me.driver.vehicle}{me.driver.plate && <> · <span className="plate" style={{ fontSize: 11, padding: '1px 6px' }}>{me.driver.plate}</span></>}</div>
          <h1 style={{ fontSize: 26 }}>{greeting(snap.now)}, {me.name}</h1>
        </div>
        <button className="icon-btn" aria-label="Account" onClick={() => goTab('account')}><Avatar name={me.name} id={me.id} /></button>
      </header>
      <div className="page">
        {me.wallet?.blocked && <div className="mb"><Banner tone="danger" icon={<Wallet size={18} />} title="Top up to take rides">{me.wallet.blocked} <button className="link-btn" onClick={() => goTab('earnings')}>Top up</button></Banner></div>}
        {d.online ? (
          <section className="hero">
            <div className="hero-card ok">
              <div className="glow" />
              <div style={{ position: 'relative' }}>
                <div className="eyebrow">You're online</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{d.requests.length ? `${d.requests.length} request${d.requests.length > 1 ? 's' : ''} near you` : 'Looking for riders…'}</div>
                <div style={{ marginTop: 8, fontSize: 14, opacity: 0.92 }}>{until ? `Going offline at ${time(until)}` : 'No end time set'} · within {me.driver.prefs.maxPickupKm} km</div>
                <button className="btn white sm" style={{ marginTop: 14 }} onClick={() => act('driver/online', { online: false }, 'You are offline')}><Power size={16} /> Go offline</button>
              </div>
            </div>
            <Mascot pose="happy" size={128} />
          </section>
        ) : (
          <section className="hero">
            <div className={`hero-card ${snap.night ? 'night' : ''}`}>
              <div className="glow" />
              <div style={{ position: 'relative' }}>
                <div className="eyebrow">You're offline</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>Ready to earn?</div>
                <div style={{ marginTop: 8, fontSize: 14, opacity: 0.92 }}>You choose which rides to take and when to stop.</div>
                <button className="btn white sm" style={{ marginTop: 14 }} onClick={() => setSetup(true)}><Power size={16} /> Go online</button>
              </div>
            </div>
            <Mascot pose={snap.night ? 'sleepy' : 'hero'} size={128} />
          </section>
        )}

        <div className="bento">
          <Tile tone={3} label="Today" value={money(d.earnings.todayCash)} sub={`${trips(d.earnings.todayTrips)} · cash`} icon={<Wallet size={18} />} onClick={() => goTab('earnings')} />
          <Tile tone={1} label="Rating" value={me.rating == null ? 'New' : Number(me.rating).toFixed(1)} sub={`${trips(me.trips)}`} icon={<Star size={18} />} />
        </div>

        {(d.location || snap.zone?.polygon) && (
          <div className="card tight mt" style={{ padding: 0, overflow: 'hidden' }}>
            <MapView height={170} zone={snap.zone?.polygon} label={d.online ? 'You and the ride requests near you' : 'Where you can take rides'}
              points={[
                ...(d.location ? [{ at: d.location, kind: 'driver', label: 'You', vehicle: me.driver.vehicleType }] : []),
                ...(d.online ? d.requests.slice(0, 8).map((r) => ({ at: r.pickup, kind: 'pickup', key: `req-${r.id}`, label: r.rider?.name })) : []),
              ]} />
            <div className="tiny muted" style={{ padding: '8px 14px 10px' }}>
              {d.online ? (d.requests.length ? `${d.requests.length} pickup${d.requests.length > 1 ? 's' : ''} on the map · ` : '') : ''}
              {snap.zone ? `Rides start and end inside ${snap.zone.short} (the shaded area)` : 'Your area'}
            </div>
          </div>
        )}
        {d.online && (
          <>
            <SectionTitle>Ride requests</SectionTitle>
            {d.requests.length === 0
              ? <div className="card"><EmptyState title="No requests right now">Stay online. We'll show a notification the moment a rider nearby asks for {aVehicle(me.driver.vehicleType)}.</EmptyState></div>
              : <div className="stack">{d.requests.map((r) => <RequestCard key={r.id} r={r} />)}</div>}
          </>
        )}
        {!d.online && (
          <>
            <SectionTitle>Before you start</SectionTitle>
            <div className="list">
              <div className="list-item"><span className="icon-bubble ok"><BadgeCheck size={18} /></span><span className="grow"><b>Every rider is ID-verified</b><br /><span className="small muted">Same CNIC and selfie check as you</span></span></div>
              <div className="list-item"><span className="icon-bubble"><Users size={18} /></span><span className="grow"><b>Trusted contacts: {me.trustedContacts.length}</b><br /><span className="small muted">They get your SOS alerts</span></span></div>
              <div className="list-item"><span className="icon-bubble warn"><Percent size={18} /></span><span className="grow"><b>0% commission during the pilot</b><br /><span className="small muted">You keep every rupee</span></span></div>
            </div>
          </>
        )}
      </div>
      <GoOnlineSheet open={setup} onClose={() => setSetup(false)} />
    </>
  );
}

function GoOnlineSheet({ open, onClose }) {
  const { snap, me, act, toast } = useApp();
  const [km, setKm] = useState(me.driver.prefs.maxPickupKm ?? 5);
  const [hours, setHours] = useState('none');
  const now = snap.now;
  const options = [
    { value: 'none', label: 'No limit' },
    { value: '1', label: '1 hour' },
    { value: '3', label: '3 hours' },
    { value: 'eight', label: 'Until 8 pm' },
  ];
  function untilTs() {
    if (hours === 'none') return null;
    if (hours === 'eight') {
      const d = new Date(now + 5 * 3_600_000); // Pakistan time
      d.setUTCHours(20, 0, 0, 0);
      let ts = d.getTime() - 5 * 3_600_000;
      if (ts <= now) ts += 86_400_000;
      return ts;
    }
    return now + Number(hours) * 3_600_000;
  }
  async function go() {
    let location;
    if (LIVE) {
      try { location = await currentPosition(); } catch (e) { toast(e.message, 'error'); return; }
    }
    await act('settings', { driverPrefs: { maxPickupKm: km, onlineUntil: untilTs() } });
    const r = await act('driver/online', { online: true, location }, LIVE ? "You're online. Keep the app open so riders can find you." : "You're online. Requests will appear here.");
    if (r !== null) onClose();
  }
  return (
    <Sheet open={open} onClose={onClose} title="Go online">
      <div className="stack">
        {snap.night && <Banner tone="warn" icon={<Moon size={18} />} title="It's night">Consider a shorter pickup distance and an end time. Your trusted contacts get your SOS alerts.</Banner>}
        <div className="field"><span>How far will you go for a pickup?</span>
          <Segmented label="Pickup distance" value={km} onChange={setKm} options={[2, 3, 5].map((v) => ({ value: v, label: `${v} km` }))} />
        </div>
        <div className="field"><span>Go offline automatically</span>
          <div className="chips">{options.map((o) => <button key={o.value} className="chip" aria-pressed={hours === o.value} onClick={() => setHours(o.value)}>{o.label}</button>)}</div>
        </div>
        <button className="btn ok" onClick={go}><Power size={18} /> Go online</button>
      </div>
    </Sheet>
  );
}

function RequestCard({ r }) {
  const { act, skew } = useApp();
  const [custom, setCustom] = useState('');
  const [open, setOpen] = useState(false);
  const mine = r.myOffer;
  const offerLeft = useCountdown(mine?.status === 'pending' ? mine.expiresAt : null, skew);
  const pending = mine?.status === 'pending' && offerLeft > 0;
  const max = maxCounterFare(r.suggestedFare);
  const counters = [1.1, 1.2].map((f) => Math.min(max, Math.round((r.fare * f) / 10) * 10)).filter((v, i, a) => v > r.fare && a.indexOf(v) === i);
  const lowOffer = r.fare < r.suggestedFare * 0.9;
  return (
    <div className="card">
      <div className="row">
        <Avatar name={r.rider.name} id={r.rider.id} verified={r.rider.verified} />
        <div className="grow">
          <div className="row" style={{ gap: 6 }}><b>{r.rider.name}</b><BadgeCheck size={15} color="var(--ok)" aria-label="ID verified" /></div>
          <div className="small"><Rating value={r.rider.rating} count={r.rider.trips} /></div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="price">{money(r.fare)}</div>
          {lowOffer ? <span className="badge warn">Below suggested</span> : <span className="tiny muted">suggested {r.suggestedFare}</span>}
          {r.promo && <div><span className="badge ok" style={{ marginTop: 4 }} title="The rider's part is paid to you by Nisa">Launch ride · full fare to you</span></div>}
        </div>
      </div>
      <MapView height={110} className="mt" points={[{ at: r.pickup, kind: 'pickup' }, { at: r.dropoff, kind: 'dropoff' }]} route={{ from: r.pickup, to: r.dropoff, coords: r.path }} interactive={false} label="Request route" />
      <div className="route-card mt">
        <span className="route-dot from" /><div className="small"><b>{r.pickup.name}</b> <span className="muted">· {r.pickupKm} km away ({r.etaMin} min)</span></div>
        <span className="route-line" /><span />
        <span className="route-dot to" /><div className="small"><b>{r.dropoff.name}</b> <span className="muted">· trip {r.distanceKm} km, ~{r.tripMin} min</span></div>
      </div>
      {r.note && <div className="banner mt" style={{ padding: 10 }}><StickyNote size={16} /><span className="small">{r.note}</span></div>}
      {r.offerCount > 0 && !pending && <p className="tiny muted mt">{r.offerCount} driver{r.offerCount > 1 ? 's have' : ' has'} already answered</p>}

      {pending ? (
        <div className="card soft mt">
          <div className="between"><div><b>You offered {money(mine.price)}</b><div className="small muted">Waiting for {r.rider.name} to choose · {mmss(offerLeft)}</div></div>
            <button className="btn ghost sm" onClick={() => act(`requests/${r.id}/offers/${mine.id}/withdraw`, {}, 'Offer withdrawn')}>Withdraw</button></div>
          <div className="timer-bar"><i style={{ width: `${(offerLeft / 60) * 100}%` }} /></div>
        </div>
      ) : (
        <div className="stack-sm mt">
          {mine && mine.status !== 'pending' && <p className="tiny muted">Your last offer ({money(mine.price)}) {mine.status === 'superseded' ? 'is below her new fare' : mine.status}. You can offer again.</p>}
          <button className="btn" onClick={() => act(`requests/${r.id}/offers`, { price: r.fare }, `Offer sent: ${money(r.fare)}`)}>Accept for {money(r.fare)}</button>
          <div className="row" style={{ gap: 8 }}>
            {counters.map((c) => <button key={c} className="btn ghost sm grow" onClick={() => act(`requests/${r.id}/offers`, { price: c }, `Counter-offer sent: ${money(c)}`)}>Offer {c}</button>)}
            <button className="btn quiet sm" onClick={() => setOpen((v) => !v)}>Other</button>
          </div>
          {open && (
            <form className="row" onSubmit={(e) => { e.preventDefault(); act(`requests/${r.id}/offers`, { price: Number(custom) }, `Counter-offer sent: ${money(custom)}`).then((x) => x && setCustom('')); }}>
              <input className="input" inputMode="numeric" placeholder={`${r.fare + 10} to ${max}`} value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ''))} aria-label="Your price" />
              <button className="btn auto" disabled={!custom}>Send</button>
            </form>
          )}
          <p className="tiny muted">Once she chooses you, the fare is locked. Please don't ask for more at pickup.</p>
        </div>
      )}
    </div>
  );
}

/** Prepaid balance (inDrive-style): top up by EasyPaisa; commission comes off each ride. */
function WalletCard({ w }) {
  const [open, setOpen] = useState(false);
  const day = (t) => new Date(t).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const label = { topup: 'Top-up', commission: 'Commission', adjust: 'From Nisa' };
  return (
    <>
      <SectionTitle>Balance</SectionTitle>
      <div className="card">
        <div className="between"><div><div className="tiny muted strong">Your balance</div><div className="num" style={{ fontSize: 30, fontWeight: 900, color: w.blocked ? 'var(--danger)' : undefined }}>{money(w.balance)}</div></div>
          <button className="btn sm" onClick={() => setOpen(true)}><Plus size={16} /> Top up</button></div>
        {w.blocked
          ? <Banner tone="danger" icon={<Wallet size={18} />} title="Top up to take rides">{w.blocked}</Banner>
          : <p className="tiny muted">{w.percent}% of each ride's fare is taken from your balance when the ride ends. Keep at least {money(w.minBalance)} to take rides.</p>}
        {w.pending.map((x) => <div key={x.id} className="between small mt"><span className="muted">Top-up waiting for confirmation · TID {x.tid}</span><b className="num">{money(x.amount)}</b></div>)}
        {w.ledger.length > 0 && (
          <div className="mt">
            {w.ledger.slice(0, 8).map((x) => (
              <div key={x.id} className="between small" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>
                <span><b>{label[x.kind] ?? x.kind}</b> <span className="muted tiny">{day(x.at)}{x.note ? ` · ${x.note}` : ''}</span></span>
                <span className="num" style={{ color: x.amount > 0 ? 'var(--ok)' : undefined }}>{x.amount > 0 ? '+' : ''}{money(x.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <TopUpSheet open={open} onClose={() => setOpen(false)} w={w} />
    </>
  );
}

const localPk = (n) => String(n ?? '').replace(/^\+92(\d{3})(\d{7})$/, '0$1 $2');

function TopUpSheet({ open, onClose, w }) {
  const { act } = useApp();
  const [amount, setAmount] = useState('500');
  const [tid, setTid] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = Number(amount);
  const ok = n >= w.minTopup && n <= w.maxTopup && tid.replace(/\D/g, '').length >= 8;
  async function send() {
    setBusy(true);
    const r = await act('wallet/topup', { amount: n, tid }, 'Sent. Your balance updates as soon as we confirm it.');
    setBusy(false);
    if (r) { setTid(''); onClose(); }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Top up your balance">
      <div className="stack">
        <div className="card soft">
          <div className="small muted">1. In your EasyPaisa app, send money to</div>
          <div className="between" style={{ alignItems: 'center' }}>
            <div style={{ fontSize: 24, fontWeight: 900, letterSpacing: '.04em' }}>{w.collectNumber ? localPk(w.collectNumber) : '—'}</div>
            {w.collectNumber && <button className="btn sm quiet" onClick={async () => { try { await navigator.clipboard.writeText(localPk(w.collectNumber).replace(' ', '')); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* blocked */ } }}>{copied ? 'Copied' : 'Copy'}</button>}
          </div>
          <div className="tiny muted">Nisa · EasyPaisa mobile account</div>
        </div>
        <div className="field"><span>2. Amount you sent (PKR)</span>
          <div className="chips">{[200, 500, 1000, 2000].map((v) => <button key={v} className="chip" aria-pressed={amount === String(v)} onClick={() => setAmount(String(v))}>{v}</button>)}</div>
          <input className="input mt" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 5))} />
        </div>
        <label className="field"><span>3. Transaction ID (TID) from the EasyPaisa receipt</span>
          <input className="input" inputMode="numeric" placeholder="e.g. 39012345678" value={tid} onChange={(e) => setTid(e.target.value.replace(/\D/g, '').slice(0, 14))} style={{ fontWeight: 800, letterSpacing: '.06em' }} />
        </label>
        <button className="btn" disabled={busy || !ok} onClick={send}>{busy ? 'Sending…' : `I've sent ${n ? money(n) : ''}`}</button>
        <p className="tiny muted center">We check every payment by hand, usually within a few hours. Only send money to the number above.</p>
      </div>
    </Sheet>
  );
}

export function Earnings() {
  const { snap, me } = useApp();
  const e = snap.driver.earnings;
  const maxDay = Math.max(1, ...e.byDay.map((x) => x.cash));
  const done = snap.history.filter((h) => h.status === 'completed');
  return (
    <>
      <header className="topbar"><div className="title grow">Earnings</div></header>
      <div className="page">
        <section className="hero" style={{ marginTop: 26 }}>
          <div className="hero-card">
            <div className="glow" />
            <div style={{ position: 'relative' }}>
              <div className="eyebrow">Last 7 days</div>
              <div className="big num">{money(e.weekCash)}</div>
              <div style={{ marginTop: 8, fontSize: 14, opacity: 0.92 }}>{trips(e.weekTrips)} · all cash · {e.commission}% commission</div>
            </div>
          </div>
        </section>
        <div className="card">
          <div className="row" style={{ alignItems: 'flex-end', height: 120, gap: 8 }} role="img" aria-label="Cash per day for the last 7 days">
            {e.byDay.map((x) => (
              <div key={x.from} className="grow center" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' }}>
                <div className="tiny strong num">{x.cash ? x.cash : ''}</div>
                <div style={{ height: `${(x.cash / maxDay) * 80}%`, minHeight: 4, borderRadius: 8, background: x.cash ? 'linear-gradient(180deg, var(--brand-2), var(--brand))' : 'var(--line)' }} />
                <div className="tiny muted" style={{ marginTop: 4 }}>{dayName(x.from)}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="bento mt">
          <Tile tone={3} label="Today" value={money(e.todayCash)} sub={`${trips(e.todayTrips)}`} icon={<Wallet size={18} />} />
          <Tile tone={1} label="Rides kept" value={`${me.reliability}%`} sub="Riders see this" icon={<CheckCircle2 size={18} />} />
          <Tile tone={2} label="Rating" value={me.rating == null ? 'New' : Number(me.rating).toFixed(1)} sub={`${trips(me.trips)}`} icon={<Star size={18} />} />
          <Tile tone={4} label="Commission" value={`${e.commission}%`} sub={e.commission ? 'of each ride, from your balance' : 'Free for now'} icon={<Gauge size={18} />} />
        </div>
        {me.wallet && (me.wallet.percent > 0 || me.wallet.balance !== 0 || me.wallet.ledger.length > 0 || me.wallet.pending.length > 0) && <WalletCard w={me.wallet} />}
        <SectionTitle>Trips</SectionTitle>
        {done.length === 0 ? <div className="card"><EmptyState title="No trips yet">Your completed trips and cash will show here.</EmptyState></div> : (
          <div className="list">
            {done.map((h) => (
              <div key={h.id} className="list-item">
                <span className="icon-bubble"><Route size={18} /></span>
                <span className="grow"><b>{h.pickup} → {h.dropoff}</b><br /><span className="small muted">{relDay(h.at, snap.now)} · {time(h.at)} · {h.other?.name}</span></span>
                <span style={{ textAlign: 'right' }}><b className="num">{money(h.fare)}</b>{h.promo && <span className="tiny muted" style={{ display: 'block' }}>{money(h.promo.covered)} {h.promo.paid ? 'paid by EasyPaisa' : 'coming tonight'}</span>}</span>
              </div>
            ))}
          </div>
        )}
        <p className="tiny muted center mt"><Clock size={11} /> Rides kept = trips completed ÷ trips accepted. Cancelling with "Rider not at pickup" after the free wait doesn't count against you. <MapPin size={11} /></p>
      </div>
    </>
  );
}
