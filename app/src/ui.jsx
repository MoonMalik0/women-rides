import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { BadgeCheck, ChevronLeft, ChevronRight, Menu, Star, X } from 'lucide-react';
import { Mascot } from './Mascot.jsx';
import { ACCENTS, accentOf, applyTheme, avatarColour, cx } from './lib.js';

// ------------------------------------------------------------ app context
export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);
/** Page navigation from the side menu: { tab, go(tab), openMenu() }. */
export const NavCtx = createContext(null);
export const useNav = () => useContext(NavCtx) ?? { tab: 'home', go: () => {}, openMenu: () => {} };

/** Header for the pages opened from the side menu: back to home, title, menu. */
export function PageTop({ title, right }) {
  const nav = useNav();
  return (
    <header className="topbar">
      <button className="icon-btn" aria-label="Back to home" onClick={() => nav.go('home')}><ChevronLeft size={22} /></button>
      <div className="title grow">{title}</div>
      {right}
      <button className="icon-btn" aria-label="Open menu" onClick={nav.openMenu}><Menu size={20} /></button>
    </header>
  );
}

// ------------------------------------------------------------- her colour
/** Colour swatches: she picks the app's colour. Saved on this phone only. */
export function ColourPicker({ compact }) {
  const read = () => { try { return localStorage.getItem('wr.accent'); } catch { return null; } };
  const [pick, setPick] = useState(() => accentOf(read()).id);
  const choose = (id) => {
    try { localStorage.setItem('wr.accent', id); } catch { /* private mode */ }
    let theme = 'system';
    try { theme = localStorage.getItem('wr.theme') || 'system'; } catch { /* ignore */ }
    applyTheme(theme, id);
    setPick(id);
  };
  return (
    <div className={cx('swatches', compact && 'compact')} role="radiogroup" aria-label="App colour">
      {ACCENTS.map((a) => (
        <button key={a.id} type="button" role="radio" aria-checked={pick === a.id} aria-label={a.name} title={a.name}
          className="swatch" style={{ '--sw': a.c }} onClick={() => choose(a.id)} />
      ))}
    </div>
  );
}

// ----------------------------------------------------------------- layout
export function TopBar({ title, onBack, right, children }) {
  return (
    <header className="topbar">
      {onBack && <button className="icon-btn" onClick={onBack} aria-label="Back"><ChevronLeft size={22} /></button>}
      <div className="title grow">{title}</div>
      {children}
      {right}
    </header>
  );
}

export function Hero({ eyebrow, title, value, children, tone, pose = 'hero', action }) {
  return (
    <section className="hero">
      <div className={cx('hero-card', tone)}>
        <div className="glow" />
        <div style={{ position: 'relative' }}>
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4, letterSpacing: '-0.02em' }}>{title}</div>
          {value !== undefined && <div className="big num">{value}</div>}
          {children && <div style={{ marginTop: 8, opacity: 0.92, fontSize: 14 }}>{children}</div>}
          {action && <div style={{ marginTop: 14 }}>{action}</div>}
        </div>
      </div>
      <Mascot pose={pose} size={128} />
    </section>
  );
}

export function Tile({ label, value, sub, icon, tone = 1, wide, onClick, children }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={cx('tile', `t${tone}`, wide && 'wide')} onClick={onClick}>
      <span className="label">{label}</span>
      {icon && <span className="tile-icon" aria-hidden>{icon}</span>}
      {value !== undefined && <span className="value">{value}</span>}
      {sub && <span className="sub">{sub}</span>}
      {children}
    </Tag>
  );
}

export function SectionTitle({ children, action }) {
  return <div className="section-title"><h2>{children}</h2>{action}</div>;
}

export function Avatar({ name, id, size, verified }) {
  return (
    <span className={cx('avatar', size === 'lg' && 'lg')} style={{ background: avatarColour(id || name) }} aria-hidden>
      {String(name || '?')[0].toUpperCase()}
      {verified && <span className="tick"><BadgeCheck size={14} /></span>}
    </span>
  );
}

export function Rating({ value, count }) {
  return (
    <span className="row" style={{ gap: 3, display: 'inline-flex' }}>
      <Star size={14} fill="#f2b705" stroke="#f2b705" aria-hidden />
      <span className="strong num">{value == null ? 'New' : Number(value).toFixed(1)}</span>
      {count != null && <span className="muted">· {count} trips</span>}
    </span>
  );
}

