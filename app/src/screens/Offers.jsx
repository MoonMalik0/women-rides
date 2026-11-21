import { useState } from 'react';
import { BadgeCheck, Clock, Lock, Search, TrendingUp, X } from 'lucide-react';
import { rankOffers } from '@core/offers.js';
import { promoSplit } from '@core/promo.js';
import { MapView } from '../MapView.jsx';
import { VehicleIcon, vehicleLabel } from '../vehicles.jsx';
import { Avatar, Confirm, Rating, useApp } from '../ui.jsx';
import { cx, mmss, money, useCountdown } from '../lib.js';

export function Offers() {
  const { snap, act, skew } = useApp();
  const r = snap.request;
  const [sort, setSort] = useState('best');
  const [picked, setPicked] = useState(null);
  const [cancelAsk, setCancelAsk] = useState(false);
  const left = useCountdown(r.expiresAt, skew);
  const now = Date.now() + skew;
  const offers = rankOffers(r.offers, sort, now);
  const waitedS = Math.floor((now - r.createdAt) / 1000);

  return (
    <div className="shell no-nav">
      <MapView height={170} className="full" points={[{ at: r.pickup, kind: 'pickup', label: r.pickup.name }, { at: r.dropoff, kind: 'dropoff', label: r.dropoff.name }]} route={{ from: r.pickup, to: r.dropoff, coords: r.path }} label="Your route" />
      <div className="page">
        <div className="card" style={{ marginTop: -36, position: 'relative' }}>
          <div className="between">
            <div>
              <div className="tiny muted strong row" style={{ gap: 6 }}><VehicleIcon type={r.vehicle} size={22} /> {vehicleLabel(r.vehicle)} · {r.distanceKm} km · cash</div>
              <div className="row" style={{ gap: 8, marginTop: 2 }}><span className="price" style={{ fontSize: 28 }}>{money(r.fare)}</span><span className="small muted">your offer</span></div>
              {r.promo && <span className="badge ok" style={{ marginTop: 4 }}>{r.promo.code} · we cover up to {money(r.promo.capPkr)}</span>}
            </div>
            <span className="badge"><Clock size={12} /> {mmss(left)}</span>
          </div>
          <div className="small mt"><b>{r.pickup.name}</b> → <b>{r.dropoff.name}</b></div>
          <div className="row mt" style={{ gap: 8 }}>
            <span className="small muted grow">Raise your offer:</span>
            {[10, 20, 50].map((d) => <button key={d} className="chip" onClick={() => act(`requests/${r.id}/raise`, { fare: r.fare + d }, `Offer raised to ${money(r.fare + d)}`)}>+{d}</button>)}
          </div>
        </div>

        <div className="section-title"><h2>{offers.length ? `${offers.length} driver${offers.length > 1 ? 's' : ''} answered` : 'Finding drivers'}</h2></div>
        {offers.length > 1 && (
          <div className="chips mb" role="group" aria-label="Sort offers">
            {[['best', 'Best match'], ['price', 'Cheapest'], ['eta', 'Closest'], ['rating', 'Top rated']].map(([k, l]) => (
              <button key={k} className="chip" aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>
            ))}
          </div>
        )}

        {offers.length === 0 ? (
          <div className="center card">
            <div className="pulse"><Search size={34} /></div>
            <h3>Asking women drivers near you…</h3>
            <p className="small muted" style={{ marginTop: 4 }}>Offers appear here. You choose who you ride with.</p>
            {waitedS > 25 && (
              <div className="banner warn mt" style={{ textAlign: 'left' }}>
                <TrendingUp size={20} />
                <div className="small grow">No answers yet. Drivers answer faster when the offer is close to the suggested {money(r.suggestedFare)}.</div>
              </div>
            )}
          </div>
        ) : (
          <div className="stack">
            {offers.map((o, i) => <OfferCard key={o.id} o={o} best={sort === 'best' && i === 0 && offers.length > 1} why={sort === 'best' && i === 0 ? bestReason(o, offers) : null} riderFare={r.fare} promo={r.promo} now={now} onChoose={() => setPicked(o)} />)}
          </div>
        )}
        <button className="btn quiet mt-lg" onClick={() => setCancelAsk(true)}><X size={18} /> Cancel request</button>
      </div>

      <Confirm open={Boolean(picked)} title={picked ? `Ride with ${picked.driverName}?` : ''} confirm={picked ? `Confirm · ${money(picked.price)}` : ''} cancel="Back"
        onClose={() => setPicked(null)} onConfirm={() => { act(`requests/${r.id}/choose`, { offerId: picked.id }); setPicked(null); }}>
        {picked && (
          <div className="stack-sm" style={{ color: 'var(--ink)' }}>
            <div className="row"><Avatar name={picked.driverName} id={picked.driverId} verified /><div><b>{picked.driverName}</b><br /><span className="small muted">{picked.colour} {picked.vehicle} · {picked.etaMin} min away</span></div></div>
            <div className="banner"><Lock size={18} /><div className="small"><b>{money(picked.price)} is locked.</b> Nobody can ask you for more. {r.promo
              ? <>With {r.promo.code} you pay <b>{money(promoSplit(picked.price, r.promo).riderPays)}</b> in cash at the end.</>
              : 'Pay cash at the end.'}</div></div>
          </div>
        )}
      </Confirm>
      <Confirm open={cancelAsk} title="Cancel this request?" confirm="Yes, cancel" cancel="Keep looking" tone="danger"
        onClose={() => setCancelAsk(false)} onConfirm={() => { act(`requests/${r.id}/cancel`, {}, 'Request cancelled'); setCancelAsk(false); }}>
        Drivers who already answered will be told. No charge.
      </Confirm>
    </div>
  );
}

