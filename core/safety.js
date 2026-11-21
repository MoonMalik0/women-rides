// Safety rules: route watch, chat privacy, night sharing, report triage.
// Pure functions, shared by the mock server, the app and (later) the Worker.

import { haversineKm } from './geo.js';

export const SAFETY = Object.freeze({
  offRouteKm: 1.0, // further than this from the straight line (no road route known) -> "Are you OK?"
  offPathKm: 0.6, // further than this from the real road route -> "Are you OK?"
  longStopMs: 4 * 60_000, // stopped this long mid-trip -> "Are you OK?"
  checkAnswerMs: 60_000, // no answer within this -> alert contacts + safety team
  chatAfterTripMs: 30 * 60_000, // chat closes 30 min after the trip ends
  maxTrustedContacts: 5,
  nightStartHour: 20, // 8 pm
  nightEndHour: 6, // 6 am
  timezoneOffsetMin: 5 * 60, // Pakistan, UTC+5 (no daylight saving)
});

/** Shortest distance (km) from point p to the straight segment a-b. Good enough at city scale. */
export function distanceToSegmentKm(p, a, b) {
  const kx = 111.32 * Math.cos((a.lat * Math.PI) / 180);
  const ky = 110.57;
  const [px, py] = [(p.lng - a.lng) * kx, (p.lat - a.lat) * ky];
  const [bx, by] = [(b.lng - a.lng) * kx, (b.lat - a.lat) * ky];
  const len2 = bx * bx + by * by;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
  return Math.hypot(px - t * bx, py - t * by);
}

/** Shortest distance (km) from point p to a road path ([lng, lat] pairs). */
export function distanceToPathKm(p, coords) {
  let best = Infinity;
  for (let i = 1; i < coords.length; i++) {
    const a = { lng: coords[i - 1][0], lat: coords[i - 1][1] }, b = { lng: coords[i][0], lat: coords[i][1] };
    best = Math.min(best, distanceToSegmentKm(p, a, b));
  }
  return best;
}

/**
 * Route watch for a trip in progress. MVP uses the straight line pickup->drop-off
 * with a generous margin; later the real route from the routing service.
 * Returns null when all is fine, or { kind: 'off_route' | 'long_stop', km? }.
 */
export function routeCheck(trip, { location, lastMovedAt, now }, rules = SAFETY) {
  if (trip.status !== 'in_progress' || !location) return null;
  const hasPath = Array.isArray(trip.path) && trip.path.length > 1;
  const km = hasPath ? distanceToPathKm(location, trip.path) : distanceToSegmentKm(location, trip.pickup, trip.dropoff);
  if (km > (hasPath ? rules.offPathKm : rules.offRouteKm)) return { kind: 'off_route', km: Math.round(km * 10) / 10 };
  const nearEnd = haversineKm(location, trip.dropoff) < 0.2;
  if (!nearEnd && lastMovedAt != null && now - lastMovedAt >= rules.longStopMs) return { kind: 'long_stop' };
  return null;
}

/** Is it night in Pakistan at time `now` (ms)? */
export function isNight(now, rules = SAFETY) {
  const local = new Date(now + rules.timezoneOffsetMin * 60_000);
  const h = local.getUTCHours();
  return h >= rules.nightStartHour || h < rules.nightEndHour;
}

/** Should a new trip be shared automatically with trusted contacts? */
export function shouldAutoShare(settings, contacts, now, rules = SAFETY) {
  if (!contacts?.length) return false;
  const mode = settings?.autoShare ?? 'night';
  return mode === 'always' || (mode === 'night' && isNight(now, rules));
}

/** Chat is open from match until 30 minutes after the trip ends. */
export function chatOpen(trip, now, rules = SAFETY) {
  if (!trip) return false;
  const endedAt = trip.completedAt ?? trip.cancelledAt;
  if (trip.status === 'completed' || trip.status === 'cancelled') return endedAt != null && now - endedAt < rules.chatAfterTripMs;
  return true;
}

// Pakistani mobile numbers (03xx xxxxxxx, +92 3xx ...), long digit runs, emails,
// and WhatsApp/Instagram/Snapchat handles are hidden in chat so riders and
// drivers can't swap contact details (the main way harassment continues after a trip).
const CONTACT_PATTERNS = [
  /(?:\+|00)?\s*92[\s-]*3\d{2}[\s-]*\d{7}/g,
  /\b0\s*3\d{2}[\s-]*\d{7}\b/g,
  /\b(?:\d[\s-]?){9,}\d\b/g,
  /[\w.+-]+@[\w-]+\.[\w.]+/g,
  /\b(?:whats\s*app|wa\.me|insta(?:gram)?|snap(?:chat)?|ig)\b\s*[:@]?\s*@?[\w.]{3,}/gi,
  /(?:^|\s)@[\w.]{3,}/g,
];

/** Hide contact details. Returns { text, masked }. */
export function maskContactInfo(input) {
  let text = String(input ?? '').slice(0, 500);
  let masked = false;
  for (const re of CONTACT_PATTERNS) {
    text = text.replace(re, (m) => {
      masked = true;
      return (m.startsWith(' ') ? ' ' : '') + '[hidden]';
    });
  }
  return { text: text.trim(), masked };
}

export const QUICK_REPLIES = Object.freeze({
  rider: ['I am at the pickup point', 'Coming in 2 minutes', 'Please wait for me', 'Where are you exactly?'],
  driver: ['I have arrived', 'I am 2 minutes away', 'I am stuck in traffic', 'Please come to the main gate'],
});

/**
 * What kind of report is this, and what happens automatically?
 * Every report blocks the pair. Serious ones pause the other account at once
 * until the safety team reviews (the reported person isn't told who reported).
 */
export const REPORT_KINDS = Object.freeze({
  harassment: { label: 'Harassment or inappropriate behaviour', severity: 'serious' },
  contact_after_trip: { label: 'Contacted me after the trip', severity: 'serious' },
  unsafe_driving: { label: 'Unsafe or reckless driving', severity: 'high' },
  route_detour: { label: 'Took a wrong or strange route', severity: 'high' },
  wrong_person: { label: 'Different person or vehicle than shown', severity: 'serious' },
  asked_more_money: { label: 'Asked for more money than agreed', severity: 'medium' },
  rude: { label: 'Rude or disrespectful', severity: 'medium' },
  other: { label: 'Something else', severity: 'medium' },
});

const REPLY_HOURS = { serious: 1, high: 4, medium: 24 };

export function triageReport(kind) {
  const k = REPORT_KINDS[kind];
  if (!k) return null;
  return {
    severity: k.severity,
    autoBlock: true,
    autoSuspend: k.severity === 'serious',
    replyWithinHours: REPLY_HOURS[k.severity],
  };
}

/** Validate a trusted contact (name + Pakistani mobile). Returns cleaned contact or throws. */
export function cleanContact({ name, phone }) {
  const n = String(name ?? '').trim().slice(0, 40);
  const digits = String(phone ?? '').replace(/[^\d+]/g, '');
  const m = digits.match(/^(?:\+92|0092|92|0)?(3\d{9})$/);
  if (!n) throw Object.assign(new Error('Please add a name'), { code: 'bad_contact' });
  if (!m) throw Object.assign(new Error('Use a Pakistani mobile number, e.g. 0300 1234567'), { code: 'bad_contact' });
  return { name: n, phone: `+92${m[1]}` };
}

/** Show only the last 3 digits of a phone number. */
export const maskPhone = (p) => (p ? `•••• •••${String(p).slice(-3)}` : '');
