import { useEffect, useState } from 'react';
import { ArrowRight, BadgeCheck, MessageSquareLock, Sparkles } from 'lucide-react';
import { api, apiBase, localStore, LIVE, openLegal } from '../api.js';
import { useDeviceZone, WaitlistCard } from '../Zone.jsx';
import { Sheet, TopBar, Steps, useApp } from '../ui.jsx';
import { Onboarding } from './Onboarding.jsx';
import { VehicleIcon } from '../vehicles.jsx';

const DEMO_USERS = [
  { id: 'r1', name: 'Ayesha', what: 'Rider · verified · has a trusted contact' },
  { id: 'r2', name: 'Mehwish', what: 'Rider · not verified yet' },
  { id: 'd1', name: 'Sana', what: 'Driver · car · approved' },
  { id: 'd2', name: 'Fatima', what: 'Driver · car · approved' },
  { id: 'd4', name: 'Zainab', what: 'Driver · bike · approved' },
  { id: 'd5', name: 'Maryam', what: 'Driver · scooty · approved' },
  { id: 'd6', name: 'Hira', what: 'Driver · bicycle · approved' },
  { id: 'd7', name: 'Amna', what: 'Driver · premium car · approved' },
  { id: 'd3', name: 'Hina', what: 'Driver · documents being checked' },
];

