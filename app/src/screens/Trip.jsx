import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, BadgeCheck, Ban, Check, Flag, Lock, MessageCircle, Navigation, Phone, Send, Share2, ShieldAlert, Siren, StickyNote, Users, Wallet, X,
} from 'lucide-react';
import { MapView } from '../MapView.jsx';
import { apiBase, LIVE } from '../api.js';
import { SendToContacts, fullLink } from '../Reach.jsx';
import { currentPosition } from '../gps.jsx';
import { Avatar, Banner, Confirm, Rating, Sheet, useApp } from '../ui.jsx';
import { cx, mmss, money, time, useCountdown } from '../lib.js';
import { ReportSheet } from './Safety.jsx';
import { VehicleIcon, vehicleLabel } from '../vehicles.jsx';

export function Trip() {
  const { snap, isDriver } = useApp();
  const t = snap.trip;
  const [sheet, setSheet] = useState(null); // chat | share | cancel | report | sos
  const other = isDriver ? t.rider : t.driver;
  const unread = useUnread(t, snap.me.id, sheet === 'chat');

  const mapPoints = [
    { at: t.pickup, kind: 'pickup', label: t.status === 'in_progress' ? undefined : t.pickup.name },
    { at: t.dropoff, kind: 'dropoff', label: t.status === 'in_progress' ? t.dropoff.name : undefined },
    { at: t.driverLocation, kind: 'driver', label: isDriver ? 'You' : t.driver.name, vehicle: t.vehicle },
  ];
  return (
    <div className="shell no-nav has-sos">
      <MapView height={260} className="full" points={mapPoints} label="Live trip map"
        route={{ from: t.pickup, to: t.dropoff, coords: t.path, live: t.status === 'in_progress' }}
        approach={t.status === 'driver_on_way' && t.driverLocation ? { from: t.driverLocation, to: t.pickup, coords: t.approach } : null} />
      <div className="page stack" style={{ marginTop: -40, position: 'relative' }}>
        {isDriver ? <DriverStatus t={t} /> : <RiderStatus t={t} openSos={() => setSheet('sos')} />}

        <div className="card">
          <div className="row">
            <Avatar name={other.name} id={other.id} size="lg" verified={other.verified} />
            <div className="grow">
              <div className="row" style={{ gap: 6 }}><h3>{other.name}</h3>{other.verified && <BadgeCheck size={16} color="var(--ok)" aria-label="ID verified" />}</div>
              <div className="small"><Rating value={other.rating} count={other.trips} /></div>
              {!isDriver && <div className="small muted row" style={{ gap: 6 }}><VehicleIcon type={t.vehicle} size={22} /> {t.driver.colour} {t.driver.vehicle}</div>}
            </div>
            {!isDriver && (t.driver.plate ? <span className="plate">{t.driver.plate}</span> : <VehicleIcon type={t.vehicle} size={52} />)}
          </div>
          {isDriver && t.note && <div className="banner mt"><StickyNote size={18} /><div className="small"><b>Rider's note:</b> {t.note}</div></div>}
          <div className="between mt" style={{ paddingTop: 12, borderTop: '1px solid var(--line)' }}>
            <span className="row" style={{ gap: 6 }}><Wallet size={18} color="var(--brand-text)" /><b className="num" style={{ fontSize: 18 }}>{money(t.promo ? t.promo.riderPays : t.fare)}</b><span className="small muted">{t.promo ? (isDriver ? 'to collect in cash' : 'you pay in cash') : 'cash'}</span></span>
            <span className="badge"><Lock size={12} /> Fare locked</span>
          </div>
          {t.promo && (
            <div className="banner ok mt"><Wallet size={18} color="var(--ok)" /><div className="small">{isDriver
              ? <><b>Launch ride ({t.promo.code}).</b> Fare {money(t.fare)}: collect {money(t.promo.riderPays)} cash, and Nisa pays you {money(t.promo.covered)} by EasyPaisa at the end of the day.</>
              : <><b>{t.promo.code}:</b> we cover {money(t.promo.covered)} of the {money(t.fare)} fare.{t.promo.riderPays ? ` Pay ${money(t.promo.riderPays)} in cash.` : ' Nothing to pay.'}</>}</div></div>
          )}
        </div>

        <div className="card tight">
          <div className="route-card">
            <span className="route-dot from" /><div className="small"><span className="muted">Pickup</span><br /><b>{t.pickup.name}</b></div>
            <span className="route-line" /><span />
            <span className="route-dot to" /><div className="small"><span className="muted">Drop-off</span><br /><b>{t.dropoff.name}</b></div>
          </div>
        </div>

        <div className="action-grid card tight">
          <button className="action" onClick={() => setSheet('chat')}>
            <span className="icon-bubble" style={{ position: 'relative' }}><MessageCircle size={22} />{unread > 0 && <span className="badge accent" style={{ position: 'absolute', top: -6, right: -10 }}>{unread}</span>}</span>Chat
          </button>
          {isDriver
            ? <a className="action" style={{ textDecoration: 'none' }} target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${(t.status === 'in_progress' ? t.dropoff : t.pickup).lat},${(t.status === 'in_progress' ? t.dropoff : t.pickup).lng}`}><span className="icon-bubble"><Navigation size={22} /></span>Navigate</a>
            : <button className="action" onClick={() => setSheet('share')}><span className="icon-bubble"><Share2 size={22} /></span>Share</button>}
          <button className="action" onClick={() => setSheet('report')}><span className="icon-bubble warn"><Flag size={22} /></span>Report</button>
          {t.status !== 'in_progress'
            ? <button className="action" onClick={() => setSheet('cancel')}><span className="icon-bubble danger"><X size={22} /></span>Cancel</button>
            : <button className="action" onClick={() => setSheet('sos')}><span className="icon-bubble danger"><Siren size={22} /></span>Help</button>}
        </div>
        <p className="tiny muted center"><Lock size={11} /> Phone numbers stay hidden. Chat closes 30 minutes after the trip.</p>
      </div>

      <button className="sos-fab" onClick={() => setSheet('sos')} aria-label="Emergency SOS">SOS</button>

      <ChatSheet open={sheet === 'chat'} onClose={() => setSheet(null)} trip={t} />
      {!isDriver && <ShareSheet open={sheet === 'share'} onClose={() => setSheet(null)} trip={t} />}
      <CancelSheet open={sheet === 'cancel'} onClose={() => setSheet(null)} trip={t} onReport={() => setSheet('report')} />
      <ReportSheet open={sheet === 'report'} onClose={() => setSheet(null)} tripId={t.id} otherName={other.name} />
      <SosSheet open={sheet === 'sos'} onClose={() => setSheet(null)} trip={t} />
    </div>
  );
}

function RiderStatus({ t, openSos }) {
  const { act } = useApp();
  const name = t.driver.name;
  const title = {
    driver_on_way: t.etaMin ? `${name} is ${t.etaMin} min away` : `${name} is almost there`,
    driver_arrived: `${name} has arrived`,
    in_progress: t.etaMin ? `${t.etaMin} min to ${t.dropoff.name}` : `Arriving at ${t.dropoff.name}`,
  }[t.status];
  return (
    <>
      {t.safetyCheck && t.safetyCheck.status !== 'ok' && t.safetyCheck.status !== 'help' && (
        <div className="card danger" role="alert">
          <div className="row"><span className="icon-bubble danger"><ShieldAlert size={22} /></span><div className="grow"><b>{t.safetyCheck.kind === 'off_route' ? 'Your ride is off the expected route' : 'Your ride has stopped for a while'}</b><div className="small">Are you OK? {t.safetyCheck.status === 'escalated' ? 'We alerted your contacts and the safety team because you did not answer.' : 'If you don\'t answer within a minute, we alert your trusted contacts and our safety team.'}</div></div></div>
          <div className="row mt">
            <button className="btn ok" onClick={() => act(`trips/${t.id}/safety-check`, { answer: 'ok' }, 'Thanks. We will keep watching the route.')}><Check size={18} /> I'm OK</button>
            <button className="btn danger" onClick={() => { act(`trips/${t.id}/safety-check`, { answer: 'help' }); openSos(); }}>Get help</button>
          </div>
        </div>
      )}
      {t.alertActive && <Banner tone="danger" icon={<Siren size={18} />} title="Safety team alerted">Your trusted contacts have your live location. Stay on the line if we call you.</Banner>}
      <div className="card" style={{ background: 'var(--glass-strong)' }}>
        <div className="tiny muted strong" style={{ textTransform: 'uppercase', letterSpacing: '.06em' }}>{t.status === 'in_progress' ? 'On your trip' : 'Your driver'}</div>
        <h2 style={{ marginTop: 2 }}>{title}</h2>
        {t.status !== 'in_progress' ? (
          <>
            <ol className="checklist mt" style={{ counterReset: 'n' }}>
              {t.driver.plate && <li><span className="icon-bubble ok" style={{ width: 28, height: 28, flexBasis: 28 }}>1</span> Check the plate <span className="plate" style={{ fontSize: 13 }}>{t.driver.plate}</span></li>}
              <li><span className="icon-bubble ok" style={{ width: 28, height: 28, flexBasis: 28 }}>{t.driver.plate ? 2 : 1}</span> <VehicleIcon type={t.vehicle} size={28} /> {t.driver.colour} {t.driver.vehicle}, {t.vehicle === 'bicycle' ? 'ridden' : 'driven'} by {name}</li>
              <li><span className="icon-bubble ok" style={{ width: 28, height: 28, flexBasis: 28 }}>{t.driver.plate ? 3 : 2}</span> Then tell her your trip PIN</li>
            </ol>
            <div className="pin" aria-label={`Trip PIN ${t.pin.split('').join(' ')}`}>{t.pin.split('').map((d, i) => <span key={i}>{d}</span>)}</div>
            <p className="tiny muted center">Never get on if the {t.driver.plate ? 'plate' : 'vehicle'} or the person doesn't match. Tap Cancel and choose "I felt unsafe".</p>
          </>
        ) : (
          <p className="small muted" style={{ marginTop: 4 }}>
            {t.sharedWith?.length ? <>Shared live with <b>{t.sharedWith.join(', ')}</b>. </> : 'Not shared with anyone. Tap Share to send your live trip. '}
            Route watch is on.
          </p>
        )}
      </div>
    </>
  );
}

function DriverStatus({ t }) {
  const { act, skew } = useApp();
  const [pin, setPin] = useState('');
  const [endAsk, setEndAsk] = useState(false);
  const waitLeft = useCountdown(t.waitEndsAt, skew);
  const rider = t.rider.name;
  if (t.status === 'driver_on_way') {
    return (
      <div className="card" style={{ background: 'var(--glass-strong)' }}>
        <div className="tiny muted strong" style={{ textTransform: 'uppercase', letterSpacing: '.06em' }}>Go to pickup</div>
        <h2 style={{ marginTop: 2 }}>Pick up {rider} at {t.pickup.name}</h2>
        <p className="small muted" style={{ marginTop: 4 }}>{t.remainingKm != null ? `${t.remainingKm} km · about ${t.etaMin} min` : ''}</p>
        <button className="btn mt" disabled={!t.canArrive} onClick={() => act(`trips/${t.id}/arrive`, {}, `${rider} has been told you are here`)}>
          {t.canArrive ? "I've arrived" : 'Get closer to mark "arrived"'}
        </button>
        {!t.canArrive && <p className="tiny muted center" style={{ marginTop: 6 }}>Works within {Math.round(200)} m of the pickup, so riders always get honest updates.</p>}
      </div>
    );
  }
  if (t.status === 'driver_arrived') {
    return (
      <div className="card" style={{ background: 'var(--glass-strong)' }}>
        <div className="between"><div className="tiny muted strong" style={{ textTransform: 'uppercase', letterSpacing: '.06em' }}>Waiting for {rider}</div><span className="badge">{waitLeft > 0 ? `Free wait ${mmss(waitLeft)}` : 'Free wait over'}</span></div>
        <h2 style={{ marginTop: 2 }}>Ask {rider} for her trip PIN</h2>
        <form className="row mt" onSubmit={(e) => { e.preventDefault(); act(`trips/${t.id}/start`, { pin }, 'Trip started. Drive safe!').then(() => setPin('')); }}>
          <input className="input otp" style={{ letterSpacing: 10, fontSize: 24 }} inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} aria-label="Trip PIN" placeholder="••••" />
          <button className="btn auto" disabled={pin.length !== 4}>Start</button>
        </form>
        <p className="tiny muted" style={{ marginTop: 6 }}>Only start with the right PIN. It proves the right person is on your {vehicleLabel(t.vehicle).toLowerCase()} ride.</p>
      </div>
    );
  }
  return (
    <div className="card" style={{ background: 'var(--glass-strong)' }}>
      <div className="tiny muted strong" style={{ textTransform: 'uppercase', letterSpacing: '.06em' }}>Trip in progress</div>
      <h2 style={{ marginTop: 2 }}>Drop off at {t.dropoff.name}</h2>
      <p className="small muted" style={{ marginTop: 4 }}>{t.remainingKm != null ? `${t.remainingKm} km · about ${t.etaMin} min` : ''}</p>
      <button className="btn ok mt" onClick={() => (t.remainingKm > 0.5 ? setEndAsk(true) : act(`trips/${t.id}/complete`, {}, collectMsg(t)))}>Complete trip</button>
      <Confirm open={endAsk} title="End the trip here?" confirm="Yes, end trip" cancel="Keep driving" onClose={() => setEndAsk(false)}
        onConfirm={() => { setEndAsk(false); act(`trips/${t.id}/complete`, {}, collectMsg(t)); }}>
        You are still {t.remainingKm} km from the drop-off. Only end early if {rider} asked to get out here.
      </Confirm>
    </div>
  );
}

function useUnread(t, myId, open) {
  const [seen, setSeen] = useState(t.chat.messages.length);
  const count = t.chat.messages.length;
  useEffect(() => { if (open) setSeen(count); }, [open, count]);
  return t.chat.messages.slice(seen).filter((m) => m.from !== myId).length;
}

export function ChatSheet({ open, onClose, trip }) {
  const { act, snap, toast } = useApp();
  const [text, setText] = useState('');
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [open, trip.chat.messages.length]);
  const send = async (msg) => {
    const r = await act(`trips/${trip.id}/messages`, { text: msg });
    if (r?.masked) toast('We hid contact details from your message. Keep all contact inside the app.', 'error');
    if (r) setText('');
  };
  const other = trip.riderId === snap.me.id ? trip.driver : trip.rider;
  return (
    <Sheet open={open} onClose={onClose} title={`Chat with ${other.name}`}>
      <Banner icon={<Lock size={16} />}>Numbers, emails and social handles are hidden automatically. Never share your address in chat.</Banner>
      <div className="chat mt">
        {trip.chat.messages.length === 0 && <p className="muted small center">No messages yet.</p>}
        {trip.chat.messages.map((m) => (
          <div key={m.id} className={cx('msg', m.from === snap.me.id ? 'me' : 'them')}>
            {m.text}
            <div className="meta">{time(m.at)}{m.masked ? ' · contact details hidden' : ''}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {trip.chat.open ? (
        <>
          <div className="chips mt">{trip.chat.quickReplies.map((q) => <button key={q} className="chip" onClick={() => send(q)}>{q}</button>)}</div>
          <form className="row mt" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text); }}>
            <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Message" aria-label="Message" maxLength={300} />
            <button className="icon-btn" style={{ background: 'var(--brand)', color: 'var(--brand-ink)', width: 52, height: 52, flexBasis: 52 }} aria-label="Send"><Send size={20} /></button>
          </form>
        </>
      ) : <p className="small muted center mt">Chat is closed for this trip.</p>}
    </Sheet>
  );
}

function ShareSheet({ open, onClose, trip }) {
  const { act, me } = useApp();
  const link = `${apiBase() || location.origin}${trip.shareLink}`;
  return (
    <Sheet open={open} onClose={onClose} title="Share your trip">
      <p className="muted small mb">Your contacts get a live link with the driver's name, car, plate and location, until you arrive. No app needed.</p>
      {me.trustedContacts.length ? (
        <div className="list">
          {me.trustedContacts.map((c) => (
            <div key={c.name} className="list-item"><span className="icon-bubble"><Users size={18} /></span><span className="grow"><b>{c.name}</b><br /><span className="small muted">{c.phone}</span></span>
              {trip.sharedWith.includes(c.name) ? <span className="badge ok"><Check size={12} /> Following</span> : <span className="badge">Not yet</span>}</div>
          ))}
        </div>
      ) : <Banner tone="warn" title="No trusted contacts yet">Add one in the Safety tab, or copy the link below and send it yourself.</Banner>}
      <div className="stack-sm mt">
        {LIVE && <ShareLive trip={trip} link={link} />}
        {!LIVE && me.trustedContacts.length > 0 && <button className="btn" onClick={() => act(`trips/${trip.id}/share`, {}, 'Live trip sent by SMS')}><Send size={18} /> Send live trip by SMS</button>}
        <button className="btn ghost" onClick={() => { navigator.clipboard?.writeText(link).catch(() => {}); window.open(link, "_blank"); }}><Share2 size={18} /> Open / copy live link</button>
      </div>
    </Sheet>
  );
}

/** Pilot: she sends the live link herself (WhatsApp/SMS); we mark who is following. */
function ShareLive({ trip, link }) {
  const { act, me } = useApp();
  const [contacts, setContacts] = useState(null);
  useEffect(() => { act(`trips/${trip.id}/share`, {}).then((r) => r && setContacts(r.contacts)); }, [trip.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = `${me.name} is on a Nisa ${vehicleLabel(trip.vehicle).toLowerCase()} ride to ${trip.dropoff.name} with ${trip.driver?.name ?? 'her driver'}${trip.driver?.plate ? ` (plate ${trip.driver.plate})` : ''}. Follow live: ${link}`;
  if (!contacts) return null;
  return <SendToContacts contacts={contacts} text={text} onSent={(name) => act(`trips/${trip.id}/share`, { contact: name })} />;
}

function CancelSheet({ open, onClose, trip, onReport }) {
  const { snap, act, isDriver, skew } = useApp();
  const [reason, setReason] = useState(null);
  const waitLeft = useCountdown(trip.waitEndsAt, skew);
  const chosen = snap.cancelReasons.find((r) => r.id === reason);
  const blocked = chosen?.needsWait && (trip.status !== 'driver_arrived' || waitLeft > 0);
  return (
    <Sheet open={open} onClose={onClose} title="Why are you cancelling?">
      <div className="list">
        {snap.cancelReasons.map((r) => (
          <button key={r.id} className="list-item" onClick={() => setReason(r.id)} aria-pressed={reason === r.id}>
            <span className={cx('icon-bubble', reason === r.id && 'ok')}>{reason === r.id ? <Check size={18} /> : <Ban size={18} />}</span>
            <span className="grow"><b>{r.label}</b>{r.needsWait && <span className="small muted" style={{ display: 'block' }}>{trip.status !== 'driver_arrived' ? 'Available after you arrive' : waitLeft > 0 ? `Available in ${mmss(waitLeft)}` : 'No penalty'}</span>}</span>
          </button>
        ))}
      </div>
      {chosen?.suggestReport && <Banner tone="warn" icon={<AlertTriangle size={18} />} title="Please tell us what happened" action={<button className="btn sm" onClick={onReport}>Report</button>}>Reports are reviewed by our safety team. {isDriver ? 'The rider' : 'The driver'} won't know it was you.</Banner>}
      {chosen?.id === 'asked_more_money' && <p className="small muted mt">Asking for more than the agreed fare breaks our rules. It lowers her reliability score, and repeated cases mean removal.</p>}
      <button className="btn danger mt" disabled={!reason || blocked} onClick={() => act(`trips/${trip.id}/cancel`, { reason }, 'Trip cancelled').then((r) => r && onClose())}>Cancel trip</button>
    </Sheet>
  );
}

function SosSheet({ open, onClose, trip }) {
  const { act, me } = useApp();
  const [sent, setSent] = useState(null); // pilot: { contacts, text } after alerting
  const [busy, setBusy] = useState(false);
  async function alertNow() {
    setBusy(true);
    // Her phone's location too (quickly; the alert goes out even without it).
    const here = await Promise.race([currentPosition().catch(() => null), new Promise((r) => setTimeout(() => r(null), 4000))]);
    const r = await act('sos', { tripId: trip?.id, location: here ?? undefined }, 'Alert sent. Our safety team is calling you.');
    setBusy(false);
    if (r && LIVE) {
      const where = r.link ? `Live trip: ${fullLink(r.link)}` : here ? `My location: https://maps.google.com/?q=${here.lat},${here.lng}` : '';
      const ride = trip ? ` I'm on a ${vehicleLabel(trip.vehicle).toLowerCase()} ride with ${trip.driver?.name ?? 'my driver'} (${trip.driver?.colour ?? ''} ${trip.driver?.vehicle ?? ''}${trip.driver?.plate ? `, plate ${trip.driver.plate}` : ''}).` : '';
      setSent({ contacts: r.contacts, text: `SOS from ${me.name} (Nisa): I need help.${ride} ${where} Please call me, or call 15.` });
    }
  }
  if (sent) {
    return (
      <Sheet open={open} onClose={() => { setSent(null); onClose(); }} title="Tell your contacts now">
        <div className="stack">
          <Banner tone="danger" icon={<Siren size={18} />} title="Safety team alerted">They can see your trip and will call you. Now send the alert to your contacts:</Banner>
          <SendToContacts contacts={sent.contacts} text={sent.text} tone="danger" />
          <a className="btn danger" href="tel:15"><Phone size={20} /> Call police · 15</a>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet open={open} onClose={onClose} title="Emergency">
      <div className="stack">
        <a className="btn danger" href="tel:15"><Phone size={20} /> Call police · 15</a>
        <a className="btn danger" style={{ background: '#a31d14' }} href="tel:1122"><Phone size={20} /> Call rescue · 1122</a>
        <button className="btn ghost" disabled={busy} onClick={alertNow}>
          <Siren size={20} /> {busy ? 'Sending…' : `Alert safety team${me.trustedContacts.length ? ' + my contacts' : ''}`}
        </button>
        <div className="card soft small">
          <b>What happens:</b> our safety team sees your live location and trip details at once and calls you.
          {me.trustedContacts.length
            ? <> {LIVE ? `Then you can send ${me.trustedContacts.map((c) => c.name).join(', ')} your live location by WhatsApp or SMS with one tap.` : `${me.trustedContacts.map((c) => c.name).join(', ')} get an SMS with your live location.`}</>
            : ' Add trusted contacts in Safety so they are alerted too.'}
        </div>
        <p className="tiny muted center">If you are in danger, call 15 first. Keep your phone with you.</p>
      </div>
    </Sheet>
  );
}

const collectMsg = (t) => (t.promo
  ? (t.promo.riderPays ? `Collect ${money(t.promo.riderPays)} cash. ${money(t.promo.covered)} comes from Nisa tonight.` : `Nothing to collect. ${money(t.promo.covered)} comes from Nisa tonight.`)
  : `Collect ${money(t.fare)} cash`);