export function ListItem({ icon, tone, title, sub, right, onClick, chevron = Boolean(onClick) }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className="list-item" onClick={onClick}>
      {icon && <span className={cx('icon-bubble', tone)}>{icon}</span>}
      <span className="grow">
        <span className="strong" style={{ display: 'block' }}>{title}</span>
        {sub && <span className="small muted" style={{ display: 'block' }}>{sub}</span>}
      </span>
      {right}
      {chevron && <ChevronRight className="chev" size={20} />}
    </Tag>
  );
}

export function Toggle({ on, onChange, title, sub, icon }) {
  return (
    <button className="toggle" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      {icon && <span className="icon-bubble">{icon}</span>}
      <span className="grow"><span className="strong" style={{ display: 'block' }}>{title}</span>{sub && <span className="small muted">{sub}</span>}</span>
      <span className={cx('switch', on && 'on')} aria-hidden />
    </button>
  );
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Banner({ tone, icon, title, children, action }) {
  return (
    <div className={cx('banner', tone)} role={tone === 'danger' ? 'alert' : undefined}>
      {icon && <span className={cx('icon-bubble', tone)} style={{ width: 36, height: 36, flexBasis: 36 }}>{icon}</span>}
      <div className="grow">
        {title && <b>{title}</b>}
        {children && <div className="small" style={{ marginTop: 2 }}>{children}</div>}
        {action && <div style={{ marginTop: 10 }}>{action}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ title, children, action, pose = 'sleepy' }) {
  return (
    <div className="center" style={{ padding: '18px 12px' }}>
      <Mascot pose={pose} size={110} />
      <h3 style={{ marginTop: 6 }}>{title}</h3>
      {children && <p className="muted small" style={{ marginTop: 4 }}>{children}</p>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}

export function Steps({ total, at }) {
  return <div className="steps" aria-label={`Step ${at + 1} of ${total}`}>{Array.from({ length: total }, (_, i) => <i key={i} className={i <= at ? 'on' : ''} />)}</div>;
}

export function StarInput({ value, onChange }) {
  return (
    <div className="row" style={{ justifyContent: 'center', gap: 6 }} role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => onChange(n)}
          style={{ border: 0, background: 'none', cursor: 'pointer', padding: 4 }}>
          <Star size={40} fill={n <= value ? '#f2b705' : 'none'} stroke={n <= value ? '#f2b705' : 'var(--muted)'} strokeWidth={1.6} />
        </button>
      ))}
    </div>
  );
}

// ----------------------------------------------------------- sheets etc.
export function Sheet({ open, onClose, title, children, footer, dismissable = true }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && dismissable && onClose?.();
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, dismissable]);
  if (!open) return null;
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && dismissable && onClose?.()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} tabIndex={-1} ref={ref}>
        <div className="grabber" />
        {(title || dismissable) && (
          <div className="sheet-head">
            <h2>{title}</h2>
            {dismissable && <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>}
          </div>
        )}
        {children}
        {footer && <div style={{ marginTop: 16 }}>{footer}</div>}
      </div>
    </div>
  );
}

export function Confirm({ open, title, children, confirm = 'Yes', cancel = 'Not now', tone, onConfirm, onClose }) {
  if (!open) return null;
  return (
    <div className="scrim dialog-wrap" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children && <div className="muted" style={{ marginTop: 8 }}>{children}</div>}
        <div className="stack-sm mt-lg">
          <button className={cx('btn', tone)} onClick={onConfirm}>{confirm}</button>
          <button className="btn quiet" onClick={onClose}>{cancel}</button>
        </div>
      </div>
    </div>
  );
}

export function Celebrate({ open, title, children, cta = 'Great!', onClose, pose = 'happy' }) {
  const [bits] = useState(() => Array.from({ length: 28 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.6, colour: ['#ff6f61', '#7b3fb0', '#ffd34d', '#5ad69a'][i % 4],
  })));
  if (!open) return null;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return (
    <div className="celebrate">
      {!reduce && bits.map((b, i) => <span key={i} className="confetti" style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, background: b.colour }} />)}
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <Mascot pose={pose} size={120} />
        <h2 style={{ marginTop: 6 }}>{title}</h2>
        {children && <div className="muted" style={{ marginTop: 8 }}>{children}</div>}
        <button className="btn mt-lg" onClick={onClose} autoFocus>{cta}</button>
      </div>
    </div>
  );
}
