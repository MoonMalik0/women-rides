// Safety team console: approvals (ID and Captain documents, with photos), safety alerts and
// reports, people (pause / remove / reset PIN), trips, launch promo, and a log of every staff action.
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bell, Check, ClipboardCopy, Gift, ListOrdered, LogOut, MapPinned, MessageSquare, Route, ScrollText, ShieldAlert, Siren, UserCheck, Users, Wallet } from 'lucide-react';
import { api, apiBase, useLive, LIVE, adminToken, setAdminToken, closeLive } from '../api.js';
import { cx, money, time } from '../lib.js';
import { VehicleIcon, licenceText, vehicleLabel } from '../vehicles.jsx';

export function Admin() {
  const [signedIn, setSignedIn] = useState(() => !LIVE || Boolean(adminToken()));
  useEffect(() => {
    const out = () => { closeLive('admin'); setSignedIn(false); };
    window.addEventListener('wr:admin-signed-out', out);
    return () => window.removeEventListener('wr:admin-signed-out', out);
  }, []);
  if (!signedIn) return <AdminLogin onDone={() => setSignedIn(true)} />;
  return <Console signOut={() => { setAdminToken(null); closeLive('admin'); setSignedIn(false); }} />;
}

/** Pilot: the safety console needs the admin password (set on the server, never in the app). */
function AdminLogin({ onDone }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null);
    try { const r = await api('admin/login', { password }); setAdminToken(r.token); onDone(); } catch (err) { setError(err.message); setPassword(''); } finally { setBusy(false); }
  }
  return (
    <div className="admin" style={{ maxWidth: 420, margin: '0 auto', paddingTop: 60 }}>
      <form className="card stack" onSubmit={submit}>
        <h1 style={{ fontSize: 24 }}>Safety team console</h1>
        <p className="muted small">Staff only. Every action is logged.</p>
        <label className="field"><span>Admin password</span>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </label>
        {error && <p className="small" style={{ color: 'var(--danger)' }} role="alert">{error}</p>}
        <button className="btn" disabled={busy || !password}>{busy ? 'Checking…' : 'Sign in'}</button>
      </form>
    </div>
  );
}

const when = (t) => (t ? new Date(t).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '–');
const PHOTO_LABEL = { cnicFront: 'CNIC front', cnicBack: 'CNIC back', selfie: 'Selfie', licence: 'Driving licence', registration: 'Registration', vehiclePhoto: 'Vehicle' };
const ACTION_LABEL = {
  verification: { approve: 'ID approved', reject: 'ID rejected (not eligible)', retry: 'Asked to send ID again' },
  driver: { approve: 'Captain documents approved', reject: 'Captain documents sent back' },
  pause: 'Account paused', unpause: 'Account un-paused', commission_settings: 'Commission changed', topup: { confirm: 'Top-up confirmed', reject: 'Top-up rejected' }, wallet_adjust: 'Balance changed', ban: 'Account removed', offline: 'Switched offline', reset_pin: 'PIN reset',
  case: { reviewing: 'Report: review started', resolve: 'Report resolved', ban: 'Report: account removed', reinstate: 'Report: account un-paused' },
  alert: { ack: 'Alert: calling her', close: 'Alert closed' },
  promo_paid: 'Promo payout marked paid', test_push: 'Test notification sent', make_reviewers: 'Google review accounts made', deletion: { done: 'Account deleted (web request)', reject: 'Deletion request closed' }, errors_clear: 'App errors cleared', zone_device_check: 'Zone check changed',
};
const actionLabel = (a) => { const l = ACTION_LABEL[a.type]; return (typeof l === 'object' ? l[a.decision] : l) ?? `${a.type} ${a.decision ?? ''}`; };

function Console({ signOut }) {
  const { data: s, reload } = useLive('admin/state');
  const [msg, setMsg] = useState(null);
  const [tab, setTab] = useState('approvals');
  const run = async (body, ok) => {
    try { await api('admin/action', body); setMsg(ok); reload(); } catch (e) { setMsg(e.message); }
    setTimeout(() => setMsg(null), 2800);
  };
  if (!s) return <div className="admin muted">Loading…</div>;
  const activeAlerts = s.alerts.filter((a) => a.status !== 'closed');
  const ringing = s.alerts.filter((a) => a.status === 'active');
  const openCases = s.cases.filter((c) => c.status !== 'resolved');
  const toApprove = s.pendingVerifications.length + s.pendingDrivers.length;
  const tabs = [
    { id: 'approvals', label: 'Approvals', icon: UserCheck, count: toApprove },
    { id: 'safety', label: 'Safety', icon: Siren, count: activeAlerts.length + openCases.length, danger: activeAlerts.length > 0 },
    { id: 'people', label: 'People', icon: Users, count: s.deletions?.length || null },
    { id: 'trips', label: 'Trips', icon: Route, count: s.liveTrips.length || null },
    { id: 'money', label: 'Money', icon: Wallet, count: (s.wallet?.pending.length || 0) + (s.promo?.owed?.length || 0) || null },
    { id: 'waitlist', label: 'Waitlist', icon: Gift, count: null },
    { id: 'log', label: 'Log', icon: ScrollText, count: s.errors?.length || null },
  ];
  return (
    <div className="admin">
      <div className="between mb" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}>
          <h1 style={{ fontSize: 26 }}>Safety team console</h1>
          <p className="muted small">{LIVE ? 'Pilot' : 'Prototype · local only'} · every action is saved in the Log</p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {activeAlerts.length > 0 && <button className="badge danger" style={{ border: 0, cursor: 'pointer' }} onClick={() => setTab('safety')}><Siren size={12} /> {activeAlerts.length} live alert{activeAlerts.length === 1 ? '' : 's'}</button>}
          {!LIVE && <button className="btn sm quiet" title="Demo drivers nobody is using send offers and drive; robot riders send requests to a real driver"
            onClick={() => run({ type: 'demo_bots', decision: s.demoBots ? 'off' : 'on' }, s.demoBots ? 'Demo robots off' : 'Demo robots on')}>
            Demo robots: {s.demoBots ? 'on' : 'off'}
          </button>}
          {s.zone && (
            <button className="btn sm quiet" title="Testing away from the zone? Turn the phone location check off. The server still only accepts rides inside the zone."
              onClick={() => run({ type: 'zone_device_check', decision: s.zone.deviceCheck ? 'off' : 'on' }, s.zone.deviceCheck ? 'Phone location check off (testing)' : 'Phone location check on')}>
              <MapPinned size={14} /> Zone check: {s.zone.deviceCheck ? 'on' : 'off'}
            </button>
          )}
          {LIVE ? <button className="btn sm quiet" onClick={signOut}><LogOut size={14} /> Sign out</button>
            : <button className="btn sm quiet" onClick={async () => { await api('reset', {}); reload(); }}>Reset demo</button>}
        </div>
      </div>
      <Alarm ringing={ringing} openSafety={() => setTab('safety')} />
      <nav className="chips mb" aria-label="Console sections" style={{ paddingBottom: 6 }}>
        {tabs.map((t) => (
          <button key={t.id} className="chip" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            <t.icon size={15} /> {t.label}{t.count ? <span className={cx('badge', t.danger ? 'danger' : 'warn')} style={{ marginLeft: 6, padding: '0 7px' }}>{t.count}</span> : null}
          </button>
        ))}
      </nav>
      {msg && <div className="toast">{msg}</div>}
      {tab === 'approvals' && <Approvals s={s} run={run} />}
      {tab === 'safety' && <SafetyTab s={s} run={run} />}
      {tab === 'people' && <People s={s} run={run} />}
      {tab === 'trips' && <Trips s={s} run={run} />}
      {tab === 'money' && <div className="admin-grid"><WalletPanel w={s.wallet} run={run} /><PromoPanel p={s.promo} run={run} /></div>}
      {tab === 'waitlist' && <div className="admin-grid"><WaitlistPanel w={s.waitlist} /></div>}
      {tab === 'log' && <AuditLog s={s} run={run} />}
    </div>
  );
}