/** Why the "Best match" is on top, in plain words (it isn't always the cheapest). */
function bestReason(o, all) {
  const others = all.filter((x) => x.id !== o.id);
  if (!others.length) return null;
  const why = [];
  if (others.every((x) => (o.rating ?? 0) > (x.rating ?? 0))) why.push(`highest rated (${Number(o.rating).toFixed(1)})`);
  if (others.every((x) => o.etaMin < x.etaMin)) why.push('closest');
  if (others.every((x) => (o.reliability ?? 0) > (x.reliability ?? 0))) why.push(`most reliable (${o.reliability}%)`);
  if (others.every((x) => o.price <= x.price)) why.unshift('lowest price');
  const cheapest = Math.min(...others.map((x) => x.price));
  const extra = o.price > cheapest ? ` · ${money(o.price - cheapest)} more than the cheapest` : '';
  const text = why.length ? why.slice(0, 2).join(', ') : 'best mix of price, distance and rating';
  return text[0].toUpperCase() + text.slice(1) + extra;
}

function OfferCard({ o, best, why, riderFare, promo, now, onChoose }) {
  const left = Math.max(0, o.expiresAt - now);
  const pct = Math.min(100, (left / 60000) * 100);
  return (
    <div className="card" style={{ position: 'relative', ...(best ? { boxShadow: 'var(--shadow-soft), inset 0 0 0 2px var(--brand)' } : {}) }}>
      {best && <span className="sticker" style={{ position: 'absolute', marginTop: -26, marginLeft: -4 }}>Best match</span>}
      {best && why && <p className="small strong" style={{ color: 'var(--brand-text)', margin: '2px 0 10px' }}>{why}</p>}
      <div className="offer-card">
        <Avatar name={o.driverName} id={o.driverId} verified />
        <div style={{ minWidth: 0 }}>
          <div className="row" style={{ gap: 6 }}><b>{o.driverName}</b><BadgeCheck size={15} color="var(--ok)" aria-label="ID verified" /></div>
          <div className="small"><Rating value={o.rating} count={o.trips} /></div>
          <div className="small muted">{o.colour} {o.vehicle} · <b style={{ color: 'var(--ink)' }}>{o.etaMin} min</b> away</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="price">{money(o.price)}</div>
          <span className={cx('badge', o.kind === 'accept' ? 'ok' : 'accent')}>{o.kind === 'accept' ? 'Your price' : `+${o.price - riderFare}`}</span>
          {promo && <div className="tiny strong" style={{ color: 'var(--ok)', marginTop: 4 }}>You pay {money(promoSplit(o.price, promo).riderPays)}</div>}
        </div>
      </div>
      <div className="between mt">
        <span className="tiny muted">{o.reliability}% rides completed</span>
        <button className="btn sm" onClick={onChoose}>Choose {o.driverName}</button>
      </div>
      <div className="timer-bar" aria-label={`Offer expires in ${Math.ceil(left / 1000)} seconds`}><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
