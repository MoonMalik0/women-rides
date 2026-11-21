import { useState } from 'react';
import { BadgeCheck, Briefcase, FileText, Home, Languages, LogOut, MapPin, Palette, Phone, ShieldCheck, Trash2, Wallet } from 'lucide-react';
import { api, localStore, openLegal, setAdminToken } from '../api.js';
import { pushAvailable, registerStaffPhone } from '../push.js';
import { PlacePicker } from '../PlacePicker.jsx';
import { VehicleIcon } from '../vehicles.jsx';
import { Avatar, Confirm, ListItem, Rating, SectionTitle, Segmented, Sheet, useApp, PageTop, ColourPicker } from '../ui.jsx';
import { applyTheme } from '../lib.js';

export function Account() {
  const { snap, me, act, signOut, toast } = useApp();
  const [pick, setPick] = useState(null); // 'home' | 'work'
  const [del, setDel] = useState(false);
  const [theme, setTheme] = useState(localStore.get('wr.theme') || 'system');
  const isDriver = me.role === 'driver';
  const changeTheme = (v) => { setTheme(v); localStore.set('wr.theme', v); applyTheme(v); };
  const soon = (what) => toast(`${what} opens here in the real app.`);

  return (
    <>
      <PageTop title="Account" />
      <div className="page">
        <div className="card row mt">
          <Avatar name={me.name} id={me.id} size="lg" verified />
          <div className="grow">
            <h2>{me.name}</h2>
            <div className="small"><Rating value={me.rating} count={me.trips} /></div>
            <div className="row" style={{ gap: 6, marginTop: 4 }}><span className="badge ok"><BadgeCheck size={12} /> ID verified</span><span className="small muted">{me.phone}</span></div>
          </div>
        </div>

        {isDriver ? (
          <>
            <SectionTitle>Your vehicle</SectionTitle>
            <div className="list">
              <ListItem icon={<VehicleIcon type={me.driver.vehicleType} size={30} />} title={`${me.driver.colour} ${me.driver.vehicle}`} sub={me.driver.plate ? <span className="plate" style={{ fontSize: 12 }}>{me.driver.plate}</span> : 'No number plate needed'} />
              <ListItem icon={<ShieldCheck size={18} />} tone="ok" title="Documents approved" sub={me.driver.vehicleType === 'bicycle' ? 'Bicycle photo' : 'Licence, registration and vehicle photo'} />
              <PayoutNumber />
              <div className="list-item" style={{ display: 'block' }}>
                <div className="strong mb">Max pickup distance</div>
                <Segmented label="Max pickup distance" value={me.driver.prefs.maxPickupKm} onChange={(v) => act('settings', { driverPrefs: { maxPickupKm: v } }, 'Saved')}
                  options={[2, 3, 5].map((v) => ({ value: v, label: `${v} km` }))} />
              </div>
            </div>
          </>
        ) : (
          <>
            <SectionTitle>Saved places</SectionTitle>
            <div className="list">
              <ListItem icon={<Home size={18} />} title="Home" sub={me.savedPlaces.home?.name ?? 'Add home'} onClick={() => setPick('home')} />
              <ListItem icon={<Briefcase size={18} />} title="Work or college" sub={me.savedPlaces.work?.name ?? 'Add work'} onClick={() => setPick('work')} />
            </div>
          </>
        )}

        <SectionTitle>App</SectionTitle>
        <div className="list">
          <div className="list-item" style={{ display: 'block' }}>
            <div className="row mb"><Palette size={18} color="var(--brand-text)" /><b>Appearance</b></div>
            <Segmented label="Appearance" value={theme} onChange={changeTheme} options={[{ value: 'system', label: 'Phone' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
            <div className='tiny strong muted' style={{ margin: '12px 0 8px' }}>Your colour</div>
            <ColourPicker />
          </div>
          <ListItem icon={<Languages size={18} />} title="Language" sub="English · Urdu is planned for launch" />
        </div>

        {pushAvailable() && <StaffAlerts />}
        <SectionTitle>Help & privacy</SectionTitle>
        <div className="list">
          <ListItem icon={<Phone size={18} />} title="Contact support" sub="Women-only support team" onClick={() => soon('Support chat')} />
          <ListItem icon={<FileText size={18} />} title="Privacy policy" onClick={() => openLegal('privacy')} />
          <ListItem icon={<FileText size={18} />} title="Terms & code of conduct" onClick={() => openLegal('terms')} />
          <ListItem icon={<Trash2 size={18} />} tone="danger" title="Delete my account" sub="Removes your personal data" onClick={() => setDel(true)} />
        </div>
        <button className="btn quiet mt-lg" onClick={signOut}><LogOut size={18} /> Sign out</button>
        <p className="tiny muted center mt">Nisa · Malik & Sons Packages · v{import.meta.env.VITE_VERSION ?? '1'}</p>
      </div>

      {pick && <PlacePicker title={pick === 'home' ? 'Set home' : 'Set work or college'} onClose={() => setPick(null)}
        onPick={(p) => { act('settings', { savedPlaces: { [pick]: p } }, 'Saved'); setPick(null); }} />}
      <Confirm open={del} title="Delete your account?" confirm="Delete my account" tone="danger" cancel="Keep my account" onClose={() => setDel(false)}
        onConfirm={async () => { setDel(false); const r = await act('account/delete', {}); if (r) signOut(); }}>
        <div className="stack-sm small">
          <span>Your name, phone number, contacts and saved places are deleted now. You'll need to verify again to come back.</span>
          <span>Trip and safety-report records are kept, without your name, for the period the law requires, then deleted.</span>
        </div>
      </Confirm>
    </>
  );
}

/** Captain's EasyPaisa / JazzCash number for promo payouts (defaults to her login phone). */
function PayoutNumber() {
  const { me, act } = useApp();
  const [edit, setEdit] = useState(false);
  const [num, setNum] = useState('');
  return (
    <>
      <ListItem icon={<Wallet size={18} />} title="EasyPaisa for payouts" sub={`${me.driver.payoutNumber}${me.driver.payoutIsPhone ? ' (your login number)' : ''}`} onClick={() => setEdit(true)} />
      <Sheet open={edit} onClose={() => setEdit(false)} title="EasyPaisa number">
        <p className="muted small mb">Launch-ride money (for example SAFE-LAUNCH rides) is sent here at the end of each day. Only the Nisa team sees this number; riders never do.</p>
        <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (await act('settings', { payoutNumber: num }, 'Payout number saved')) setEdit(false); }}>
          <input className="input" inputMode="tel" placeholder="0345 1234567" value={num} onChange={(e) => setNum(e.target.value)} aria-label="EasyPaisa number" autoFocus />
          <button className="btn" disabled={num.replace(/\D/g, '').length < 10}>Save</button>
          {!me.driver.payoutIsPhone && <button type="button" className="link-btn" onClick={async () => { if (await act('settings', { payoutNumber: null }, 'Using your login number')) setEdit(false); }}>Use my login number instead</button>}
        </form>
      </Sheet>
    </>
  );
}

/** Nisa staff: make this phone ring for SOS and route alerts (needs the console password). */
function StaffAlerts() {
  const { toast } = useApp();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api('admin/login', { password });
      setAdminToken(r.token);
      const x = await registerStaffPhone();
      toast(`This phone now rings for SOS alerts (${x.staffPhones} staff phone${x.staffPhones === 1 ? '' : 's'})`);
      setOpen(false); setPassword('');
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  return (
    <>
      <button className="link-btn tiny" style={{ display: 'block', margin: '18px auto 0' }} onClick={() => setOpen(true)}>Nisa staff: SOS alerts on this phone</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Staff SOS alerts">
        <form className="stack" onSubmit={go}>
          <p className="small muted">For the safety team only. This phone will ring for every SOS and route alert.</p>
          <label className="field"><span>Console password</span><input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
          <button className="btn" disabled={busy || !password}>{busy ? 'Checking…' : 'Turn on alerts'}</button>
        </form>
      </Sheet>
    </>
  );
}