// ------------------------------------------------------------- alarm
/** New SOS / no-answer alerts ring until someone presses "Calling her". Keep this page open on a phone or PC. */
function Alarm({ ringing, openSafety }) {
  const [on, setOn] = useState(() => { try { return localStorage.getItem('wr.alarm') === 'on'; } catch { return false; } });
  const audio = useRef(null);
  const seen = useRef(new Set());
  const enable = async () => {
    try { audio.current = audio.current ?? new (window.AudioContext || window.webkitAudioContext)(); await audio.current.resume(); } catch { /* no sound */ }
    try { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); } catch { /* not allowed */ }
    try { localStorage.setItem('wr.alarm', 'on'); } catch { /* private mode */ }
    setOn(true);
  };
  const beep = () => {
    const ctx = audio.current;
    if (!ctx) return;
    for (const [i, f] of [[0, 880], [0.25, 660], [0.5, 880]]) {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = f; o.type = 'square'; g.gain.value = 0.25;
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + i); o.stop(ctx.currentTime + i + 0.2);
    }
  };
  useEffect(() => {
    for (const a of ringing) {
      if (seen.current.has(a.id)) continue;
      seen.current.add(a.id);
      try { if (on && 'Notification' in window && Notification.permission === 'granted') new Notification(`${a.kind === 'sos' ? 'SOS' : 'Safety alert'}: ${a.userName}`, { body: 'Open the safety console and call her now.', requireInteraction: true }); } catch { /* not supported */ }
    }
    if (!on || !ringing.length) return undefined;
    beep();
    const id = setInterval(beep, 2500);
    return () => clearInterval(id);
  }, [ringing.map((a) => a.id).join(','), on]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {ringing.length > 0 && (
        <button className="banner danger mb" style={{ width: '100%', border: 0, cursor: 'pointer', textAlign: 'left' }} onClick={openSafety}>
          <Siren size={22} /><div className="grow"><b>{ringing.length === 1 ? '1 alert needs' : `${ringing.length} alerts need`} you now</b><div className="small">{ringing.map((a) => a.userName).join(', ')} · tap to open, then press "Calling her"</div></div>
        </button>
      )}
      {!on && <div className="banner warn mb"><Bell size={18} /><div className="grow small">Turn on the alarm so SOS alerts ring on this device while the console is open.</div><button className="btn sm" onClick={enable}>Turn on alarm</button></div>}
    </>
  );
}

// ------------------------------------------------------------- approvals
function Approvals({ s, run }) {
  if (!s.pendingVerifications.length && !s.pendingDrivers.length) {
    return <section className="card"><Empty>Nobody is waiting. New ID checks and Captain applications appear here with their photos.</Empty></section>;
  }
  return (
    <div className="stack">
      {s.pendingVerifications.length > 0 && <h2 style={{ fontSize: 18 }}>ID checks ({s.pendingVerifications.length})</h2>}
      {s.pendingVerifications.map((u) => <IdCheckCard key={u.id} u={u} run={run} />)}
      {s.pendingDrivers.length > 0 && <h2 style={{ fontSize: 18 }} className="mt">Captain documents ({s.pendingDrivers.length})</h2>}
      {s.pendingDrivers.map((d) => <DocsCard key={d.id} d={d} run={run} />)}
    </div>
  );
}

function Checks({ items, value, onChange }) {
  return (
    <div className="stack-sm mt">
      {items.map((t, i) => (
        <label key={t} className="check small"><input type="checkbox" checked={Boolean(value[i])} onChange={(e) => onChange({ ...value, [i]: e.target.checked })} /> {t}</label>
      ))}
    </div>
  );
}

const PRECHECK_LOOK = {
  pass: { tone: 'ok', title: 'Auto pre-check: no problems found', note: 'Still compare the selfie with the card photo yourself.' },
  warn: { tone: 'warn', title: 'Auto pre-check: look closely', note: null },
  fail: { tone: 'danger', title: 'Auto pre-check: probably not eligible', note: 'Check the card yourself before deciding.' },
  unreadable: { tone: 'warn', title: 'Auto pre-check: could not read the card', note: 'Check the photos by eye, or ask her to send them again.' },
};
/** The free AI pre-check (flags only). A person always makes the decision. */
function PrecheckBox({ p }) {
  if (!LIVE) return null;
  if (!p) return <p className="tiny muted mt">Auto pre-check: not run (AI busy or off). Check by eye.</p>;
  const look = PRECHECK_LOOK[p.verdict] ?? PRECHECK_LOOK.warn;
  return (
    <div className={cx('banner mt', look.tone)}>
      {p.verdict === 'pass' ? <Check size={18} /> : <AlertTriangle size={18} />}
      <div className="small">
        <b>{look.title}</b>
        {p.flags?.length > 0 && <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{p.flags.map((f) => <li key={f.text}>{f.text}</li>)}</ul>}
        <div className="tiny muted" style={{ marginTop: 4 }}>
          Card: gender {p.gender ?? '?'} · number {p.numberMatch == null ? 'unread' : p.numberMatch ? 'matches' : 'different'} · name {p.nameMatch == null ? 'unread' : p.nameMatch ? 'matches' : 'different'}
          {look.note ? ` · ${look.note}` : ''}
        </div>
      </div>
    </div>
  );
}

