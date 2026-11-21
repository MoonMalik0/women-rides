import { useState } from 'react';
import { CheckCircle2, ChevronDown, Flag, HeartHandshake, Lightbulb, Moon, Phone, PhoneCall, Plus, ShieldCheck, Trash2, UserX, Users } from 'lucide-react';
import { Banner, Confirm, EmptyState, Hero, Segmented, SectionTitle, Sheet, Toggle, useApp } from '../ui.jsx';
import { cx, relDay, time } from '../lib.js';

const STATUS = { received: ['Received', 'warn'], reviewing: ['Being reviewed', ''], resolved: ['Resolved', 'ok'] };

export function Safety() {
  const { snap, me, act } = useApp();
  const [adding, setAdding] = useState(false);
  const [remove, setRemove] = useState(null);
  const [report, setReport] = useState(false);
  const [openCase, setOpenCase] = useState(null);
  const [tips, setTips] = useState(false);
  const isDriver = me.role === 'driver';
  return (
    <>
      <header className="topbar"><div className="title grow">Safety</div></header>
      <div className="page">
        <Hero eyebrow="Your safety toolkit" title={me.trustedContacts.length ? `${me.trustedContacts.length} trusted contact${me.trustedContacts.length > 1 ? 's' : ''} ready` : 'Add someone who has your back'} pose="hero">
          SOS · live trip sharing · route watch · hidden numbers
        </Hero>

        <SectionTitle action={me.trustedContacts.length < snap.rules.maxContacts && <button className="link-btn" onClick={() => setAdding(true)}><Plus size={16} /> Add</button>}>Trusted contacts</SectionTitle>
        {me.trustedContacts.length === 0 ? (
          <div className="card"><EmptyState title="No trusted contacts yet" pose="worried" action={<button className="btn" onClick={() => setAdding(true)}><Plus size={18} /> Add a trusted contact</button>}>
            A sister, mother or friend. They get your live trip and any SOS alert by SMS. They don't need the app.
          </EmptyState></div>
        ) : (
          <div className="list">
            {me.trustedContacts.map((c, i) => (
              <div key={c.phone + i} className="list-item">
                <span className="icon-bubble"><Users size={18} /></span>
                <span className="grow"><b>{c.name}</b><br /><span className="small muted">{c.phone}</span></span>
                <button className="icon-btn" aria-label={`Remove ${c.name}`} onClick={() => setRemove(i)}><Trash2 size={18} /></button>
              </div>
            ))}
          </div>
        )}

        {!isDriver && (
          <>
            <SectionTitle>Share my trips automatically</SectionTitle>
            <div className="card stack-sm">
              <Segmented label="Auto-share" value={me.settings.autoShare} onChange={(v) => act('settings', { autoShare: v }, 'Saved')}
                options={[{ value: 'night', label: 'At night' }, { value: 'always', label: 'Always' }, { value: 'off', label: 'Off' }]} />
              <p className="small muted row" style={{ gap: 6 }}><Moon size={14} /> {me.settings.autoShare === 'night' ? 'Trips between 8 pm and 6 am are shared with your contacts.' : me.settings.autoShare === 'always' ? 'Every trip is shared with your contacts.' : 'You can still share any trip by hand.'}</p>
            </div>
          </>
        )}

        <SectionTitle>Emergency numbers</SectionTitle>
        <div className="list">
          <a className="list-item" href="tel:15" style={{ textDecoration: 'none', color: 'inherit' }}><span className="icon-bubble danger"><Phone size={18} /></span><span className="grow"><b>Police · 15</b><br /><span className="small muted">Immediate danger</span></span></a>
          <a className="list-item" href="tel:1122" style={{ textDecoration: 'none', color: 'inherit' }}><span className="icon-bubble danger"><Phone size={18} /></span><span className="grow"><b>Rescue · 1122</b><br /><span className="small muted">Medical help, accidents</span></span></a>
          <a className="list-item" href="tel:1043" style={{ textDecoration: 'none', color: 'inherit' }}><span className="icon-bubble"><HeartHandshake size={18} /></span><span className="grow"><b>Women's helpline · 1043</b><br /><span className="small muted">Punjab Women Protection Authority</span></span></a>
        </div>

        <SectionTitle action={<button className="link-btn" onClick={() => setReport(true)}><Flag size={16} /> New report</button>}>My reports</SectionTitle>
        {snap.cases.length === 0 ? (
          <div className="card small muted">You haven't reported anything. If something feels wrong, during or after a trip, tell us. The other person is never told who reported them.</div>
        ) : (
          <div className="list">
            {snap.cases.slice().reverse().map((c) => (
              <button key={c.id} className="list-item" onClick={() => setOpenCase(c)}>
                <span className={cx('icon-bubble', c.status === 'resolved' ? 'ok' : 'warn')}>{c.status === 'resolved' ? <CheckCircle2 size={18} /> : <Flag size={18} />}</span>
                <span className="grow"><b>{c.label}</b><br /><span className="small muted">{c.id} · {relDay(c.createdAt, snap.now)}</span></span>
                <span className={cx('badge', STATUS[c.status][1])}>{STATUS[c.status][0]}</span>
              </button>
            ))}
          </div>
        )}

        <SectionTitle>Good to know</SectionTitle>
        <div className="list">
          <div className="list-item"><span className="icon-bubble"><UserX size={18} /></span><span className="grow"><b>{me.blockedCount} blocked</b><br /><span className="small muted">You'll never be matched with them</span></span></div>
          <button className="list-item" onClick={() => setTips((v) => !v)} aria-expanded={tips}><span className="icon-bubble"><Lightbulb size={18} /></span><span className="grow"><b>Safety tips</b></span><ChevronDown size={18} style={{ transform: tips ? 'rotate(180deg)' : 'none' }} /></button>
          {tips && (
            <div className="list-item" style={{ display: 'block' }}>
              <ul className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
                {isDriver ? (<>
                  <li>Always ask for the trip PIN before starting.</li>
                  <li>You can cancel with "I felt unsafe" at any time before the trip starts, with no penalty.</li>
                  <li>Set an "online until" time so you're home when you planned.</li>
                </>) : (<>
                  <li>Check the plate and the driver's name before you get in.</li>
                  <li>Give your PIN only to the driver shown in the app.</li>
                  <li>Never pay more than the locked fare. Report anyone who asks.</li>
                  <li>Keep chats in the app. Don't share your number or address.</li>
                </>)}
              </ul>
            </div>
          )}
        </div>
        <p className="tiny muted center mt"><ShieldCheck size={11} /> Our safety team is all women and answers serious reports within 1 hour.</p>
      </div>

      <AddContactSheet open={adding} onClose={() => setAdding(false)} />
      <Confirm open={remove != null} title={`Remove ${me.trustedContacts[remove]?.name}?`} confirm="Remove" tone="danger" onClose={() => setRemove(null)}
        onConfirm={() => { act(`contacts/${remove}/remove`, {}, 'Removed'); setRemove(null); }}>
        They will stop getting your trip links and SOS alerts.
      </Confirm>
      <ReportSheet open={report} onClose={() => setReport(false)} />
      <Sheet open={Boolean(openCase)} onClose={() => setOpenCase(null)} title={openCase ? `Report ${openCase.id}` : ''}>
        {openCase && (
          <div className="stack">
            <div className="card">
              <div className="between"><b>{openCase.label}</b><span className={cx('badge', STATUS[openCase.status][1])}>{STATUS[openCase.status][0]}</span></div>
              {openCase.text && <p className="small muted mt">"{openCase.text}"</p>}
              {openCase.status !== 'resolved' && <p className="small mt">We'll reply by <b>{time(openCase.replyBy)}</b>{relDay(openCase.replyBy, snap.now) !== 'Today' ? `, ${relDay(openCase.replyBy, snap.now)}` : ''}.</p>}
              {openCase.callback && <p className="small mt row" style={{ gap: 6 }}><PhoneCall size={14} /> You asked for a call back.</p>}
            </div>
            <div className="card">
              <h3>Timeline</h3>
              <ol style={{ listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gap: 10 }}>
                {openCase.log.map((l, i) => (
                  <li key={i} className="row" style={{ alignItems: 'flex-start' }}>
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--brand)', marginTop: 5, flex: '0 0 10px' }} />
                    <span className="grow small">{l.text}<br /><span className="tiny muted">{relDay(l.at, snap.now)}, {time(l.at)}</span></span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}

function AddContactSheet({ open, onClose }) {
  const { act } = useApp();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  async function save(e) {
    e.preventDefault();
    const r = await act('contacts', { name, phone }, `${name} added. We sent her a short SMS to let her know.`);
    if (r) { setName(''); setPhone(''); onClose(); }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Add a trusted contact">
      <form className="stack" onSubmit={save}>
        <label className="field"><span>Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ammi" autoFocus /></label>
        <label className="field"><span>Mobile number</span><input className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" /></label>
        <p className="small muted">They'll get an SMS saying you added them. They only hear from us when you share a trip or press SOS.</p>
        <button className="btn" disabled={!name.trim() || phone.replace(/\D/g, '').length < 10}>Add contact</button>
      </form>
    </Sheet>
  );
}

/** Report flow, used from the trip, rating, receipt and safety screens. */
export function ReportSheet({ open, onClose, tripId, otherName }) {
  const { snap, act } = useApp();
  const [kind, setKind] = useState(null);
  const [text, setText] = useState('');
  const [callback, setCallback] = useState(false);
  const [done, setDone] = useState(null);
  const close = () => { setKind(null); setText(''); setCallback(false); setDone(null); onClose(); };
  async function send() {
    const c = await act('reports', { tripId, kind, text, callback });
    if (c) setDone(c);
  }
  return (
    <Sheet open={open} onClose={close} title={done ? 'Report received' : otherName ? `Report a problem with ${otherName}` : 'Report a problem'}>
      {done ? (
        <div className="stack center">
          <CheckCircle2 size={56} color="var(--ok)" style={{ margin: '0 auto' }} />
          <h2>Thank you for telling us</h2>
          <p className="muted">Case <b>{done.id}</b>. A safety team member will reply by <b>{time(done.replyBy)}</b>{done.callback ? ' and call you back' : ''}.</p>
          <div className="card soft small" style={{ textAlign: 'left' }}>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
              {done.log.map((l, i) => <li key={i}>{l.text}</li>)}
            </ul>
          </div>
          <button className="btn" onClick={close}>Done</button>
        </div>
      ) : (
        <div className="stack">
          <div className="list">
            {Object.entries(snap.reportKinds).map(([k, v]) => (
              <button key={k} className="list-item" aria-pressed={kind === k} onClick={() => setKind(k)}>
                <span className={cx('icon-bubble', kind === k ? 'ok' : v.severity === 'serious' ? 'danger' : 'warn')}>{kind === k ? <CheckCircle2 size={18} /> : <Flag size={18} />}</span>
                <span className="grow"><b>{v.label}</b></span>
              </button>
            ))}
          </div>
          {kind && (
            <>
              <label className="field"><span>What happened? (optional)</span><textarea className="input" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Date, time and what was said or done help us act quickly." /></label>
              <Toggle on={callback} onChange={setCallback} title="Call me back" sub="A woman from our safety team will call you" />
              <Banner icon={<ShieldCheck size={18} />}>
                {otherName ? `${otherName} won't know who reported. ` : ''}You won't be matched again. {snap.reportKinds[kind].severity === 'serious' ? 'Their account is paused right away while we review.' : 'We review every report.'}
              </Banner>
              <button className="btn" onClick={send}>Send report</button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