export function Welcome({ onSignedIn }) {
  const [step, setStep] = useState('hello'); // hello -> phone -> code
  const [role, setRole] = useState('rider');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState(null);
  const [demoCode, setDemoCode] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const [intro, setIntro] = useState(() => !localStore.get('wr.onboarded'));
  const [resendIn, setResendIn] = useState(0);
  const [zone, setZone] = useState(null);
  useEffect(() => { api('zone').then((r) => setZone(r.zone)).catch(() => {}); }, []);

  useEffect(() => {
    if (!resendIn) return undefined;
    const id = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  const [pinInfo, setPinInfo] = useState(null); // pilot: { exists, hasPin }
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  async function sendCode() {
    setBusy(true); setError(null);
    try {
      const r = await api('auth/start', { phone });
      if (LIVE) { setSentTo(r.phone); setPinInfo(r); setPin(''); setPin2(''); setCode(''); setStep('pin'); if (r.code) setResendIn(45); return; }
      setSentTo(r.phone); setDemoCode(r.demoCode); setStep('code'); setResendIn(30);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function checkPin(e) {
    e.preventDefault();
    const creating = !pinInfo.hasPin;
    if (creating && pin !== pin2) { setError('The two PINs are different. Try again.'); setPin2(''); return; }
    setBusy(true); setError(null);
    try {
      const r = await api('auth/pin', { phone: sentTo, pin, role, code: pinInfo.code ? code : undefined });
      onSignedIn(r.userId, r.token);
    } catch (err) { setError(err.message); setPin(''); setPin2(''); } finally { setBusy(false); }
  }
  async function checkCode(c = code) {
    setBusy(true); setError(null);
    try {
      const r = await api('auth/verify', { phone: sentTo, code: c, role });
      onSignedIn(r.userId);
    } catch (e) { setError(e.message); setCode(''); } finally { setBusy(false); }
  }

  if (intro) return <Onboarding onDone={() => { localStore.set('wr.onboarded', '1'); setIntro(false); }} />;

  if (step === 'hello') {
    const start = (r) => { setRole(r); setStep('phone'); };
    return (
      <div className="start">
        <div className="between">
          <div className="row" style={{ gap: 8 }}>
            <span className="logo-mark sm">N</span>
            <b style={{ fontSize: 18, letterSpacing: '-0.02em' }}>Nisa</b>
          </div>
          <span className="badge"><BadgeCheck size={13} /> Women only</span>
        </div>

        <div className="start-stage">
          <span className="onb-blob" aria-hidden />
          <img src={`${import.meta.env.BASE_URL}onboarding/onb-friends.webp`} alt="Two women standing by a car, one waving" draggable={false} />
        </div>

        <div>
          <h1 className="start-title">Lahore's ride app<br /><span className="hl">for women.</span></h1>
          <p className="muted" style={{ marginTop: 6 }}>How do you want to start? You can switch any time.</p>
        </div>

        <div className="role-grid">
          <button className="role-card" onClick={() => start('rider')}>
            <VehicleIcon type="scooty" size={64} />
            <b>I need a ride</b>
            <span className="tiny muted">Book in a few taps</span>
            <span className="go"><ArrowRight size={18} /></span>
          </button>
          <button className="role-card dark" onClick={() => start('driver')}>
            <VehicleIcon type="car" size={64} />
            <b>I want to drive</b>
            <span className="tiny">Earn on your own time</span>
            <span className="go"><ArrowRight size={18} /></span>
          </button>
        </div>

        <div className="center stack-sm" style={{ gap: 2 }}>
          {zone?.polygon && <button className="link-btn" onClick={() => { setRole('rider'); setStep('zone'); }}>Not at {zone.short}? Join the waitlist</button>}
          {!LIVE && <button className="link-btn" onClick={() => setDemo(true)}><Sparkles size={14} /> Open a demo account</button>}
          <button className="link-btn tiny muted" onClick={() => setIntro(true)}>See how Nisa works</button>
        </div>
        <Sheet open={demo} onClose={() => setDemo(false)} title="Demo accounts">
          <p className="muted small mb">Ready-made people for trying the prototype.</p>
          {apiBase() && <ServerSetting />}
          <div className="list">
            {DEMO_USERS.map((u) => (
              <button key={u.id} className="list-item" onClick={() => onSignedIn(u.id)}>
                <span className="grow"><b style={{ display: 'block' }}>{u.name}</b><span className="small muted">{u.what}</span></span>
              </button>
            ))}
          </div>
        </Sheet>
      </div>
    );
  }

  if (step === 'zone') return <ZoneStep zone={zone} onInside={() => setStep('phone')} onBack={() => setStep('hello')} />;

  return (
    <div className="shell no-nav">
      <TopBar onBack={() => { setStep(step === 'code' || step === 'pin' ? 'phone' : 'hello'); setError(null); }} title={role === 'driver' ? 'Drive with us' : 'Ride with us'} />
      <div className="page">
        <Steps total={4} at={step === 'phone' ? 0 : 1} />
        {step === 'phone' ? (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); sendCode(); }}>
            <h1>Your mobile number</h1>
            <p className="muted">{LIVE ? 'You sign in with your number and a 6-digit PIN. New numbers get a code by SMS first.' : 'We send a 6-digit code by SMS.'} <b>Drivers and riders never see your number.</b> All calls and messages stay inside the app.</p>
            <label className="field"><span>Mobile number</span>
              <div className="row" style={{ gap: 8 }}>
                <span className="input" style={{ width: 'auto', display: 'grid', placeItems: 'center', fontWeight: 700, whiteSpace: 'nowrap' }}>🇵🇰 +92</span>
                <input className="input" inputMode="tel" autoComplete="tel" placeholder="300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus aria-invalid={Boolean(error)} />
              </div>
            </label>
            {error && <p className="small" style={{ color: 'var(--danger)' }} role="alert">{error}</p>}
            <button className="btn" disabled={busy || phone.replace(/\D/g, '').length < 10}>{busy ? (LIVE ? 'Checking…' : 'Sending…') : (LIVE ? 'Continue' : 'Send code')}</button>
            <p className="tiny muted center">By continuing you agree to the <button type="button" className="link-btn tiny" style={{ padding: 0 }} onClick={() => openLegal('terms')}>Terms</button> and <button type="button" className="link-btn tiny" style={{ padding: 0 }} onClick={() => openLegal('privacy')}>Privacy Policy</button>. Only women aged 18+ can use this app.</p>
          </form>
        ) : step === 'pin' ? (
          <form className="stack" onSubmit={checkPin}>
            <h1>{pinInfo.hasPin ? 'Enter your PIN' : 'Choose a 6-digit PIN'}</h1>
            <p className="muted">{pinInfo.hasPin
              ? <>For <b>{sentTo}</b>.</>
              : <>{pinInfo.exists ? 'Your PIN was reset. ' : ''}You'll use it to sign in on <b>{sentTo}</b>. Don't share it with anyone, not even us.</>}</p>
            {pinInfo.code && (
              <label className="field"><span>Code we sent by SMS to {sentTo}</span>
                <input className="input otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} aria-label="6-digit SMS code"
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
                <button type="button" className="link-btn tiny" disabled={resendIn > 0 || busy} onClick={sendCode}>{resendIn > 0 ? `No SMS? Send again in ${resendIn}s` : 'Send the code again'}</button>
              </label>
            )}
            {pinInfo.code && <span className="small strong muted" style={{ marginBottom: -6 }}>Your new 6-digit PIN</span>}
            <input className="input otp" type="password" inputMode="numeric" autoComplete={pinInfo.hasPin ? 'current-password' : 'new-password'} maxLength={6} value={pin} aria-label="6-digit PIN"
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} autoFocus={!pinInfo.code} aria-invalid={Boolean(error)} />
            {!pinInfo.hasPin && (
              <label className="field"><span>Type it again</span>
                <input className="input otp" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin2} aria-label="Repeat PIN"
                  onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} />
              </label>
            )}
            {error && <p className="small" style={{ color: 'var(--danger)' }} role="alert">{error}</p>}
            <button className="btn" disabled={busy || pin.length !== 6 || (!pinInfo.hasPin && pin2.length !== 6) || (pinInfo.code && code.length !== 6)}>{busy ? 'Checking…' : 'Continue'}</button>
            {pinInfo.hasPin && <p className="tiny muted center">Forgot your PIN? Visit the sign-up desk with your CNIC and we'll reset it.</p>}
          </form>
        ) : (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); checkCode(); }}>
            <h1>Enter the code</h1>
            <p className="muted">Sent to <b>{sentTo}</b>.</p>
            {demoCode && <div className="banner"><MessageSquareLock size={20} /><div className="small">Prototype: no real SMS is sent. Your code is <b>{demoCode}</b>.</div></div>}
            <input className="input otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} aria-label="6-digit code"
              onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setCode(v); if (v.length === 6) checkCode(v); }} autoFocus aria-invalid={Boolean(error)} />
            {error && <p className="small" style={{ color: 'var(--danger)' }} role="alert">{error}</p>}
            <button className="btn" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Continue'}</button>
            <button type="button" className="link-btn" disabled={resendIn > 0} onClick={sendCode}>{resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}</button>
          </form>
        )}
      </div>
    </div>
  );
}

