// First-run intro: what Nisa is, in four swipeable screens, then she picks her colour.
// Shown once on this phone (saved as wr.onboarded). Illustrations: app/public/onboarding/ (made with Gemini).
import { useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { localStore } from '../api.js';
import { applyTheme, cx } from '../lib.js';
import { ColourPicker, Segmented } from '../ui.jsx';
import { VehicleIcon } from '../vehicles.jsx';

const art = (name) => `${import.meta.env.BASE_URL}onboarding/${name}.webp`;

const SLIDES = [
  { img: 'onb-scooty', eyebrow: 'Welcome to Nisa', title: <>Rides by women,<br /><span className="hl">for women.</span></>, body: 'Every driver and every rider is a woman. Anywhere in Lahore, by bicycle, scooty, bike or car.' },
  { img: 'onb-verified', eyebrow: 'Safe by design', title: <>Everyone is<br /><span className="hl">ID-checked.</span></>, body: 'A CNIC and selfie check before anyone can ride or drive. Your phone number is never shown.' },
  { img: 'onb-price', eyebrow: 'Fair and simple', title: <>You name<br /><span className="hl">the price.</span></>, body: 'Offer a fare, pick the driver you like. The price is locked when you choose. No haggling at pickup.' },
  { img: 'vehicles', eyebrow: 'Make it yours', title: <>Pick your<br /><span className="hl">colour.</span></>, body: 'The whole app changes to match. You can change it any time from the menu.', last: true },
];

export function Onboarding({ onDone }) {
  const [at, setAt] = useState(0);
  const [theme, setTheme] = useState(() => localStore.get('wr.theme') || 'system');
  const touch = useRef(null);
  const s = SLIDES[at];
  const go = (n) => setAt(Math.max(0, Math.min(SLIDES.length - 1, n)));
  const next = () => (s.last ? onDone() : go(at + 1));
  const changeTheme = (v) => { setTheme(v); localStore.set('wr.theme', v); applyTheme(v); };

  return (
    <div className="onb"
      onPointerDown={(e) => { touch.current = e.clientX; }}
      onPointerUp={(e) => {
        if (touch.current == null) return;
        const dx = e.clientX - touch.current; touch.current = null;
        if (Math.abs(dx) > 50) go(at + (dx < 0 ? 1 : -1));
      }}>
      <div className="onb-top">
        <div className="onb-dots" role="tablist" aria-label="Intro pages">
          {SLIDES.map((_, i) => <button key={i} role="tab" aria-selected={i === at} aria-label={`Page ${i + 1}`} className={cx(i === at && 'on')} onClick={() => go(i)} />)}
        </div>
        {!s.last && <button className="link-btn" onClick={onDone}>Skip</button>}
      </div>

      <div className="onb-stage" key={s.img}>
        <span className="onb-blob" aria-hidden />
        {s.img === 'vehicles'
          ? <div className="welcome-art onb-vehicles">{['scooty', 'car', 'bicycle', 'premium', 'bike'].map((v, i) => <VehicleIcon key={v} type={v} size={i === 1 ? 120 : 82} className={`wa-${i}`} />)}</div>
          : <img src={art(s.img)} alt="" draggable={false} />}
      </div>

      <div className="onb-copy" key={`t${at}`}>
        <div className="tiny strong onb-eyebrow">{s.eyebrow}</div>
        <h1>{s.title}</h1>
        <p className="muted">{s.body}</p>
      </div>

      {s.last && (
        <div className="onb-pick">
          <ColourPicker />
          <Segmented value={theme} onChange={changeTheme} label="Light or dark" options={[{ value: 'system', label: 'Auto' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        </div>
      )}

      <button className="where onb-next" onClick={next}>
        <span className="grow">{s.last ? 'Get started' : 'Next'}</span>
        <span className="go"><ArrowRight size={20} /></span>
      </button>
    </div>
  );
}