function IdCheckCard({ u, run }) {
  const [ok, setOk] = useState({});
  const [why, setWhy] = useState('blurry');
  const items = [
    'The selfie is the same woman as the CNIC photo',
    `The name on the CNIC matches "${u.name}"`,
    u.cnicLast4 ? `The CNIC number on the card ends in ${u.cnicLast4}` : 'Checked the CNIC in person',
    'The card looks real (not a screenshot or a photo of a screen)',
  ];
  const allTicked = items.every((_, i) => ok[i]);
  return (
    <section className="card">
      <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div><b style={{ fontSize: 17 }}>{u.name}</b> <span className="badge">{u.role === 'driver' ? 'Captain' : 'Rider'}</span>
          <div className="small muted">{u.phone} · code {u.ref} · sent {when(u.submittedAt)}</div></div>
      </div>
      <PrecheckBox p={u.precheck} />
      {u.femaleDigit === false && (
        <div className="banner danger mt"><AlertTriangle size={18} /><div className="small"><b>Check carefully:</b> the CNIC number she typed ends in an odd digit. On Pakistani CNICs an odd last digit means male. Only approve if the card itself shows otherwise.</div></div>
      )}
      {u.photos.length > 0
        ? <div className="photo-grid mt">{u.photos.map((k) => <AdminPhoto key={k} userId={u.id} kind={k} />)}</div>
        : <p className="small muted mt">No photos (checked at the desk). Look at her CNIC in person.</p>}
      <Checks items={items} value={ok} onChange={setOk} />
      <div className="row wrap mt" style={{ gap: 8 }}>
        <button className="btn sm ok" disabled={!allTicked} title={allTicked ? '' : 'Tick every check first'}
          onClick={() => run({ type: 'verification', id: u.id, decision: 'approve' }, `${u.name} approved`)}><Check size={14} /> Approve</button>
        <span className="row" style={{ gap: 6 }}>
          <select className="input" style={{ width: 'auto', padding: '6px 10px', fontSize: 13 }} value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Reason">
            <option value="blurry">Photos not clear</option>
            <option value="mismatch">Face or name doesn't match</option>
            <option value="cnic_number">CNIC number doesn't match</option>
          </select>
          <button className="btn sm quiet" onClick={() => run({ type: 'verification', id: u.id, decision: 'retry', note: why }, `Asked ${u.name} to send again`)}>Ask to send again</button>
        </span>
        <button className="btn sm danger" onClick={() => { if (window.confirm(`Reject ${u.name}? Only do this if she is not a woman. She will not be able to use the app.`)) run({ type: 'verification', id: u.id, decision: 'reject' }, 'Rejected'); }}>Not eligible</button>
      </div>
      <p className="tiny muted mt">The photos are deleted as soon as you choose.</p>
    </section>
  );
}

function DocsCard({ d, run }) {
  const [ok, setOk] = useState({});
  const items = [
    licenceText(d.vehicleType) && `${licenceText(d.vehicleType)}: valid and in her name`,
    d.plate && `The registration and the vehicle photo show plate ${d.plate}`,
    `The vehicle is a ${d.colour} ${d.vehicle} (${vehicleLabel(d.vehicleType).toLowerCase()})`,
  ].filter(Boolean);
  const allTicked = items.every((_, i) => ok[i]) && d.verified;
  return (
    <section className="card">
      <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div><b style={{ fontSize: 17 }}>{d.name}</b> {d.plate && <span className="plate" style={{ fontSize: 12 }}>{d.plate}</span>}
          <div className="small muted row" style={{ gap: 6 }}><VehicleIcon type={d.vehicleType} size={22} /> {d.colour} {d.vehicle} · {vehicleLabel(d.vehicleType)} · {d.phone}</div></div>
        <span className={cx('badge', d.verified ? 'ok' : 'warn')}>ID {d.verified ? 'approved' : 'not approved yet'}</span>
      </div>
      {d.photos.length > 0
        ? <div className="photo-grid mt">{d.photos.map((k) => <AdminPhoto key={k} userId={d.id} kind={k} />)}</div>
        : <p className="small muted mt">No photos. Check the documents and vehicle in person.</p>}
      <Checks items={items} value={ok} onChange={setOk} />
      <div className="row wrap mt" style={{ gap: 8 }}>
        <button className="btn sm ok" disabled={!allTicked} title={d.verified ? 'Tick every check first' : 'Approve her ID first'}
          onClick={() => run({ type: 'driver', id: d.id, decision: 'approve' }, `${d.name} can drive now`)}><Check size={14} /> Approve Captain</button>
        <button className="btn sm quiet" onClick={() => {
          const note = window.prompt('What should she fix? (she sees this)', 'Please take a clearer photo of your driving licence.');
          if (note) run({ type: 'driver', id: d.id, decision: 'reject', note }, 'Sent back to her');
        }}>Send back</button>
      </div>
    </section>
  );
}

/** Photos need the admin password, so they're fetched with it and shown from memory. */
function AdminPhoto({ userId, kind }) {
  const [src, setSrc] = useState(null);
  const [err, setErr] = useState(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    let url = null;
    const headers = LIVE && adminToken() ? { authorization: `Bearer ${adminToken()}` } : {};
    fetch(`${apiBase()}/api/admin/photo/${userId}/${kind}`, { headers })
      .then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => null))?.message ?? 'Could not load'); return r.blob(); })
      .then((b) => { url = URL.createObjectURL(b); setSrc(url); })
      .catch((e) => setErr(e.message));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [userId, kind]);
  return (
    <figure style={{ margin: 0 }}>
      <button className="photo" onClick={() => src && setBig(true)} aria-label={`Open ${PHOTO_LABEL[kind]}`}>
        {src ? <img src={src} alt={PHOTO_LABEL[kind]} /> : <span className="tiny muted">{err ?? 'Loading…'}</span>}
      </button>
      <figcaption className="tiny muted strong" style={{ marginTop: 4 }}>{PHOTO_LABEL[kind]}</figcaption>
      {big && <div className="lightbox" role="dialog" aria-label={PHOTO_LABEL[kind]} onClick={() => setBig(false)}><img src={src} alt={PHOTO_LABEL[kind]} /><span className="small">Tap anywhere to close</span></div>}
    </figure>
  );
}