export function NameStep() {
  const { act, me } = useApp();
  const [name, setName] = useState('');
  return (
    <div className="shell no-nav">
      <TopBar title={me.role === 'driver' ? 'Drive with us' : 'Ride with us'} />
      <form className="page stack" onSubmit={(e) => { e.preventDefault(); act('profile', { name }); }}>
        <Steps total={4} at={2} />
        <h1>What should we call you?</h1>
        <p className="muted">Only your <b>first name</b> is shown to {me.role === 'driver' ? 'riders' : 'drivers'}. It must match your CNIC for the check in the next step.</p>
        <label className="field"><span>First name</span>
          <input className="input" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="e.g. Ayesha" />
        </label>
        <button className="btn" disabled={name.trim().length < 2}>Continue</button>
      </form>
    </div>
  );
}

/** Test app only: the prototype server's address on the Wi-Fi (shown when the app isn't served by it). */
function ServerSetting() {
  const [value, setValue] = useState(apiBase());
  const [status, setStatus] = useState(null);
  async function save() {
    const v = value.trim().replace(/\/$/, '');
    localStore.set('wr.api', v);
    try {
      const r = await fetch(`${v}/api/health`);
      setStatus(r.ok ? 'Connected. Tap a demo account below.' : 'The server answered with an error.');
    } catch {
      setStatus('Could not reach it. Same Wi-Fi? Is run-for-phone.cmd open on the PC?');
    }
  }
  return (
    <div className="card mb">
      <label className="field"><span>Prototype server (your PC on this Wi-Fi)</span>
        <input className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="http://192.168.0.110:8787" inputMode="url" />
      </label>
      <button className="btn sm mt" onClick={save}>Save and test</button>
      {status && <p className="small mt">{status}</p>}
    </div>
  );
}

/** Waitlist without an account (from the welcome screen). Anyone on campus is sent on to sign up. */
function ZoneStep({ zone, onInside, onBack }) {
  const device = useDeviceZone(zone);
  useEffect(() => { if (device.status === 'inside') onInside(); }, [device.status]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="shell no-nav">
      <TopBar onBack={onBack} title="Join the waitlist" />
      <div className="page">
        <WaitlistCard zone={zone} device={device.status === 'off' ? { ...device, status: 'outside' } : device} />
        <button className="link-btn mt" style={{ width: '100%' }} onClick={onInside}>I'm at {zone.short}: sign up now</button>
      </div>
    </div>
  );
}
