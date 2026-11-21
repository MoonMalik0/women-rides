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

/** Theme: follow the phone unless the user picked one. */
export function applyTheme(choice) {
  const dark = choice === 'dark' || (choice !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', Boolean(dark));
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0f0c13' : '#5b2a86');
}

export const trips = (n) => `${n} trip${n === 1 ? '' : 's'}`;