// ------------------------------------------------------------- safety
function SafetyTab({ s, run }) {
  return (
    <div className="admin-grid">
      <Panel icon={<Siren size={18} />} title="Live alerts" tone="danger">
        {s.alerts.length === 0 ? <Empty>No alerts. SOS presses, off-route and long-stop checks appear here.</Empty> : (
          <table><thead><tr><th>When</th><th>What</th><th>Who</th><th /></tr></thead><tbody>
            {s.alerts.map((a) => (
              <tr key={a.id} style={{ opacity: a.status === 'closed' ? 0.5 : 1 }}>
                <td>{time(a.at)}</td>
                <td><span className={cx('badge', a.kind === 'sos' || a.kind === 'no_answer' ? 'danger' : 'warn')}>{{ sos: 'SOS', no_answer: 'No answer to check', off_route: 'Off route', long_stop: 'Long stop' }[a.kind]}</span>
                  <div className="tiny muted">{a.tripId ?? 'no trip'}{a.location ? <> · <a href={`https://www.openstreetmap.org/?mlat=${a.location.lat}&mlon=${a.location.lng}#map=17/${a.location.lat}/${a.location.lng}`} target="_blank" rel="noreferrer">map</a></> : ''}</div></td>
                <td>{a.userName}{a.phone && <div><a className="tiny" href={`tel:${a.phone}`}>{a.phone}</a></div>}{a.otherName && <div className="tiny muted">with {a.otherName}</div>}
                  {a.contacts?.length > 0 && <div className="tiny muted">Contacts: {a.contacts.map((c, i) => <span key={i}>{i ? ', ' : ''}{c.name} <a href={`tel:${c.phone}`}>{c.phone}</a></span>)}</div>}
                  {a.shareToken && <div className="tiny"><a href={`/track/${a.shareToken}`} target="_blank" rel="noreferrer">Live trip</a></div>}</td>
                <td>{a.status === 'active' && <button className="btn sm" onClick={() => run({ type: 'alert', id: a.id, decision: 'ack' }, 'Acknowledged: rider told we are calling')}>Calling her</button>}
                  {a.status !== 'closed' && <button className="btn sm quiet" style={{ marginTop: 4 }} onClick={() => run({ type: 'alert', id: a.id, decision: 'close' }, 'Closed')}>Close</button>}</td>
              </tr>
            ))}
          </tbody></table>
        )}
      </Panel>

      <Panel icon={<ShieldAlert size={18} />} title="Reports">
        {s.cases.length === 0 ? <Empty>No reports yet.</Empty> : s.cases.map((c) => (
          <div key={c.id} className="card tight mb" style={{ background: 'var(--surface)' }}>
            <div className="between"><b>{c.id} · {c.label}</b><span className={cx('badge', c.severity === 'serious' ? 'danger' : c.severity === 'high' ? 'warn' : '')}>{c.severity}</span></div>
            <div className="small muted">From {c.reporterName} about {c.againstName ?? 'unknown'} · {c.tripId ?? 'no trip'} · reply by {time(c.replyBy)}{c.callback ? ' · wants a call back' : ''}</div>
            {c.text && <p className="small mt">"{c.text}"</p>}
            <div className="tiny muted mt">Status: <b>{c.status}</b>{c.againstBanned ? ' · account removed' : c.againstSuspended ? ' · account paused' : ''}</div>
            {c.status !== 'resolved' && (
              <div className="row wrap mt">
                {c.status === 'received' && <button className="btn sm" onClick={() => run({ type: 'case', id: c.id, decision: 'reviewing' }, 'Marked as reviewing')}>Start review</button>}
                <button className="btn sm ghost" onClick={() => run({ type: 'case', id: c.id, decision: 'resolve', note: 'Warning given to the other person' }, 'Resolved with a warning')}>Resolve: warning</button>
                <button className="btn sm danger" onClick={() => { if (window.confirm('Remove this account permanently?')) run({ type: 'case', id: c.id, decision: 'ban' }, 'Account removed'); }}>Remove account</button>
                {c.againstSuspended && !c.againstBanned && <button className="btn sm quiet" onClick={() => run({ type: 'case', id: c.id, decision: 'reinstate' }, 'Reinstated')}>Un-pause</button>}
              </div>
            )}
          </div>
        ))}
      </Panel>

      {!LIVE && <Panel icon={<MessageSquare size={18} />} title="SMS sent to trusted contacts (demo)">
        {s.outbox.length === 0 ? <Empty>Nothing sent yet.</Empty> : s.outbox.map((m) => (
          <div key={m.id} className="small mb"><b>{m.to}</b> <span className="muted">{m.phone} · {time(m.at)}</span><br />{m.text}</div>
        ))}
      </Panel>}
    </div>
  );
}

