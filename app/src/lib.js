import { useEffect, useState } from 'react';

export const money = (n, cur = 'PKR') => `${cur} ${Number(n ?? 0).toLocaleString('en-PK')}`;
export const firstName = (n) => String(n || '').split(' ')[0];
export const stars = (r) => (r == null ? 'New' : Number(r).toFixed(1));

const PK = { timeZone: 'Asia/Karachi' };
export const time = (t) => new Date(t).toLocaleTimeString('en-PK', { ...PK, hour: 'numeric', minute: '2-digit' });
export const dateShort = (t) => new Date(t).toLocaleDateString('en-PK', { ...PK, day: 'numeric', month: 'short' });
export const dayName = (t) => new Date(t).toLocaleDateString('en-PK', { ...PK, weekday: 'short' });
export function relDay(t, now = Date.now()) {
  const d = (x) => new Date(x).toLocaleDateString('en-CA', PK);
  if (d(t) === d(now)) return 'Today';
  if (d(t) === d(now - 86_400_000)) return 'Yesterday';
  return dateShort(t);
}
export function greeting(now = Date.now()) {
  const h = Number(new Date(now).toLocaleString('en-US', { ...PK, hour: 'numeric', hour12: false }));
  if (h < 5) return 'Up late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Seconds left until `t` (server time), ticking every second. */
export function useCountdown(t, skew = 0) {
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + skew), 1000);
    return () => clearInterval(id);
  }, [skew]);
  return t ? Math.max(0, Math.ceil((t - now) / 1000)) : 0;
}
export const mmss = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`);

const AVATAR_COLOURS = ['#7b3fb0', '#d9534f', '#1f8a70', '#c27c0e', '#3b6fd8', '#b03f7b'];
export function avatarColour(id = '') {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLOURS[h % AVATAR_COLOURS.length];
}

export const cx = (...c) => c.filter(Boolean).join(' ');

/** Her colour: every woman picks the app's colour. `ink` is the text colour on top of it. */
export const ACCENTS = [
  { id: 'rose', name: 'Rose', c: '#e5487f', ink: '#ffffff' },
  { id: 'blush', name: 'Blush', c: '#f5a3bd', ink: '#3b0f1f' },
  { id: 'plum', name: 'Plum', c: '#7a3cb0', ink: '#ffffff' },
  { id: 'lilac', name: 'Lilac', c: '#b39cf6', ink: '#1c1140' },
  { id: 'lime', name: 'Lime', c: '#c8f04a', ink: '#141414' },
  { id: 'mint', name: 'Mint', c: '#62d3a9', ink: '#062a1c' },
  { id: 'sky', name: 'Sky', c: '#72b6ff', ink: '#0a2140' },
  { id: 'peach', name: 'Peach', c: '#ff9f6e', ink: '#3a1504' },
];
export const accentOf = (id) => ACCENTS.find((a) => a.id === id) ?? ACCENTS[0];

/** Theme: light/dark follows the phone unless she picked one; the colour is hers. */
export function applyTheme(choice, accentId) {
  const root = document.documentElement;
  const dark = choice === 'dark' || (choice !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  root.classList.toggle('dark', Boolean(dark));
  root.dataset.theme = dark ? 'dark' : 'light';
  let saved = null;
  try { saved = localStorage.getItem('wr.accent'); } catch { /* private mode */ }
  const a = accentOf(accentId ?? saved);
  root.style.setProperty('--brand', a.c);
  root.style.setProperty('--brand-ink', a.ink);
  root.dataset.accent = a.id;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0e0d10' : '#f6f4f1');
}

export const trips = (n) => `${n} trip${n === 1 ? '' : 's'}`;
