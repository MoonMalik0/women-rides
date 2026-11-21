import { useState } from 'react';
import { Flag, Lock, Star, XCircle } from 'lucide-react';
import { Avatar, EmptyState, Sheet, useApp } from '../ui.jsx';
import { money, relDay, time } from '../lib.js';
import { ReportSheet } from './Safety.jsx';
import { VehicleIcon } from '../vehicles.jsx';

export function Activity() {
  const { snap } = useApp();
  const [open, setOpen] = useState(null);
  const [report, setReport] = useState(null);
  const groups = [];
  for (const h of snap.history) {
    const day = relDay(h.at, snap.now);
    if (!groups.length || groups.at(-1).day !== day) groups.push({ day, items: [] });
    groups.at(-1).items.push(h);
  }
  return (
    <>
      <header className="topbar"><div className="title grow">Activity</div></header>
      <div className="page">
        {groups.length === 0 ? (
          <div className="card mt"><EmptyState title="No trips yet">Your trips and receipts will appear here.</EmptyState></div>
        ) : groups.map((g) => (
          <div key={g.day}>
            <div className="section-title"><h2 style={{ fontSize: 15 }} className="muted">{g.day}</h2></div>
            <div className="list">
              {g.items.map((h) => (
                <button key={h.id} className="list-item" onClick={() => setOpen(h)}>
                  {h.status === 'cancelled' ? <span className="icon-bubble danger"><XCircle size={18} /></span> : <span className="v3d-tile" style={{ width: 44, height: 44, flexBasis: 44, borderRadius: 14 }}><VehicleIcon type={h.vehicle} size={36} /></span>}
                  <span className="grow"><b>{h.dropoff}</b><br /><span className="small muted">{time(h.at)} · {h.other?.name} · {h.status === 'cancelled' ? 'Cancelled' : 'Cash'}</span></span>
                  <b className="num">{h.status === 'cancelled' ? '—' : money(h.fare)}</b>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} title="Trip receipt">
        {open && (
          <div className="stack">
            <div className="card">
              <div className="between"><span className="muted">{relDay(open.at, snap.now)}, {time(open.at)}</span><span className={`badge ${open.status === 'cancelled' ? 'danger' : 'ok'}`}>{open.status === 'cancelled' ? 'Cancelled' : 'Completed'}</span></div>
              <div className="route-card mt">
                <span className="route-dot from" /><b className="small">{open.pickup}</b>
                <span className="route-line" /><span />
                <span className="route-dot to" /><b className="small">{open.dropoff}</b>
              </div>
              <div className="between mt" style={{ paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                <span>Fare (cash)</span><b className="num" style={{ fontSize: 20 }}>{open.status === 'cancelled' ? money(0) : money(open.fare)}</b>
              </div>
              {open.status !== 'cancelled' && open.promo && (
                <>
                  <div className="between small mt"><span>{open.promo.code}</span><b className="num" style={{ color: 'var(--ok)' }}>−{money(open.promo.covered)}</b></div>
                  <div className="between mt"><span className="strong">You paid (cash)</span><b className="num" style={{ fontSize: 20 }}>{money(open.promo.riderPays)}</b></div>
                </>
              )}
              {open.status !== 'cancelled' && <p className="tiny muted row" style={{ gap: 4, marginTop: 4 }}><Lock size={11} /> Locked fare. Nothing more was owed.</p>}
            </div>
            <div className="card row">
              <Avatar name={open.other?.name} id={open.other?.id} verified />
              <div className="grow"><b>{open.other?.name}</b><div className="small muted">{open.other?.colour} {open.other?.vehicle} {open.other?.plate ? `· ${open.other.plate}` : ''}</div></div>
              {open.myRating && <span className="badge"><Star size={12} /> You rated {open.myRating}</span>}
            </div>
            <button className="btn ghost" onClick={() => { setReport(open); setOpen(null); }}><Flag size={18} /> Report a problem with this trip</button>
          </div>
        )}
      </Sheet>
      <ReportSheet open={Boolean(report)} onClose={() => setReport(null)} tripId={report?.id} otherName={report?.other?.name} />
    </>
  );
}