// ------------------------------------------------------------- people
function People({ s, run }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const needle = q.trim().toLowerCase();
  // The console holds the newest 300 people; searching asks the server, so it finds everyone.
  const [found, setFound] = useState(null);
  useEffect(() => {
    if (needle.length < 2) { setFound(null); return undefined; }
    const id = setTimeout(() => { api(`admin/users?q=${encodeURIComponent(needle)}`).then((r) => setFound(r.users)).catch(() => setFound(null)); }, 300);
    return () => clearTimeout(id);
  }, [needle, s]);
  const base = found ?? s.users.filter((u) => !needle || [u.name, u.phone, u.id, u.cnicLast4].some((x) => String(x ?? '').toLowerCase().includes(needle)));
  const list = base.filter((u) =>
    filter === 'all' || (filter === 'riders' && u.role === 'rider') || (filter === 'captains' && u.role === 'driver') || (filter === 'paused' && u.suspended) || (filter === 'online' && u.online));
  const pause = (u) => { const note = window.prompt(`Pause ${u.name || u.id}? She can't ride or drive until you un-pause. Reason (only staff see it):`, ''); if (note !== null) run({ type: 'pause', id: u.id, note }, `${u.name} paused`); };
  const ban = (u) => { const note = window.prompt(`Remove ${u.name || u.id} permanently? She is signed out and her CNIC can't be used again. Reason:`, ''); if (note) run({ type: 'ban', id: u.id, note }, `${u.name} removed`); };
  return (
    <section className="card">
      <div className="row wrap mb" style={{ gap: 8 }}>
        <input className="input" style={{ maxWidth: 280 }} placeholder="Search name, phone or last 4 of CNIC" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
        <div className="chips">{[['all', 'All'], ['riders', 'Riders'], ['captains', 'Captains'], ['online', 'Online'], ['paused', 'Paused / removed']].map(([v, l]) => <button key={v} className="chip" aria-pressed={filter === v} onClick={() => setFilter(v)}>{l}</button>)}</div>
      </div>
      {LIVE && <ReviewerAccounts />}
      {s.deletions?.length > 0 && (
        <div className="card soft mb">
          <b className="small">Account deletion requests ({s.deletions.length})</b>
          <div className="tiny muted mb">From the website. Call the number to confirm it is her, then delete.</div>
          {s.deletions.map((d) => (
            <div key={d.id} className="between small mb" style={{ flexWrap: 'wrap', gap: 6 }}>
              <span><a href={`tel:${d.phone}`}>{d.phone}</a> · {d.name ?? <span className="muted">no account with this number</span>} · {when(d.at)}{d.note && <span className="muted"> · "{d.note}"</span>}</span>
              <span className="row" style={{ gap: 4 }}>
                {d.userId && <button className="btn sm danger" onClick={() => { if (window.confirm(`Delete ${d.name}'s account now? This cannot be undone.`)) run({ type: 'deletion', id: d.id, decision: 'done' }, 'Account deleted'); }}>Delete account</button>}
                <button className="btn sm quiet" onClick={() => run({ type: 'deletion', id: d.id, decision: 'reject' }, 'Request closed')}>Close</button>
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="tiny muted mb">{needle ? `${list.length} found` : `${list.length} shown`} · {s.usersTotal ?? s.users.length} people in total{!needle && (s.usersTotal ?? 0) > s.users.length ? ' (newest shown; search to find anyone)' : ''}</p>
      <div style={{ overflowX: 'auto' }}>
        <table><thead><tr><th>Person</th><th>Role</th><th>ID check</th><th>Rating</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {list.map((u) => (
            <tr key={u.id}>
              <td><b>{u.name || '(new)'}</b>{u.reviewer && <span className="badge" style={{ marginLeft: 6 }}>Google review</span>}<div className="tiny muted">{u.phone}{u.cnicLast4 ? ` · CNIC …${u.cnicLast4}` : ''}</div><div className="tiny muted">joined {when(u.createdAt)}</div></td>
              <td>{u.role === 'driver' ? 'Captain' : 'Rider'}{u.documents ? <div className="tiny muted">docs {u.documents}</div> : null}</td>
              <td>{u.verification}</td>
              <td>{u.rating ?? '–'}<div className="tiny muted">{u.trips} trips{u.reliability != null ? ` · ${u.reliability}% kept` : ''}</div>{u.reports > 0 && <div className="tiny" style={{ color: 'var(--danger)' }}>{u.reports} report{u.reports === 1 ? '' : 's'}</div>}</td>
              <td>{u.suspended ? <span className="badge danger">{u.suspended}</span> : u.onTrip ? <span className="badge warn">on a trip</span> : u.online ? <span className="badge ok">online</span> : <span className="badge">ok</span>}
                {u.suspendedNote && <div className="tiny muted">{u.suspendedNote}</div>}</td>
              <td><div className="row wrap" style={{ gap: 4 }}>
                {u.suspended === 'paused' && <button className="btn sm quiet" onClick={() => run({ type: 'unpause', id: u.id }, `${u.name} active again`)}>Un-pause</button>}
                {!u.suspended && <button className="btn sm quiet" onClick={() => pause(u)}>Pause</button>}
                {u.online && !u.onTrip && <button className="btn sm quiet" onClick={() => run({ type: 'offline', id: u.id }, `${u.name} switched offline`)}>Offline</button>}
                {LIVE && u.pushPhones > 0 && <button className="btn sm quiet" onClick={() => run({ type: 'test_push', id: u.id }, `Test notification sent to ${u.name}`)}>Test notification</button>}
                {LIVE && u.hasPin && <button className="btn sm quiet" onClick={() => { if (window.confirm(`Reset the PIN for ${u.name || u.phone}? Only do this after checking her CNIC.`)) run({ type: 'reset_pin', id: u.id }, 'PIN reset: she chooses a new one at sign-in'); }}>Reset PIN</button>}
                {u.suspended !== 'banned' && <button className="btn sm danger" onClick={() => ban(u)}>Remove</button>}
              </div></td>
            </tr>
          ))}
        </tbody></table>
      </div>
    </section>
  );
}

/** Ready-approved accounts for Google Play's reviewers (they can't come to the desk or the campus). */
function ReviewerAccounts() {
  const [info, setInfo] = useState(null);
  const make = async () => {
    if (!window.confirm('Create (or refresh) the Google Play review accounts? They get a new PIN. Their rides only match each other, never real people.')) return;
    try { setInfo(await api('admin/action', { type: 'make_reviewers' })); } catch (e) { window.alert(e.message); }
  };
  return (
    <div className="card soft mb">
      <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="small"><b>Google Play review accounts</b><div className="muted tiny">For Play Console → App content → App access. Ready-approved, no campus check, matched only with each other.</div></div>
        <button className="btn sm" onClick={make}>{info ? 'New PIN' : 'Create / refresh'}</button>
      </div>
      {info && (
        <div className="small mt" style={{ userSelect: 'all' }}>
          {info.accounts.map((a) => <div key={a.phone}>{a.role === 'driver' ? 'Captain' : 'Rider'}: phone <b>{a.phone.replace(/^\+92/, '0')}</b> · PIN <b>{info.pin}</b></div>)}
          <div className="tiny muted mt">Copy these into Play Console now: the PIN is shown only once. Instructions for reviewers: sign in as the Rider on one phone and the Captain on another; the Captain taps Go online; the Rider books a ride between two of the listed stops.</div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------- trips
function Trips({ s, run }) {
  return (
    <div className="admin-grid">
      <Panel icon={<Route size={18} />} title={`Live trips (${s.liveTrips.length})`}>
        {s.liveTrips.length === 0 ? <Empty>No trips right now.</Empty> : s.liveTrips.map((t) => (
          <div key={t.id} className="card tight mb" style={{ background: 'var(--surface)' }}>
            <div className="between"><b>{t.rider} with {t.driver}</b><span className="badge">{t.status.replaceAll('_', ' ')}</span></div>
            <div className="small muted">{t.pickup} → {t.dropoff} · {money(t.fare)}{t.safetyCheck ? ` · check: ${t.safetyCheck.kind} (${t.safetyCheck.status})` : ''}</div>
            {!LIVE && <div className="row wrap mt">
              <span className="tiny muted strong">Demo tools:</span>
              <button className="btn sm quiet" onClick={() => run({ type: 'demo_teleport', id: t.id }, 'Driver moved')}>Jump to {t.status === 'in_progress' ? 'drop-off' : 'pickup'}</button>
              {t.status === 'in_progress' && <button className="btn sm quiet" onClick={() => run({ type: 'demo_detour', id: t.id }, 'Car will leave the route')}><AlertTriangle size={14} /> Detour</button>}
              {t.status === 'in_progress' && <button className="btn sm quiet" onClick={() => run({ type: 'demo_stop', id: t.id }, 'Car stopped')}>Long stop</button>}
            </div>}
          </div>
        ))}
      </Panel>
      <Panel icon={<ListOrdered size={18} />} title="Recent trips">
        {s.recentTrips.length === 0 ? <Empty>Finished and cancelled trips appear here.</Empty> : (
          <div style={{ overflowX: 'auto' }}><table><thead><tr><th>When</th><th>Who</th><th>Where</th><th>Fare</th><th>Result</th></tr></thead><tbody>
            {s.recentTrips.map((t) => (
              <tr key={t.id}><td>{when(t.at)}</td><td>{t.rider}<div className="tiny muted">with {t.driver}</div></td><td className="small">{t.pickup} → {t.dropoff}</td>
                <td className="num">{money(t.fare)}{t.promo && <div className="tiny muted">{t.promo}</div>}</td>
                <td>{t.status === 'completed' ? <span className="badge ok">done</span> : <span className="badge warn">cancelled</span>}
                  <div className="tiny muted">{t.cancelReason ?? (t.ratings.byRider ? `rider gave ${t.ratings.byRider}★` : '')}</div></td></tr>
            ))}
          </tbody></table></div>
        )}
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------- log
function AuditLog({ s, run }) {
  return (
    <>
    {s.errors?.length > 0 && (
      <section className="card mb">
        <div className="between mb"><h2 style={{ fontSize: 17 }}>App errors from phones</h2><button className="btn sm quiet" onClick={() => run({ type: 'errors_clear' }, 'Cleared')}>Clear</button></div>
        <p className="small muted mb">Problems the app hit on people's phones. Send these to your developer.</p>
        <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Last seen</th><th>Error</th><th>Times</th></tr></thead><tbody>
          {s.errors.map((e) => <tr key={e.id}><td>{when(e.lastAt)}</td><td className="small">{e.message}<div className="tiny muted">{e.where}</div></td><td>{e.count}</td></tr>)}
        </tbody></table></div>
      </section>
    )}
    <section className="card">
      <h2 style={{ fontSize: 17 }} className="mb">Everything staff did</h2>
      <p className="small muted mb">Every approval, pause, removal and report decision, with the time. Useful if a decision is questioned later.</p>
      {s.audit.length === 0 ? <Empty>Nothing yet.</Empty> : (
        <div style={{ overflowX: 'auto' }}><table><thead><tr><th>When</th><th>What</th><th>Who</th><th>Note</th></tr></thead><tbody>
          {s.audit.map((a) => <tr key={a.id}><td>{when(a.at)}</td><td>{actionLabel(a)}</td><td>{a.target}</td><td className="small muted">{a.note}</td></tr>)}
        </tbody></table></div>
      )}
    </section>
    </>
  );
}

/** Captains' prepaid balance: settings, top-ups to confirm, balances. */
function WalletPanel({ w, run }) {
  const [pct, setPct] = useState(String(w.percent));
  const [min, setMin] = useState(String(w.minBalance));
  const [num, setNum] = useState(w.collectNumber ?? '');
  const changed = String(w.percent) !== pct.trim() || String(w.minBalance) !== min.trim() || (w.collectNumber ?? '') !== num.trim();
  const save = () => {
    const p = Number(pct);
    if (p > 0 && !num.trim()) { window.alert('Add the EasyPaisa number Captains should send top-ups to.'); return; }
    if (window.confirm(p === 0 ? 'Set commission to 0%? Captains keep the full fare and need no balance.' : `Take ${p}% from the Captain's balance on every ride that ends from now on, and require at least PKR ${min} to take rides? All Captains get a message.`)) {
      run({ type: 'commission_settings', percent: p, minBalance: Number(min), collectNumber: num.trim() || null }, `Commission set to ${p}%`);
    }
  };
  const confirmTopup = (x) => {
    if (window.confirm(`Open your EasyPaisa app or SMS first.\n\nDid you receive ${money(x.amount)} with Transaction ID ${x.tid} from ${x.from}?\n\nOnly press OK if you can see it.`)) run({ type: 'topup', id: x.id, decision: 'confirm' }, `${money(x.amount)} added to ${x.name}'s balance`);
  };
  const rejectTopup = (x) => {
    const why = window.prompt(`Reject ${x.name}'s top-up of ${money(x.amount)} (TID ${x.tid})? She sees this reason:`, 'We could not find this payment. Please check the Transaction ID.');
    if (why) run({ type: 'topup', id: x.id, decision: 'reject', note: why }, 'Top-up rejected');
  };
  const adjust = (c) => {
    const a = window.prompt(`Add credit to ${c.name}'s balance (use a minus sign to take away), e.g. 200 or -50:`, '');
    if (!a) return;
    const note = window.prompt('Reason (she sees this in her history):', Number(a) > 0 ? 'Welcome credit' : 'Correction');
    if (note !== null) run({ type: 'wallet_adjust', id: c.id, amount: Number(a), note }, `Balance changed for ${c.name}`);
  };
  return (
    <section className="card" style={{ gridColumn: '1 / -1' }}>
      <div className="between mb" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="row"><span className="icon-bubble" style={{ width: 34, height: 34, flexBasis: 34 }}><Wallet size={18} /></span><h2 style={{ fontSize: 17 }}>Captain balances and top-ups</h2></div>
        <span className={cx('badge', w.percent > 0 ? '' : 'ok')}>{w.percent > 0 ? `${w.percent}% per ride · min balance ${money(w.minBalance)}` : '0% · no balance needed'}</span>
      </div>
      <div className="bento" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <div className="tile t3"><span className="label">Top-ups to check</span><span className="value">{w.pending.length}</span><span className="sub">{money(w.pending.reduce((a, x) => a + x.amount, 0))} waiting</span></div>
        <div className="tile t1"><span className="label">Received today</span><span className="value">{money(w.receivedToday)}</span><span className="sub">{money(w.receivedTotal)} in total</span></div>
        <div className="tile t2"><span className="label">Commission earned</span><span className="value">{money(w.commissionTotal)}</span><span className="sub">taken from balances</span></div>
        <div className="tile t4"><span className="label">Captains' balances</span><span className="value">{money(w.heldTotal)}</span><span className="sub">prepaid, not used yet</span></div>
      </div>

      <h3 className="mt-lg mb">Top-ups to check {w.pending.length > 0 && <span className="badge warn">{w.pending.length}</span>}</h3>
      {w.pending.length === 0 ? <Empty>Nothing waiting. When a Captain sends money to your EasyPaisa and enters the Transaction ID, it appears here.</Empty> : (
        <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Captain</th><th>Amount</th><th>Transaction ID</th><th>Sent from</th><th>When</th><th /></tr></thead><tbody>
          {w.pending.map((x) => (
            <tr key={x.id}><td><b>{x.name}</b><div className="tiny muted">{x.phone}</div></td><td className="num"><b>{money(x.amount)}</b>{x.smsAmount != null && <div className="tiny" style={{ color: 'var(--danger)' }}>SMS says {money(x.smsAmount)}</div>}</td>
              <td className="num" style={{ fontWeight: 800, letterSpacing: '.04em' }}>{x.tid}</td><td className="num">{x.from}</td><td>{when(x.at)}</td>
              <td><div className="row wrap" style={{ gap: 4 }}><button className="btn sm ok" onClick={() => confirmTopup(x)}><Check size={14} /> Received</button><button className="btn sm quiet" onClick={() => rejectTopup(x)}>Not found</button></div></td></tr>
          ))}
        </tbody></table></div>
      )}
      <p className="tiny muted mt">Top-ups that match an EasyPaisa SMS from your phone are added automatically. The ones here need you: check your EasyPaisa app or SMS for the same amount and Transaction ID before pressing Received. Each Transaction ID can only be used once.</p>

      <h3 className="mt-lg mb">Automatic matching (your phone)</h3>
      <div className="row wrap" style={{ gap: 8 }}>
        {w.relaySeenAt
          ? <span className="badge ok">Connected · last message from your phone {when(w.relaySeenAt)}</span>
          : <span className="badge warn">Not connected yet: install the SMS helper app on your phone</span>}
      </div>
      {w.receipts.length > 0 && (
        <div style={{ overflowX: 'auto' }} className="mt"><table><thead><tr><th>When</th><th>EasyPaisa SMS</th><th>Result</th></tr></thead><tbody>
          {w.receipts.map((r) => (
            <tr key={r.id}><td>{when(r.at)}</td>
              <td>{r.amount != null ? <><b className="num">{money(r.amount)}</b> · TID <span className="num">{r.tid}</span></> : <span className="tiny muted">{r.text}</span>}</td>
              <td>{{ matched: <span className="badge ok">added automatically</span>, waiting: <span className="badge">no top-up yet</span>, mismatch: <span className="badge danger">amount differs</span>, unreadable: <span className="badge warn">not a payment</span> }[r.status]}</td></tr>
          ))}
        </tbody></table></div>
      )}

      <h3 className="mt-lg mb">Settings</h3>
      <div className="row wrap" style={{ gap: 10, alignItems: 'flex-end' }}>
        <label className="field" style={{ width: 120 }}><span>Commission %</span>
          <input className="input" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value.replace(/[^\d.]/g, '').slice(0, 4))} /></label>
        <label className="field" style={{ width: 150 }}><span>Minimum balance (PKR)</span>
          <input className="input" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, '').slice(0, 4))} /></label>
        <label className="field" style={{ width: 220 }}><span>Your EasyPaisa number</span>
          <input className="input" inputMode="tel" placeholder="0300 1234567" value={num} onChange={(e) => setNum(e.target.value)} /></label>
        <button className="btn sm" disabled={!changed} onClick={save}>Save</button>
      </div>
      <p className="tiny muted mt">The commission is taken from the Captain's balance when each ride ends (the rate is locked per ride). Below the minimum balance she can't go online or take rides until she tops up. Maximum {w.maxPercent}%.</p>

      <h3 className="mt-lg mb">Balances</h3>
      {w.captains.length === 0 ? <Empty>Approved Captains appear here.</Empty> : (
        <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Captain</th><th>Balance</th><th /></tr></thead><tbody>
          {w.captains.map((c) => (
            <tr key={c.id}><td><b>{c.name}</b>{c.online && <span className="badge ok" style={{ marginLeft: 6 }}>online</span>}</td>
              <td className="num"><b style={{ color: c.balance < 0 || c.low ? 'var(--danger)' : undefined }}>{money(c.balance)}</b>{c.low && <div className="tiny" style={{ color: 'var(--danger)' }}>too low to take rides</div>}</td>
              <td><button className="btn sm quiet" onClick={() => adjust(c)}>Add credit / correct</button></td></tr>
          ))}
        </tbody></table></div>
      )}
      {w.recent.length > 0 && (
        <>
          <h3 className="mt-lg mb">Recent top-ups</h3>
          <table><tbody>{w.recent.map((x) => <tr key={x.id}><td>{when(x.decidedAt)}</td><td>{x.name}</td><td className="num">{money(x.amount)}</td><td className="num tiny">TID {x.tid}</td>
            <td>{x.status === 'confirmed' ? <span className="badge ok">{x.auto ? 'auto' : 'received'}</span> : <span className="badge danger">not found</span>}</td></tr>)}</tbody></table>
        </>
      )}
    </section>
  );
}

/** SAFE-LAUNCH: what the founder owes each Captain tonight, and the launch budget. */
function PromoPanel({ p, run }) {
  const [copied, setCopied] = useState(false);
  if (!p) return null;
  const owedTotal = p.owed.reduce((a, r) => a + r.owed, 0);
  const list = p.owed.map((r) => `${r.name} · EasyPaisa ${r.payoutNumber} · ${money(r.owed)} (${r.rides} ride${r.rides === 1 ? '' : 's'})`).join('\n');
  const copy = async () => {
    try { await navigator.clipboard.writeText(`Nisa launch payouts ${new Date().toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi' })}\n${list}\nTotal ${money(owedTotal)}`); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  };
  const spent = p.coveredPkr;
  return (
    <section className="card" style={{ gridColumn: '1 / -1' }}>
      <div className="between mb" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="row"><span className="icon-bubble ok" style={{ width: 34, height: 34, flexBasis: 34 }}><Wallet size={18} /></span><h2 style={{ fontSize: 17 }}>{p.code} payouts</h2></div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <span className="badge ok"><Gift size={12} /> {p.ridesDone} of {p.maxRides} free rides used</span>
          <span className="badge">{p.ridesLeft} left</span>
          {p.ridesLive + p.waitingForDriver > 0 && <span className="badge warn">{p.ridesLive} on the road · {p.waitingForDriver} waiting</span>}
        </div>
      </div>
      <div className="bento" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <div className="tile t3"><span className="label">Owe Captains now</span><span className="value">{money(owedTotal)}</span><span className="sub">{p.owed.length} Captain{p.owed.length === 1 ? '' : 's'} to pay</span></div>
        <div className="tile t1"><span className="label">Covered today</span><span className="value">{money(p.todayCoveredPkr)}</span><span className="sub">{p.todayRides} ride{p.todayRides === 1 ? '' : 's'} today</span></div>
        <div className="tile t2"><span className="label">Launch budget left</span><span className="value">{money(p.budgetPkr - spent)}</span><span className="sub">of {money(p.budgetPkr)} · {money(p.paidPkr)} paid out</span></div>
        <div className="tile t4"><span className="label">Worst case still to come</span><span className="value">{money(p.ridesLeft * p.capPkr + p.onTheWayPkr)}</span><span className="sub">{p.ridesLeft} rides × up to {money(p.capPkr)}</span></div>
      </div>
      <h3 className="mt-lg mb">Pay tonight</h3>
      {p.owed.length === 0 ? <Empty>Nothing owed. Completed {p.code} rides appear here with the Captain's EasyPaisa number.</Empty> : (
        <>
          <table><thead><tr><th>Captain</th><th>EasyPaisa</th><th>Rides</th><th>Owed</th><th /></tr></thead><tbody>
            {p.owed.map((r) => (
              <tr key={r.driverId}>
                <td><b>{r.name}</b><div className="tiny muted">{r.todayRides} today{r.rides > r.todayRides ? ` · ${r.rides - r.todayRides} earlier` : ''}</div></td>
                <td className="num">{r.payoutNumber}{r.payoutIsPhone && <div className="tiny muted">login number</div>}</td>
                <td>{r.rides}<div className="tiny muted">{r.trips.map((t) => `${t.from} → ${t.to} ${money(t.covered)}`).join(' · ')}</div></td>
                <td className="num"><b>{money(r.owed)}</b></td>
                <td><button className="btn sm ok" onClick={() => { if (window.confirm(`Did you send ${money(r.owed)} to ${r.name} (${r.payoutNumber})?`)) run({ type: 'promo_paid', id: r.driverId, note: 'EasyPaisa' }, `Marked paid: ${r.name} ${money(r.owed)}`); }}>Mark paid</button></td>
              </tr>
            ))}
            <tr><td colSpan={3}><b>Total</b></td><td className="num"><b>{money(owedTotal)}</b></td><td /></tr>
          </tbody></table>
          <button className="btn sm quiet mt" onClick={copy}><ClipboardCopy size={14} /> {copied ? 'Copied' : 'Copy list'}</button>
        </>
      )}
      {p.payouts.length > 0 && (
        <>
          <h3 className="mt-lg mb">Paid</h3>
          <table><tbody>
            {p.payouts.map((x) => <tr key={x.id}><td>{x.id}</td><td>{time(x.at)}</td><td>{x.name}</td><td className="num">{x.payoutNumber}</td><td className="num">{money(x.amount)}</td><td className="tiny muted">{x.rides} ride{x.rides === 1 ? '' : 's'}</td></tr>)}
          </tbody></table>
        </>
      )}
    </section>
  );
}

function WaitlistPanel({ w }) {
  if (!w) return null;
  return (
    <Panel icon={<ListOrdered size={18} />} title={`Waitlist (${w.total})`}>
      {w.total === 0 ? <Empty>People outside the beta zone can join from the app. The sectors with the most sign-ups show first.</Empty> : (
        <>
          <table><thead><tr><th>Sector</th><th>Waiting</th><th>Can SMS</th></tr></thead><tbody>
            {w.bySector.map((x) => <tr key={x.sector}><td>{x.sector}</td><td><b>{x.count}</b></td><td>{x.withPhone}</td></tr>)}
          </tbody></table>
          <p className="tiny muted mt">Latest: {w.latest.slice(0, 5).map((x) => `${x.name ?? 'Guest'} (${x.sector}${x.role === 'driver' ? ', wants to drive' : ''})`).join(' · ')}</p>
        </>
      )}
    </Panel>
  );
}

function Panel({ icon, title, children, tone }) {
  return (
    <section className="card">
      <div className="row mb"><span className={cx('icon-bubble', tone)} style={{ width: 34, height: 34, flexBasis: 34 }}>{icon}</span><h2 style={{ fontSize: 17 }}>{title}</h2></div>
      {children}
    </section>
  );
}
const Empty = ({ children }) => <p className="small muted">{children}</p>;
