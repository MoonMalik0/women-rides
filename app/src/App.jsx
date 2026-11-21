import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Bell, CarFront, Home, ListChecks, LogOut, ShieldCheck, UserRound, Wallet, X } from 'lucide-react';
import { api, getSession, setSession, useLive, localStore, LIVE, closeLive } from './api.js';
import { AppCtx, Avatar, Celebrate, ColourPicker, NavCtx, Segmented, useApp, useNav } from './ui.jsx';
import { VehicleIcon } from './vehicles.jsx';
import { applyTheme, cx } from './lib.js';
import { Welcome, NameStep } from './screens/Auth.jsx';
import { Verify, DriverApply, Paused } from './screens/Verify.jsx';
import { RiderHome } from './screens/RiderHome.jsx';
import { Offers } from './screens/Offers.jsx';
import { Trip } from './screens/Trip.jsx';
import { RateTrip } from './screens/Rate.jsx';
import { DriverHome, Earnings } from './screens/DriverHome.jsx';
import { Activity } from './screens/Activity.jsx';
import { Safety } from './screens/Safety.jsx';
import { Account } from './screens/Account.jsx';
import { Track } from './screens/Track.jsx';
import { Admin } from './screens/Admin.jsx';
import { DriverGps } from './gps.jsx';
import { registerForPush } from './push.js';

export default function App() {
  const path = location.pathname;
  useEffect(() => {
    const choice = localStore.get('wr.theme') || 'system';
    applyTheme(choice);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const on = () => applyTheme(localStore.get('wr.theme') || 'system');
    mq?.addEventListener?.('change', on);
    return () => mq?.removeEventListener?.('change', on);
  }, []);
  if (path.startsWith('/track/')) return <Track token={path.split('/')[2]} />;
  if (path.startsWith('/admin')) return <Admin />;
  return <PhoneApp />;
}

function PhoneApp() {
  const [as, setAs] = useState(getSession);
  const signIn = (id, token) => { setSession(id, token); setAs(id); };
  const signOut = useCallback(() => {
    if (LIVE) { api('auth/signout', {}).catch(() => {}); closeLive(); }
    setSession(null); setAs(null);
  }, []);
  useEffect(() => {
    const out = () => { closeLive(); setSession(null); setAs(null); };
    window.addEventListener('wr:signed-out', out);
    return () => window.removeEventListener('wr:signed-out', out);
  }, []);
  if (!as) return <Welcome onSignedIn={signIn} />;
  return <Signed key={as} as={as} signOut={signOut} />;
}

function Signed({ as, signOut }) {
  const { data: snap, error, reload } = useLive(`state?as=${encodeURIComponent(as)}`);
  useEffect(() => { if (LIVE) registerForPush(); }, [as]); // phone notifications for this person
  const [toastMsg, setToast] = useState(null);
  const [celebrate, setCelebrate] = useState(null);
  const toastTimer = useRef(null);

  const toast = useCallback((text, tone) => {
    setToast({ text, tone });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3400);
  }, []);

  const act = useCallback(async (path, body = {}, okMsg) => {
    try {
      const r = await api(path, body, as);
      if (okMsg) toast(okMsg);
      reload();
      return r;
    } catch (e) {
      toast(e.message, 'error');
      return null;
    }
  }, [as, reload, toast]);

  useEffect(() => { if (error?.code === 'unknown_user') signOut(); }, [error, signOut]);

  // Celebrate the moments that matter: verified, driver approved.
  const prev = useRef(null);
  useEffect(() => {
    if (!snap) return;
    const p = prev.current;
    const v = snap.me.verification.status, d = snap.me.driver?.documentsStatus;
    if (p && p.v === 'pending' && v === 'approved') setCelebrate({ title: 'You are verified!', body: 'Welcome to a women-only ride community. Every rider and driver here passed the same ID and selfie check.' });
    if (p && p.d === 'pending' && d === 'approved') setCelebrate({ title: 'You can drive now!', body: 'Your documents are approved. Go online whenever you are ready, and stop whenever you like.' });
    prev.current = { v, d };
  }, [snap]);

  const ctx = useMemo(() => snap && ({
    snap, me: snap.me, as, act, toast, reload, signOut, skew: snap.now - Date.now(), isDriver: snap.me.role === 'driver',
  }), [snap, as, act, toast, reload, signOut]);

  if (!snap) {
    return <div className="shell no-nav center" style={{ paddingTop: 120 }}>{error ? <p className="muted">{LIVE ? "Can't reach Nisa. Check your internet connection." : "Can't reach the server. Is the prototype running?"}</p> : <p className="muted">Loading…</p>}</div>;
  }

  let screen;
  const me = snap.me;
  if (!me.name) screen = <NameStep />;
  else if (me.suspended) screen = <Paused />;
  else if (me.verification.status !== 'approved') screen = <Verify />;
  else if (me.role === 'driver' && me.driver?.documentsStatus !== 'approved') screen = <DriverApply />;
  else screen = <Main />;

  return (
    <AppCtx.Provider value={ctx}>
      {screen}
      {LIVE && snap.driver?.online && <DriverGps />}
      <PushBanners toastMsg={toastMsg} closeToast={() => setToast(null)} />
      <Celebrate open={Boolean(celebrate)} title={celebrate?.title} onClose={() => setCelebrate(null)} cta="Let's go">{celebrate?.body}</Celebrate>
    </AppCtx.Provider>
  );
}

