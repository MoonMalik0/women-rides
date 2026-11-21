import { useState } from 'react';
import { Ban, Flag, Wallet } from 'lucide-react';
import { Mascot } from '../Mascot.jsx';
import { Avatar, StarInput, useApp } from '../ui.jsx';
import { cx, money } from '../lib.js';
import { ReportSheet } from './Safety.jsx';

export function RateTrip() {
  const { snap, act, isDriver } = useApp();
  const t = snap.trip;
  const other = isDriver ? t.rider : t.driver;
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState([]);
  const [blockToo, setBlockToo] = useState(false);
  const [report, setReport] = useState(false);
  const pool = isDriver ? (stars >= 4 ? snap.ratingTags.riderGood : snap.ratingTags.riderBad) : (stars >= 4 ? snap.ratingTags.good : snap.ratingTags.bad);
  const toggle = (x) => setTags((s) => (s.includes(x) ? s.filter((y) => y !== x) : [...s, x]));

  async function submit() {
    if (blockToo) await act('block', { userId: other.id });
    await act(`trips/${t.id}/rate`, { stars, tags }, stars >= 4 ? 'Thanks! Ratings help great drivers get more rides.' : 'Thanks for telling us.');
  }

  return (
    <div className="shell no-nav">
      <div className="page stack" style={{ paddingTop: 24 }}>
        <div className="hero" style={{ marginTop: 18 }}>
          <div className="hero-card ok">
            <div className="glow" />
            <div style={{ position: 'relative' }}>
              <div className="eyebrow">{isDriver ? 'Collect in cash' : 'Pay in cash'}</div>
              <div className="big num">{money(t.fare)}</div>
              <div style={{ marginTop: 8, fontSize: 14, opacity: 0.92 }}>{isDriver ? `from ${other.name}` : `to ${other.name}`} · the agreed, locked fare</div>
            </div>
          </div>
          <Mascot pose="happy" size={128} />
        </div>
        <div className="small muted center">{t.pickup.name} → {t.dropoff.name} · {t.distanceKm} km</div>

        <div className="card center">
          <Avatar name={other.name} id={other.id} size="lg" verified />
          <h2 style={{ marginTop: 8 }}>How was your trip with {other.name}?</h2>
          <div className="mt"><StarInput value={stars} onChange={(n) => { setStars(n); setTags([]); }} /></div>
          {stars > 0 && (
            <div className="chips mt" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
              {pool.map((x) => <button key={x} className="chip" aria-pressed={tags.includes(x)} onClick={() => toggle(x)}>{x}</button>)}
            </div>
          )}
          {stars > 0 && stars <= 2 && (
            <div className="stack-sm mt" style={{ textAlign: 'left' }}>
              <label className="check"><input type="checkbox" checked={blockToo} onChange={(e) => setBlockToo(e.target.checked)} /> <span><b>Never match me with {other.name} again</b><br /><span className="small muted">She won't be told.</span></span></label>
              <button className="btn ghost sm" onClick={() => setReport(true)}><Flag size={16} /> Report a problem</button>
            </div>
          )}
        </div>
        <button className={cx('btn')} disabled={!stars} onClick={submit}>{stars ? 'Submit rating' : 'Tap the stars to rate'}</button>
        {stars > 2 && <button className="link-btn center" onClick={() => setReport(true)}><Flag size={14} /> Something went wrong? Report it</button>}
        <div className="stack-sm small muted" style={{ marginTop: 4 }}>
          <div className="row" style={{ gap: 8 }}><Wallet size={16} aria-hidden /> No extra payment is ever due after the trip.</div>
          <div className="row" style={{ gap: 8 }}><Ban size={16} aria-hidden /> Never share your phone number.</div>
        </div>
      </div>
      <ReportSheet open={report} onClose={() => setReport(false)} tripId={t.id} otherName={other.name} />
    </div>
  );
}
