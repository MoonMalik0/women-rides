// Public live-trip page for trusted contacts (opened from the SMS link). No app, no sign-in.
import { BadgeCheck, CheckCircle2, Phone, ShieldAlert } from 'lucide-react';
import { useLive } from '../api.js';
import { MapView } from '../MapView.jsx';
import { Mascot } from '../Mascot.jsx';
import { time } from '../lib.js';

const TEXT = {
  driver_on_way: 'Driver is on the way to pick her up',
  driver_arrived: 'Driver has arrived at the pickup',
  in_progress: 'On the trip now',
  completed: 'Arrived safely',
  cancelled: 'Trip was cancelled',
};

export function Track({ token }) {
  const { data: v, error } = useLive(`track/${encodeURIComponent(token)}`);
  if (error) return <div className="shell no-nav page center" style={{ paddingTop: 80 }}><Mascot pose="worried" size={110} /><h2>This link isn't valid</h2></div>;
  if (!v) return <div className="shell no-nav page center muted" style={{ paddingTop: 80 }}>Loading…</div>;
  return (
    <div className="shell no-nav">
      <header className="topbar"><div className="title grow"><span style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--brand)', color: 'var(--brand-ink)', display: 'grid', placeItems: 'center', fontWeight: 900 }}>N</span> Nisa · Live trip</div></header>
      {!v.ended && <MapView height={260} className="full" points={[{ at: v.pickup, kind: 'pickup', label: v.pickup.name }, { at: v.dropoff, kind: 'dropoff', label: v.dropoff.name }, { at: v.location, kind: 'driver', label: v.driver.name, vehicle: v.vehicle }]} route={{ from: v.pickup, to: v.dropoff, coords: v.path, live: v.status === 'in_progress' }} label="Live location" />}
      <div className="page stack mt">
        {v.alert && <div className="banner danger"><ShieldAlert size={20} /><div className="small grow"><b>{v.riderName} has sent a safety alert.</b><br />Call her now. If you can't reach her, call 15.</div></div>}
        <div className="card">
          <div className="tiny muted strong" style={{ textTransform: 'uppercase', letterSpacing: '.06em' }}>{v.riderName}'s trip</div>
          <h2 className="row" style={{ gap: 8, marginTop: 4 }}>{v.status === 'completed' && <CheckCircle2 color="var(--ok)" />}{TEXT[v.status]}</h2>
          <p className="small muted" style={{ marginTop: 4 }}>{v.pickup.name} → {v.dropoff.name}{v.startedAt ? ` · started ${time(v.startedAt)}` : ''}{v.endedAt ? ` · ended ${time(v.endedAt)}` : ''}</p>
        </div>
        <div className="card">
          <div className="between"><div><b>{v.driver.name}</b> <BadgeCheck size={14} color="var(--ok)" /><div className="small muted">{v.driver.colour} {v.driver.vehicle}</div></div>{v.driver.plate && <span className="plate">{v.driver.plate}</span>}</div>
          <p className="tiny muted mt">Every driver is a woman verified with her CNIC and a live selfie.</p>
        </div>
        {!v.ended && <a className="btn danger" href="tel:15"><Phone size={18} /> Worried? Call police · 15</a>}
        <p className="tiny muted center">This page stops showing the location when the trip ends.</p>
      </div>
    </div>
  );
}