function Main() {
  const { snap, isDriver } = useApp();
  const [tab, setTab] = useState('home');
  const [menu, setMenu] = useState(false);
  const nav = useMemo(() => ({ tab, go: (t) => { setTab(t); setMenu(false); window.scrollTo(0, 0); }, openMenu: () => setMenu(true) }), [tab]);
  const trip = snap.trip;
  if (trip && trip.status === 'completed') return <RateTrip />;
  if (trip && trip.status !== 'cancelled') return <Trip />;
  if (!isDriver && snap.request) return <Offers />;

  const body = {
    home: isDriver ? <DriverHome goTab={nav.go} /> : <RiderHome goTab={nav.go} />,
    earnings: <Earnings />,
    activity: <Activity />,
    safety: <Safety />,
    account: <Account />,
  }[tab] ?? null;
  return (
    <NavCtx.Provider value={nav}>
      <div className={cx('shell', 'no-tabs', tab === 'home' && 'is-home')}>{body}</div>
      <SideMenu open={menu} onClose={() => setMenu(false)} />
    </NavCtx.Provider>
  );
}

/** Side menu: who she is, switch between riding and driving, pages, her colour, light/dark. */
function SideMenu({ open, onClose }) {
  const { snap, me, act, isDriver, signOut } = useApp();
  const { tab, go } = useNav();
  const [theme, setTheme] = useState(() => localStore.get('wr.theme') || 'system');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);
  if (!open) return null;
  const pendingCases = snap.cases.some((c) => c.status !== 'resolved');
  const items = [
    { id: 'home', label: isDriver ? 'Drive' : 'Ride', icon: isDriver ? CarFront : Home },
    isDriver ? { id: 'earnings', label: 'Earnings', icon: Wallet } : { id: 'activity', label: 'My trips', icon: ListChecks },
    { id: 'safety', label: 'Safety', icon: ShieldCheck, dot: pendingCases },
    { id: 'account', label: 'Account', icon: UserRound },
  ];
  const offlineFirst = isDriver && snap.driver?.online;
  const docs = me.driver?.documentsStatus;
  const switchTo = isDriver ? 'rider' : 'driver';
  async function doSwitch() {
    setBusy(true);
    const r = await act('role', { role: switchTo }, switchTo === 'driver' ? (docs === 'approved' ? 'Driver mode on' : "Let's set up driving") : 'Rider mode on');
    setBusy(false);
    if (r) go('home');
  }
  const changeTheme = (v) => { setTheme(v); localStore.set('wr.theme', v); applyTheme(v); };
  return (
    <div className="drawer-scrim" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Menu" onClick={(e) => e.stopPropagation()}>
        <div className="between">
          <div className="row" style={{ gap: 12 }}>
            <Avatar name={me.name} id={me.id} verified />
            <div><b style={{ fontSize: 17 }}>{me.name}</b><div className="tiny muted">{me.rating == null ? 'New' : `★ ${Number(me.rating).toFixed(1)}`} · {isDriver ? 'Driver' : 'Rider'}</div></div>
          </div>
          <button className="icon-btn" aria-label="Close menu" onClick={onClose}><X size={20} /></button>
        </div>

        <button className="switch-cta" disabled={busy || offlineFirst} onClick={doSwitch}>
          <VehicleIcon type={isDriver ? 'scooty' : me.driver?.vehicleType ?? 'car'} size={60} />
          <span className="grow">
            <span className="tiny strong" style={{ opacity: 0.75, display: 'block' }}>{isDriver ? 'Need a ride?' : docs === 'approved' ? 'Ready to earn?' : 'Earn on your own time'}</span>
            <b style={{ display: 'block', fontSize: 17 }}>{busy ? 'Switching…' : isDriver ? 'Switch to riding' : 'Switch to driving'}</b>
            {offlineFirst && <span className="tiny" style={{ display: 'block' }}>Go offline first</span>}
          </span>
          <span className="go"><ArrowRight size={20} /></span>
        </button>

        <nav className="drawer-nav" aria-label="Pages">
          {items.map((t) => (
            <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
              <t.icon size={20} /> <span className="grow">{t.label}</span>{t.dot && <i className="nav-dot" aria-label="Update" />}
            </button>
          ))}
        </nav>

        <div className="drawer-sect">
          <div className="tiny strong muted">Your colour</div>
          <ColourPicker />
        </div>
        <div className="drawer-sect">
          <div className="tiny strong muted">Light or dark</div>
          <Segmented value={theme} onChange={changeTheme} label="Light or dark" options={[{ value: 'system', label: 'Auto' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        </div>
        <button className="drawer-out" onClick={signOut}><LogOut size={18} /> Sign out</button>
      </aside>
    </div>
  );
}

/** Phone-style notification banners (stand-in for push notifications), plus the app's short messages. */
function PushBanners({ toastMsg, closeToast }) {
  const { snap } = useApp();
  const seen = useRef(null);
  const [shown, setShown] = useState([]);
  useEffect(() => {
    const list = snap.notifications;
    if (seen.current === null) { seen.current = new Set(list.map((n) => n.id)); return; }
    const fresh = list.filter((n) => !seen.current.has(n.id));
    fresh.forEach((n) => seen.current.add(n.id));
    if (!fresh.length) return;
    setShown((s) => [...s, ...fresh].slice(-3));
    for (const n of fresh) setTimeout(() => setShown((s) => s.filter((x) => x.id !== n.id)), n.kind === 'danger' ? 9000 : 5000);
  }, [snap.notifications]);
  if (!shown.length && !toastMsg) return null;
  return (
    <div className="push-stack" aria-live="polite">
      {toastMsg && <button className={cx('toast', toastMsg.tone === 'error' && 'error')} role="status" onClick={closeToast}>{toastMsg.text}</button>}
      {shown.map((n) => (
        <button key={n.id} className={cx('push', n.kind === 'danger' && 'danger')} onClick={() => setShown((s) => s.filter((x) => x.id !== n.id))}>
          <span className="app-icon"><Bell size={16} /></span>
          <span className="grow">{n.text}</span>
        </button>
      ))}
    </div>
  );
}
