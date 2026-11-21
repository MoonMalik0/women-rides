import { useState } from 'react';
import { BadgeCheck, Camera, Check, FileText, IdCard, LogOut, ScanFace, ShieldCheck, Clock, PauseCircle, LifeBuoy } from 'lucide-react';
import { Mascot } from '../Mascot.jsx';
import { Banner, Steps, TopBar, useApp } from '../ui.jsx';
import { cx } from '../lib.js';
import { LIVE } from '../api.js';
import { PhotoTile } from '../PhotoCapture.jsx';
import { VEHICLE_LIST, VehicleIcon, exampleModel, licenceText, vehicleLabel, vehicleOf } from '../vehicles.jsx';

// ------------------------------------------------------ women-only ID check
export function Verify() {
  return LIVE ? <DeskVerify /> : <AppVerify />;
}

/** Pilot: she sends CNIC photos, a selfie and her CNIC number; a staff member checks them by hand. */
function DeskVerify() {
  const { me, snap, act, signOut, toast, reload } = useApp();
  const v = me.verification;
  const [have, setHave] = useState(() => new Set(me.photos ?? []));
  const [cnic, setCnic] = useState('');
  const auto = Boolean(snap.features?.autoId);
  const [method, setMethod] = useState(auto ? 'auto' : 'desk');
  const [step, setStep] = useState(0); // 0 intro, 1 photos (desk) / skipped (auto), 2 number
  const [busy, setBusy] = useState(false);
  const openCheck = (url) => { if (url) window.open(url, '_blank', 'noopener'); };
  const got = (k) => { setHave((s) => new Set([...s, k])); };
  const cnicDigits = cnic.replace(/\D/g, '');
  const formatCnic = (d) => [d.slice(0, 5), d.slice(5, 12), d.slice(12, 13)].filter(Boolean).join('-');

  if (v.status === 'pending' && v.provider === 'didit') {
    return (
      <div className="shell no-nav">
        <TopBar title="Verification" right={<button className="icon-btn" aria-label="Sign out" onClick={signOut}><LogOut size={18} /></button>} />
        <div className="page center stack" style={{ paddingTop: 16 }}>
          <div className="pulse"><ScanFace size={40} /></div>
          <h1>{v.url ? 'Finish your ID check' : "We're checking your ID"}</h1>
          <p className="muted">{v.url
            ? 'The check opens on a secure page from our ID partner, Didit. Hold your CNIC up to the camera, then take a short live selfie. It takes about 2 minutes.'
            : 'Almost done. This screen changes by itself when the result is in.'}</p>
          {v.note && <Banner tone="warn" title="Note">{v.note}</Banner>}
          {v.url && <button className="btn" onClick={() => openCheck(v.url)}><IdCard size={18} /> Open the secure check</button>}
          <p className="tiny muted">Didit keeps the photos, not Nisa. We only get "verified" or "not verified".</p>
        </div>
      </div>
    );
  }
  if (v.status === 'pending') {
    return (
      <div className="shell no-nav">
        <TopBar title="Verification" right={<button className="icon-btn" aria-label="Sign out" onClick={signOut}><LogOut size={18} /></button>} />
        <div className="page center stack" style={{ paddingTop: 16 }}>
          <div className="pulse"><ScanFace size={40} /></div>
          <h1>We're checking your ID</h1>
          <p className="muted">A member of our safety team (a woman) looks at your photos by hand. This usually takes a few hours. This screen changes by itself when you're approved.</p>
          <div className="card soft" style={{ textAlign: 'left' }}>
            <ul className="checklist">
              <li><Check size={18} color="var(--ok)" /> CNIC photos received</li>
              <li><Check size={18} color="var(--ok)" /> Selfie received</li>
              <li><Clock size={18} color="var(--brand-text)" /> Waiting for a staff member</li>
            </ul>
          </div>
          <p className="small muted">At the sign-up desk? Show this code to be approved now: <b>{v.ref}</b></p>
        </div>
      </div>
    );
  }
  if (v.status === 'rejected') {
    return (
      <div className="shell no-nav">
        <TopBar title="Verification" />
        <div className="page center stack" style={{ paddingTop: 12 }}>
          <Mascot pose="worried" size={120} />
          <h1>We couldn't verify you</h1>
          <p className="muted">This app is only for women. If you think this is a mistake, please visit the sign-up desk with your CNIC.</p>
          <button className="btn quiet" onClick={signOut}>Sign out</button>
        </div>
      </div>
    );
  }

  const shots = [
    { k: 'cnicFront', label: 'CNIC front', sub: 'Whole card in the photo, no glare', icon: IdCard },
    { k: 'cnicBack', label: 'CNIC back', sub: 'Whole card in the photo, no glare', icon: IdCard },
    { k: 'selfie', label: 'Selfie', sub: 'Your face, clearly, without sunglasses', icon: ScanFace, selfie: true },
  ];
  const allPhotos = shots.every((x) => have.has(x.k));

  async function send() {
    setBusy(true);
    const r = await act('verification/start', { cnic: cnicDigits, method });
    setBusy(false);
    if (r) { if (r.url) openCheck(r.url); reload(); }
  }

  return (
    <div className="shell no-nav">
      <TopBar title="Verify you're a woman" onBack={step > 0 ? () => setStep(method === 'auto' && step === 2 ? 0 : step - 1) : undefined}
        right={step === 0 && <button className="icon-btn" aria-label="Sign out" onClick={signOut}><LogOut size={18} /></button>} />
      <div className="page stack">
        <Steps total={method === 'auto' ? 2 : 3} at={method === 'auto' && step === 2 ? 1 : step} />
        {v.note && step === 0 && <Banner tone="warn" title="Please send your ID again">{v.note}</Banner>}
        {step === 0 && (
          <>
            <div className="center"><Mascot pose="hero" size={110} /></div>
            <h1>One quick check keeps everyone safe</h1>
            <p className="muted">Everyone, {me.role === 'driver' ? 'every rider you pick up included' : 'every driver included'}, passes this same check. It's what makes this a <b>women-only</b> app you can trust.</p>
            <div className="list">
              <div className="list-item"><span className="icon-bubble"><IdCard size={20} /></span><span className="grow"><b>Photos of your CNIC</b><br /><span className="small muted">Front and back</span></span></div>
              <div className="list-item"><span className="icon-bubble"><ScanFace size={20} /></span><span className="grow"><b>A selfie</b><br /><span className="small muted">So we can match your face to the card</span></span></div>
            </div>
            <Banner icon={<ShieldCheck size={18} />} title="Your privacy">{auto
              ? <>The check runs on a secure page from our ID partner, <b>Didit</b>. Nisa never keeps your photos. We keep only the result.</>
              : <>Only our safety team (all women) sees your photos. They are <b>deleted as soon as we decide</b>. We keep only the result.</>}</Banner>
            {auto
              ? <>
                <button className="btn" onClick={() => { setMethod('auto'); setStep(2); }}>Start the check (about 2 minutes)</button>
                <button className="link-btn" onClick={() => { setMethod('desk'); setStep(1); }}>Or send photos for our team to check by hand</button>
              </>
              : <button className="btn" onClick={() => setStep(1)}>Start (about 2 minutes)</button>}
          </>
        )}
        {step === 1 && (
          <>
            <h1>Take 3 photos</h1>
            <p className="muted">Use good light and hold the phone steady.</p>
            {shots.map((x) => <PhotoTile key={x.k} kind={x.k} label={x.label} sub={x.sub} icon={x.icon} selfie={x.selfie} done={have.has(x.k)} onDone={got} onError={(m) => toast(m, 'error')} />)}
            <button className="btn" disabled={!allPhotos} onClick={() => setStep(2)}>Continue</button>
          </>
        )}
        {step === 2 && (
          <>
            <h1>Your CNIC number</h1>
            <p className="muted">The 13 digits on the front of your card. We use it to make sure each person has only one account.</p>
            <label className="field"><span>CNIC number</span>
              <input className="input" inputMode="numeric" autoComplete="off" placeholder="35202-1234567-8" value={formatCnic(cnicDigits)} maxLength={15}
                onChange={(e) => setCnic(e.target.value.replace(/\D/g, '').slice(0, 13))} style={{ fontWeight: 800, letterSpacing: '.06em' }} autoFocus />
            </label>
            <button className="btn" disabled={busy || cnicDigits.length !== 13} onClick={send}>{busy ? 'Sending…' : method === 'auto' ? 'Continue to the secure check' : 'Send for checking'}</button>
          </>
        )}
      </div>
    </div>
  );
}

function AppVerify() {
  const { me, act, signOut } = useApp();
  const status = me.verification.status;
  const [step, setStep] = useState(0); // 0 intro, 1 front, 2 back, 3 selfie, 4 review
  const [shots, setShots] = useState({});
  const [scanning, setScanning] = useState(false);

  if (status === 'pending') {
    return (
      <div className="shell no-nav">
        <TopBar title="Verification" right={<button className="icon-btn" aria-label="Sign out" onClick={signOut}><LogOut size={18} /></button>} />
        <div className="page center stack" style={{ paddingTop: 24 }}>
          <div className="pulse"><ScanFace size={40} /></div>
          <h1>Checking your ID…</h1>
          <p className="muted">This usually takes under 5 minutes. You can close the app. We'll send you a notification.</p>
          <div className="card soft" style={{ textAlign: 'left' }}>
            <ul className="checklist">
              <li><Check size={18} color="var(--ok)" /> CNIC photos received</li>
              <li><Check size={18} color="var(--ok)" /> Live selfie received</li>
              <li><Clock size={18} color="var(--brand-text)" /> Matching your face to your CNIC</li>
            </ul>
          </div>
        </div>
      </div>
    );
  }
  if (status === 'rejected') {
    return (
      <div className="shell no-nav">
        <TopBar title="Verification" />
        <div className="page center stack" style={{ paddingTop: 12 }}>
          <Mascot pose="worried" size={120} />
          <h1>We couldn't verify you</h1>
          <p className="muted">This app is only for women, and we could not confirm eligibility from the ID check. If you think this is a mistake, our support team (all women) will look at it again.</p>
          <button className="btn"><LifeBuoy size={18} /> Contact support</button>
          <button className="btn quiet" onClick={signOut}>Sign out</button>
        </div>
      </div>
    );
  }

  const isDriver = me.role === 'driver';
  const total = 5;
  const next = () => setStep((s) => s + 1);
  const capture = (k) => setShots((s) => ({ ...s, [k]: true }));

  return (
    <div className="shell no-nav">
      <TopBar title="Verify you're a woman" onBack={step > 0 ? () => setStep(step - 1) : undefined}
        right={step === 0 && <button className="icon-btn" aria-label="Sign out" onClick={signOut}><LogOut size={18} /></button>} />
      <div className="page stack">
        <Steps total={total} at={step} />
        {step === 0 && (
          <>
            <div className="center"><Mascot pose="hero" size={120} /></div>
            <h1>One quick check keeps everyone safe</h1>
            <p className="muted">Everyone, {isDriver ? 'every rider you pick up included' : 'every driver included'}, passes this same check. It's what makes this a <b>women-only</b> app you can trust.</p>
            <div className="list">
              <div className="list-item"><span className="icon-bubble"><IdCard size={20} /></span><span className="grow"><b>Your CNIC</b><br /><span className="small muted">Front and back photos</span></span></div>
              <div className="list-item"><span className="icon-bubble"><ScanFace size={20} /></span><span className="grow"><b>A 10-second live selfie</b><br /><span className="small muted">Proves it's really you, not a photo</span></span></div>
            </div>
            <Banner icon={<ShieldCheck size={18} />} title="Your privacy">
              Photos go straight to our verification partner. We keep only the result (verified or not), never your ID photos.
            </Banner>
            <Banner tone="warn" icon={<FileText size={18} />} title="Prototype only">
              This is the planned automatic check (a verification partner, chosen later). The pilot app works differently: our safety team checks your CNIC photos and selfie by hand, or in person at the sign-up desk.
            </Banner>
            <button className="btn" onClick={next}>Start (about 2 minutes)</button>
          </>
        )}
        {(step === 1 || step === 2) && (
          <>
            <h1>{step === 1 ? 'Front of your CNIC' : 'Back of your CNIC'}</h1>
            <p className="muted">Place the card inside the frame, in good light, with no glare.</p>
            <div className="camera">
              <div className="frame" />
              {shots[step] ? <span className="row"><Check /> Photo looks clear</span> : <IdCard size={56} opacity={0.6} />}
            </div>
            {!shots[step]
              ? <button className="btn" onClick={() => capture(step)}><Camera size={18} /> Take photo</button>
              : <><button className="btn" onClick={next}>Use this photo</button><button className="btn quiet" onClick={() => setShots((s) => ({ ...s, [step]: false }))}>Retake</button></>}
          </>
        )}
        {step === 3 && (
          <>
            <h1>Live selfie</h1>
            <p className="muted">Remove sunglasses. If you wear a niqab, you'll be asked to lift it for a moment, <b>only the automated system sees it</b>.</p>
            <div className="camera face">
              <div className="frame" />
              {scanning && <div className="scan" />}
              {shots.selfie ? <span className="row"><Check /> Done</span> : <span className="small" style={{ position: 'absolute', bottom: 12 }}>{scanning ? 'Slowly turn your head left… then right' : 'Fit your face in the oval'}</span>}
            </div>
            {!shots.selfie
              ? <button className="btn" disabled={scanning} onClick={() => { setScanning(true); setTimeout(() => { setScanning(false); capture('selfie'); }, 2400); }}>{scanning ? 'Hold still…' : 'Start selfie'}</button>
              : <button className="btn" onClick={next}>Continue</button>}
          </>
        )}
        {step === 4 && (
          <>
            <h1>Ready to send</h1>
            <ul className="checklist card">
              <li><Check size={18} color="var(--ok)" /> CNIC front</li>
              <li><Check size={18} color="var(--ok)" /> CNIC back</li>
              <li><Check size={18} color="var(--ok)" /> Live selfie</li>
            </ul>
            <p className="small muted">Prototype: nothing leaves this computer. A pretend verification partner approves you after a few seconds.</p>
            <button className="btn" onClick={() => act('verification/start')}>Send for checking</button>
          </>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------ driver application
const CONDUCT = [
  'Never ask for or share phone numbers, social media or addresses',
  'Never contact a rider after the trip',
  'The agreed fare is final: never ask for more at pickup or drop-off',
  'Follow the route shown; tell the rider if you must change it',
  'Ask for the trip PIN before every ride',
  'Report any problem in the app; harassment means a permanent ban',
];

export function DriverApply() {
  const { me, act, signOut, toast } = useApp();
  const d = me.driver || {};
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ vehicleType: d.vehicleType || 'car', vehicle: d.vehicle || '', colour: d.colour || '', plate: d.plate || '',
    docs: LIVE ? Object.fromEntries((me.photos ?? []).map((k) => [k, true])) : {}, conductAccepted: false });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  if (d.documentsStatus === 'pending') {
    return (
      <div className="shell no-nav">
        <TopBar title="Driver application" right={<button className="icon-btn" aria-label="Sign out" onClick={signOut}><LogOut size={18} /></button>} />
        <div className="page stack center" style={{ paddingTop: 8 }}>
          <Mascot pose="sleepy" size={120} />
          <h1>We're checking your documents</h1>
          <p className="muted">{LIVE ? 'Usually within a day. This screen changes by itself when you are approved. We may ask to see your vehicle in person.' : "Usually within 24 hours. We'll notify you the moment you can go online."}</p>
          <div className="card" style={{ textAlign: 'left' }}>
            <div className="between"><span className="muted">Vehicle</span><b>{d.vehicle} · {d.colour}</b></div>
            {d.plate && <div className="between mt"><span className="muted">Number plate</span><span className="plate">{d.plate}</span></div>}
            <div className="between mt"><span className="muted">Type</span><b className="row" style={{ gap: 6 }}><VehicleIcon type={d.vehicleType} size={24} /> {vehicleLabel(d.vehicleType)}</b></div>
          </div>
          <Banner icon={<ShieldCheck size={18} />} title="While you wait">A 20-minute safety session is free for all new drivers: how to use SOS, the trip PIN, and what to do if a rider makes you uncomfortable.</Banner>
        </div>
      </div>
    );
  }

  const kind = vehicleOf(form.vehicleType);
  const docs = [
    { k: 'licence', label: 'Driving licence', sub: licenceText(kind.id), icon: IdCard },
    { k: 'registration', label: 'Vehicle registration', sub: 'Registration book or smart card', icon: FileText },
    { k: 'vehiclePhoto', label: `Photo of your ${kind.label.toLowerCase()}`, sub: kind.plate ? 'Number plate clearly visible' : 'Whole bicycle, clearly visible', icon: Camera },
  ].filter((x) => kind.docs.includes(x.k));
  const plateOk = !kind.plate || /^[A-Za-z]{2,4}[- ]?\d{1,4}$/.test(form.plate.trim());

  return (
    <div className="shell no-nav">
      <TopBar title="Become a driver" onBack={step > 0 ? () => setStep(step - 1) : undefined}
        right={step === 0 && <button className="icon-btn" aria-label="Sign out" onClick={signOut}><LogOut size={18} /></button>} />
      <div className="page stack">
        <Steps total={4} at={step} />
        {d.documentsStatus === 'rejected' && step === 0 && <Banner tone="warn" title="Please re-upload your documents">{d.reviewNote || 'Some photos were not clear enough.'}</Banner>}
        {step === 0 && (
          <>
            <h1>What will you drive?</h1>
            <p className="muted">Bicycles and scooties are great for short trips. Cars carry up to 3 passengers.</p>
            {VEHICLE_LIST.map((o) => (
              <button key={o.id} className={cx('doc-tile', form.vehicleType === o.id && 'done')} onClick={() => set({ vehicleType: o.id })} aria-pressed={form.vehicleType === o.id}>
                <span className="v3d-tile"><VehicleIcon type={o.id} size={48} /></span>
                <span className="grow"><b>{o.label}</b><br /><span className="small muted">{o.blurb} · {o.seats === 1 ? '1 passenger' : `up to ${o.seats} passengers`}{o.licence ? '' : ' · no licence needed'}</span></span>
                {form.vehicleType === o.id && <Check color="var(--ok)" />}
              </button>
            ))}
            <button className="btn" onClick={() => setStep(1)}>Continue</button>
            <button className="link-btn" onClick={() => act('role', { role: 'rider' }, 'Rider mode on')}>Not now, keep riding</button>
          </>
        )}
        {step === 1 && (
          <>
            <h1>Your vehicle</h1>
            <p className="muted">Riders see this to make sure they get on the right {kind.label.toLowerCase()}.</p>
            <label className="field"><span>Make and model</span><input className="input" value={form.vehicle} onChange={(e) => set({ vehicle: e.target.value })} placeholder={exampleModel(kind.id)} /></label>
            <label className="field"><span>Colour</span><input className="input" value={form.colour} onChange={(e) => set({ colour: e.target.value })} placeholder="e.g. White" /></label>
            {kind.plate && <label className="field"><span>Number plate</span><input className="input" value={form.plate} onChange={(e) => set({ plate: e.target.value.toUpperCase() })} placeholder="e.g. LEA-1234" style={{ fontWeight: 800, letterSpacing: '.06em' }} /></label>}
            <button className="btn" disabled={!form.vehicle.trim() || !form.colour.trim() || !plateOk} onClick={() => setStep(2)}>Continue</button>
          </>
        )}
        {step === 2 && (
          <>
            <h1>Documents</h1>
            <p className="muted">{LIVE ? 'Tap each one to take a photo. Our safety team (all women) checks them by hand and deletes the photos after deciding.' : 'Tap each one to take a photo. Our team (all women) checks them by hand.'}</p>
            {LIVE ? docs.map((x) => <PhotoTile key={x.k} kind={x.k} label={x.label} sub={x.sub} icon={x.icon} done={Boolean(form.docs[x.k])} onDone={(k) => set({ docs: { ...form.docs, [k]: true } })} onError={(m) => toast(m, 'error')} />)
              : docs.map((x) => (
              <button key={x.k} className={cx('doc-tile', form.docs[x.k] && 'done')} onClick={() => set({ docs: { ...form.docs, [x.k]: !form.docs[x.k] } })}>
                <span className={cx('icon-bubble', form.docs[x.k] && 'ok')}>{form.docs[x.k] ? <Check size={20} /> : <x.icon size={20} />}</span>
                <span className="grow"><b>{x.label}</b><br /><span className="small muted">{form.docs[x.k] ? (LIVE ? 'Ready to show at the desk' : 'Photo added · tap to retake') : x.sub}</span></span>
              </button>
            ))}
            <button className="btn" disabled={!docs.every((x) => form.docs[x.k])} onClick={() => setStep(3)}>Continue</button>
          </>
        )}
        {step === 3 && (
          <>
            <h1>Our code of conduct</h1>
            <p className="muted">These rules protect you and your riders. Breaking them can mean removal from the app.</p>
            <ul className="checklist card">
              {CONDUCT.map((c) => <li key={c} style={{ alignItems: 'flex-start' }}><BadgeCheck size={18} color="var(--brand-text)" style={{ flex: '0 0 18px', marginTop: 2 }} /> <span>{c}</span></li>)}
            </ul>
            <label className="check"><input type="checkbox" checked={form.conductAccepted} onChange={(e) => set({ conductAccepted: e.target.checked })} /> I have read and agree to the code of conduct</label>
            <button className="btn" disabled={!form.conductAccepted} onClick={() => act('driver/apply', form, 'Application sent')}>Send application</button>
          </>
        )}
      </div>
    </div>
  );
}

export function Paused() {
  const { signOut, me } = useApp();
  if (me.suspendedReason === 'removed') {
    return (
      <div className="shell no-nav">
        <TopBar title="Account closed" />
        <div className="page stack center" style={{ paddingTop: 12 }}>
          <span className="icon-bubble warn" style={{ width: 72, height: 72, margin: '0 auto' }}><PauseCircle size={36} /></span>
          <h1>This account has been closed</h1>
          <p className="muted">Our safety team closed this account. If you think this is a mistake, please contact the Nisa team.</p>
          <button className="btn quiet" onClick={signOut}>Sign out</button>
        </div>
      </div>
    );
  }
  return (
    <div className="shell no-nav">
      <TopBar title="Account paused" />
      <div className="page stack center" style={{ paddingTop: 12 }}>
        <span className="icon-bubble warn" style={{ width: 72, height: 72, margin: '0 auto' }}><PauseCircle size={36} /></span>
        <h1>Your account is paused</h1>
        <p className="muted">A report about a recent trip is being reviewed by our safety team. This usually takes less than 24 hours. You can't take or offer rides until then.</p>
        <button className="btn"><LifeBuoy size={18} /> Contact support</button>
        <button className="btn quiet" onClick={signOut}>Sign out</button>
      </div>
    </div>
  );
}
