// In-memory "backend" for the local prototype. Everything is lost on restart.
// In the real system this becomes a Cloudflare Worker + Durable Object (live
// matching) + D1 (database). It uses the same rules from core/.
//
// It also SIMULATES things a real backend gets from phones: drivers moving on
// the map (tick), the ID-check provider's answer, and SMS to trusted contacts
// (kept in an "outbox" the admin page shows).

import {
  RULES, VEHICLES, CANCEL_REASONS, RATING_TAGS, ACTIVE_TRIP, RideError, checkEligibility, createRequest,
  raiseFare, cancelRequest, expireStale, makeOffer, withdrawOffer, chooseOffer, advanceTrip, rateTrip,
  updateAverage, visibleRequests, makePin, reliability, isBlockedPair, maxCounterFare,
} from '../core/offers.js';
import {
  SAFETY, QUICK_REPLIES, REPORT_KINDS, routeCheck, shouldAutoShare, chatOpen, maskContactInfo,
  triageReport, cleanContact, maskPhone, isNight,
} from '../core/safety.js';
import { haversineKm, roadKm, etaMinutes, stepTowards, pointAlongPath, pathKm } from '../core/geo.js';
import { PLACES, placeById, cleanPlace, inServiceArea, SERVICE_AREA } from '../core/places.js';
import { insideZone, randomPointInZone, cleanSector } from '../core/zone.js';
import { PROMOS, checkPromo, promoSplit, normalizeCode } from '../core/promo.js';
import { WALLET, cleanPercent, commissionOn, cleanAmount, cleanTid, parseEasypaisaSms } from '../core/commission.js';

export const DEMO_OTP = '123456'; // demo only: the real app sends a real SMS code

const approved = () => ({ status: 'approved', eligible: true, provider: 'demo-kyc', ref: 'KYC-DEMO', checkedAt: '2026-11-16' });
const prefs = () => ({ maxPickupKm: 5, onlineUntil: null });

export function seedUsers() {
  const base = { blocked: [], trustedContacts: [], savedPlaces: {}, settings: { autoShare: 'night' }, notifications: [], stats: { completed: 0, cancelledAfterMatch: 0, riderCancels: 0 } };
  return [
    { ...base, id: 'r1', name: 'Ayesha', role: 'rider', phone: '+923001112233', verification: approved(), rating: 4.9, ratingCount: 31, trips: 31,
      trustedContacts: [{ name: 'Ammi', phone: '+923004445566' }], savedPlaces: { home: placeById('modeltown'), work: placeById('liberty') },
      stats: { completed: 31, cancelledAfterMatch: 0, riderCancels: 1 } },
    { ...base, id: 'r2', name: 'Mehwish', role: 'rider', phone: '+923007778899', verification: { status: 'none' }, rating: null, ratingCount: 0, trips: 0 },
    { ...base, id: 'd1', name: 'Sana', role: 'driver', phone: '+923011112222', verification: approved(), rating: 4.9, ratingCount: 180, trips: 212,
      stats: { completed: 212, cancelledAfterMatch: 3, riderCancels: 0 },
      driver: { documentsStatus: 'approved', vehicleType: 'car', vehicle: 'Suzuki Cultus', colour: 'White', plate: 'LEA-1234', prefs: prefs() }, start: { lat: 31.514, lng: 74.348 } },
    { ...base, id: 'd2', name: 'Fatima', role: 'driver', phone: '+923013334444', verification: approved(), rating: 4.7, ratingCount: 50, trips: 58,
      stats: { completed: 58, cancelledAfterMatch: 4, riderCancels: 0 },
      driver: { documentsStatus: 'approved', vehicleType: 'car', vehicle: 'Honda City', colour: 'Grey', plate: 'LEB-5678', prefs: prefs() }, start: { lat: 31.493, lng: 74.33 } },
    { ...base, id: 'd4', name: 'Zainab', role: 'driver', phone: '+923015556666', verification: approved(), rating: 4.8, ratingCount: 70, trips: 95,
      stats: { completed: 95, cancelledAfterMatch: 1, riderCancels: 0 },
      driver: { documentsStatus: 'approved', vehicleType: 'bike', vehicle: 'Honda CD 70', colour: 'Red', plate: 'LEF-2468', prefs: prefs() }, start: { lat: 31.507, lng: 74.339 } },
    { ...base, id: 'd5', name: 'Maryam', role: 'driver', phone: '+923031112222', verification: approved(), rating: 4.9, ratingCount: 40, trips: 46,
      stats: { completed: 46, cancelledAfterMatch: 0, riderCancels: 0 },
      driver: { documentsStatus: 'approved', vehicleType: 'scooty', vehicle: 'United Scooty 100', colour: 'Pink', plate: 'LEG-3579', prefs: prefs() }, start: { lat: 31.503, lng: 74.336 } },
    { ...base, id: 'd6', name: 'Hira', role: 'driver', phone: '+923033334444', verification: approved(), rating: 4.8, ratingCount: 22, trips: 25,
      stats: { completed: 25, cancelledAfterMatch: 0, riderCancels: 0 },
      driver: { documentsStatus: 'approved', vehicleType: 'bicycle', vehicle: 'Sohrab city bicycle', colour: 'Mint', plate: '', prefs: prefs() }, start: { lat: 31.501, lng: 74.302 } },
    { ...base, id: 'd7', name: 'Amna', role: 'driver', phone: '+923035556666', verification: approved(), rating: 5.0, ratingCount: 64, trips: 70,
      stats: { completed: 70, cancelledAfterMatch: 0, riderCancels: 0 },
      driver: { documentsStatus: 'approved', vehicleType: 'premium', vehicle: 'Toyota Corolla Altis 2023', colour: 'Pearl white', plate: 'LEH-8080', prefs: prefs() }, start: { lat: 31.511, lng: 74.345 } },
    { ...base, id: 'd3', name: 'Hina', role: 'driver', phone: '+923017778888', verification: approved(), rating: null, ratingCount: 0, trips: 0,
      driver: { documentsStatus: 'pending', vehicleType: 'car', vehicle: 'Toyota Yaris', colour: 'Black', plate: 'LEC-9012', prefs: prefs(),
        docs: { licence: true, registration: true, vehiclePhoto: true }, conductAcceptedAt: 0, appliedAt: 0 }, start: { lat: 31.505, lng: 74.34 } },
    // Demo robot riders: they send requests to a real person testing the driver side (prototype only).
    { ...base, id: 'r3', name: 'Nida', role: 'rider', bot: true, phone: '+923021112233', verification: approved(), rating: 4.8, ratingCount: 12, trips: 12 },
    { ...base, id: 'r4', name: 'Sadia', role: 'rider', bot: true, phone: '+923024445566', verification: approved(), rating: 4.6, ratingCount: 7, trips: 7 },
  ];
}

const firstName = (n) => String(n || '').split(' ')[0];
const publicUser = (u) => u && ({
  id: u.id, name: firstName(u.name), rating: u.rating, trips: u.trips, verified: u.verification?.status === 'approved',
  vehicleType: u.driver?.vehicleType ?? null, vehicle: u.driver?.vehicle ?? null, colour: u.driver?.colour ?? null, plate: u.driver?.plate ?? null,
  reliability: u.driver ? reliability(u.stats) : null,
});
const normalizePhone = (p) => {
  const m = String(p ?? '').replace(/[^\d+]/g, '').match(/^(?:\+92|0092|92|0)?(3\d{9})$/);
  if (!m) throw new RideError('bad_phone', 'Enter a Pakistani mobile number, e.g. 0300 1234567');
  return `+92${m[1]}`;
};
const PK_OFFSET = SAFETY.timezoneOffsetMin * 60_000;
const startOfDayPK = (t) => Math.floor((t + PK_OFFSET) / 86_400_000) * 86_400_000 - PK_OFFSET;

// live: true = the real pilot server (Cloudflare). No demo people, no robots, no simulated
// driving (Captains' phones send their location), sign-in with phone + PIN, and ID checks
// are done in person by the safety team.
export const STALE_DRIVER_MS = 3 * 60_000; // a Captain whose phone stops reporting goes offline
export const PIN_TRIES = 5;
// Photos people send for the manual check. They are deleted as soon as staff decide.
export const VERIFY_PHOTOS = ['cnicFront', 'cnicBack', 'selfie'];
export const DOC_PHOTOS = ['licence', 'registration', 'vehiclePhoto'];
export const PHOTO_KINDS = [...VERIFY_PHOTOS, ...DOC_PHOTOS];
export const RETRY_REASONS = {
  blurry: 'Your photos were not clear. Please take them again in good light.',
  mismatch: 'Your selfie or name did not match your CNIC. Please try again.',
  cnic_number: 'The CNIC number did not match the card. Please check it and try again.',
};
export const PIN_LOCK_MS = 15 * 60_000;

export function createStore({ now = () => Date.now(), random = Math.random, schedule = (fn, ms) => setTimeout(fn, ms), simStepKm = 0.35, bots = false, routeLookup = null, launchZone = null, live = false } = {}) {
  let users, online, requests, trips, cases, alerts, outbox, seq, caseSeq, waitlist, payouts, sessions, audit, settings, topups, receipts, relaySeenAt, deletions, errors;
  let staffSessions = {}; // safety console sign-ins: token -> expiry (saved, so a server restart doesn't sign staff out)
  // ------------------------------------------------ change tracking (saving + live updates)
  // The pilot server saves only the records that changed (one storage row each) and pushes
  // fresh screens only to the people affected. Reading a record inside a change marks it.
  const changed = new Set(); // storage keys to write
  const removed = new Set(); // storage keys to delete
  const archiveOut = new Map(); // old trips leaving memory: archive key -> trip
  let hint = { users: new Set(), requests: false, moved: new Set(), any: false };
  let tracking = 0;
  const mark = (k) => { changed.add(k); removed.delete(k); hint.any = true; };
  const peek = (m, k) => Map.prototype.get.call(m, k); // read without marking
  const tripsOf = new Map(); // userId -> Set(tripId), so screens don't scan every trip
  class Tracked extends Map {
    constructor(prefix, opts = {}) { super(); this.p = prefix; this.whole = opts.whole ?? null; this.onPut = opts.onPut ?? null; this.onDel = opts.onDel ?? null; }
    touch(k, v) {
      mark(this.whole ?? this.p + k);
      if (this.p === 'u:') hint.users.add(k);
      else if (this.p === 'r:') { hint.requests = true; if (v) hint.users.add(v.riderId); }
      else if (this.p === 't:' && v) { hint.users.add(v.riderId); hint.users.add(v.driverId); }
      else if (this.p === 'o:') hint.moved.add(k);
    }
    get(k) { const v = super.get(k); if (tracking && v !== undefined) this.touch(k, v); return v; }
    set(k, v) { this.touch(k, v); this.onPut?.(k, v); return super.set(k, v); }
    delete(k) {
      if (!super.has(k)) return false;
      const v = super.get(k);
      this.onDel?.(k, v);
      if (this.whole) mark(this.whole); else { changed.delete(this.p + k); removed.add(this.p + k); hint.any = true; }
      if (this.p === 'r:') hint.requests = true;
      if (this.p === 'o:') hint.moved.add(k);
      return super.delete(k);
    }
  }
  const indexTrip = (id, t) => { for (const u of [t.riderId, t.driverId]) { if (!u) continue; if (!tripsOf.has(u)) tripsOf.set(u, new Set()); tripsOf.get(u).add(id); } };
  const unindexTrip = (id, t) => { for (const u of [t.riderId, t.driverId]) tripsOf.get(u)?.delete(id); };
  const newMaps = () => {
    tripsOf.clear();
    return {
      users: new Tracked('u:'), sessions: new Tracked('s:'), online: new Tracked('o:', { whole: 'm:online' }),
      requests: new Tracked('r:'), trips: new Tracked('t:', { onPut: indexTrip, onDel: unindexTrip }),
    };
  };
  const tripsOfUser = (id) => [...(tripsOf.get(id) ?? [])].map((t) => peek(trips, t)).filter(Boolean);
  let counters = { commissionTotal: 0 };
  let pushQueue = []; // phone notifications waiting to be sent (live): { token, title, body, urgent, data }
  const PUSH_KINDS = new Set(['offer', 'ok', 'warn', 'danger', 'info', 'request']);
  let lastHousekeep = 0;

  const zone = launchZone; // null = the whole service area (tests); the server passes the beta zone
  let zoneDeviceCheck = true; // riders' phones must be inside the zone to see the ride screen
  const listeners = new Set();

  function reset() {
    ({ users, sessions, online, requests, trips } = newMaps());
    for (const u of live ? [] : seedUsers()) users.set(u.id, structuredClone(u));
    counters = { commissionTotal: 0 };
    audit = []; // every staff action, newest last
    settings = { commissionPercent: 0, collectNumber: null, minBalance: WALLET.defaultMinBalance }; // 0% during the pilot
    topups = []; // Captains' EasyPaisa top-ups, waiting for / confirmed by the founder
    receipts = []; // EasyPaisa "money received" SMS forwarded by the founder's phone
    relaySeenAt = null;
    deletions = []; // account deletion requests from the web page (no app needed)
    errors = []; // app crashes / errors reported by phones
    if (zone && !live) {
      // Beta: the seed Captains wait inside the zone; Ayesha's saved places are zone stops.
      for (const u of users.values()) if (u.driver) u.start = randomPointInZone(zone, random);
      const r1 = users.get('r1');
      r1.savedPlaces = { home: { ...zone.places[1] }, work: { ...zone.places[2] } };
    }
    for (const u of users.values()) if (u.driver?.documentsStatus === 'approved') online.set(u.id, { location: u.start, lastMovedAt: now() });
    cases = [];
    alerts = [];
    outbox = [];
    seq = 0;
    caseSeq = 1000;
    waitlist = [];
    payouts = [];
    seen.clear(); botMemo.clear(); botBusy.clear();
    emit();
  }

  const nextId = (p) => { mark('m:core'); return `${p}${++seq}`; };
  const emit = () => listeners.forEach((fn) => fn());
  const err = (code, msg) => { throw new RideError(code, msg); };
  const user = (id) => {
    const u = users.get(id);
    if (!u || u.deleted) err('unknown_user', 'Unknown user');
    return u;
  };
  const notify = (userId, text, kind = 'info') => {
    const u = peek(users, userId);
    if (!u) return;
    users.touch(userId);
    // The same message as a phone notification, so it arrives even when the app is closed.
    if (live && u.pushTokens?.length && PUSH_KINDS.has(kind)) {
      for (const p of u.pushTokens) pushQueue.push({ token: p.token, title: kind === 'danger' ? 'Nisa · Safety' : 'Nisa', body: text, urgent: kind === 'danger', data: { kind } });
    }
    u.notifications.push({ id: nextId('n'), text, kind, at: now() });
    if (u.notifications.length > 30) u.notifications.shift();
  };
  // Live: the full number and text wait here until the founder's helper phone sends them (relayOutbox).
  // secret: a sign-up code, never shown to staff.
  const sms = (to, text, { secret = false } = {}) => {
    mark('m:outbox');
    outbox.push({ id: nextId('sms'), to: to.name, phone: maskPhone(to.phone), text: secret ? 'Sign-up code (hidden)' : text, at: now(),
      ...(live ? { raw: to.phone, rawText: text, sent: false } : {}) });
    if (outbox.length > 300) outbox.shift();
  };
  let features = { autoId: false, phoneCodes: false };
  const signupCodes = new Map(); // phone -> { code, exp, tries, sentAt[] } (memory only: codes last 10 minutes)
  let relayPolledAt = 0; // memory only, so polling costs no storage writes
  const SMS_MAX_AGE_MS = 30 * 60_000;
  const relayAlive = () => now() - Math.max(relayPolledAt, relaySeenAt ?? 0) < 5 * 60_000;

  /** The helper phone asks what to send. */
  function relayOutbox() {
    relayPolledAt = now();
    const t = now();
    return { messages: outbox.filter((m) => m.raw && !m.sent && t - m.at < SMS_MAX_AGE_MS).slice(0, 10).map((m) => ({ id: m.id, phone: m.raw, text: m.rawText })) };
  }
  function relaySent(ids) {
    return mutate(() => {
      relayPolledAt = now();
      const set = new Set((Array.isArray(ids) ? ids : []).map(String));
      let n = 0;
      for (const m of outbox) if (set.has(m.id) && !m.sent) { m.sent = true; m.sentAt = now(); delete m.raw; delete m.rawText; n++; }
      if (n) mark('m:outbox');
      return { marked: n };
    });
  }

  /** Live sign-up: a 6-digit code by SMS proves the number is hers (only while the helper phone is on). */
  function needsPhoneCode() { return live && features.phoneCodes && relayAlive(); }
  function sendSignupCode(phone) {
    const p = normalizePhone(phone);
    const t = now();
    const prev = signupCodes.get(p);
    const recent = (prev?.sentAt ?? []).filter((x) => t - x < 3_600_000);
    if (recent.length && t - recent[recent.length - 1] < 45_000) return { sent: true, again: false };
    if (recent.length >= 5) err('too_many_codes', 'Too many codes for this number. Try again in an hour.');
    const b = new Uint32Array(1);
    globalThis.crypto.getRandomValues(b);
    const code = String(b[0] % 1_000_000).padStart(6, '0');
    signupCodes.set(p, { code, exp: t + 10 * 60_000, tries: 0, sentAt: [...recent, t] });
    mutate(() => sms({ name: 'Sign-up', phone: p }, `Your Nisa code is ${code}. It works for 10 minutes. Never share it, not even with Nisa staff.`, { secret: true }));
    return { sent: true, again: true };
  }
  function checkSignupCode(phone, code) {
    const p = normalizePhone(phone);
    const c = signupCodes.get(p);
    if (!c || c.exp < now()) err('code_expired', 'That code has expired. Go back and ask for a new one.');
    if (c.tries >= 5) err('code_expired', 'Too many wrong codes. Go back and ask for a new one.');
    if (String(code ?? '').trim() !== c.code) { c.tries++; err('wrong_code', 'That code is not right. Check the SMS and try again.'); }
    signupCodes.delete(p);
  }

  function sweep() {
    const t = now();
    for (const [id, r] of requests) {
      const next = expireStale(r, t);
      if (next !== r) {
        if (next.status === 'expired' && r.status === 'open') notify(r.riderId, 'No driver was chosen in time. Try again, maybe with a higher offer.', 'warn');
        requests.set(id, next);
      }
    }
    for (const [driverId, o] of online) {
      if (live && t - (o.seenAt ?? o.lastMovedAt ?? 0) > STALE_DRIVER_MS && !activeTripOf(driverId)) {
        online.delete(driverId);
        notify(driverId, 'You went offline because the app stopped sending your location. Keep the app open while you are online.', 'warn');
        continue;
      }
      const until = users.get(driverId)?.driver?.prefs?.onlineUntil;
      if (until && t >= until && !activeTripOf(driverId)) {
        online.delete(driverId);
        users.touch(driverId);
        peek(users, driverId).driver.prefs.onlineUntil = null;
        notify(driverId, 'You are now offline (your "online until" time was reached). Get home safe!', 'info');
        void o;
      }
    }
  }
  const activeTripOf = (userId) => tripsOfUser(userId).find((t) => ACTIVE_TRIP.includes(t.status));
  const openRequestOf = (riderId) => [...requests.values()].find((r) => r.riderId === riderId && r.status === 'open');
  const unratedTripOf = (userId) => tripsOfUser(userId).sort((a, b) => b.createdAt - a.createdAt).find((t) =>
    t.status === 'completed' && ((t.riderId === userId && !t.ratings.byRider) || (t.driverId === userId && !t.ratings.byDriver)));

  // ------------------------------------------------------ launch zone + promo
  const inZone = (p) => !zone || insideZone(p, zone.polygon);
  const zonePlaces = () => (zone ? zone.places : PLACES);
  const zoneView = () => (zone ? { id: zone.id, name: zone.name, short: zone.short, polygon: zone.polygon, dropoffInside: zone.dropoffInside, deviceCheck: zoneDeviceCheck } : null);
  function checkZone(from, to) {
    if (!zone) return;
    if (!inZone(from)) err('outside_zone', `During the private beta, pickups are only inside ${zone.short}.`);
    if (zone.dropoffInside && !inZone(to)) err('outside_zone', `During the private beta, drop-offs are only inside ${zone.short}.`);
  }
  /** Rides using a code: open requests + trips that aren't cancelled. */
  function promoUsage(code, riderId) {
    const live = [
      ...[...requests.values()].filter((r) => r.status === 'open' && r.promo?.code === code).map((r) => r.riderId),
      ...[...trips.values()].filter((t) => t.promo?.code === code && t.status !== 'cancelled').map((t) => t.riderId),
    ];
    return { total: live.length, mine: live.filter((id) => id === riderId).length };
  }
  function promoCheck(riderId, { code, fare }) {
    user(riderId);
    const c = checkPromo(code, promoUsage(normalizeCode(code), riderId));
    if (!c.ok) err(c.code, c.message);
    const split = Number.isFinite(Number(fare)) ? promoSplit(Number(fare), c.promo) : null;
    return { code: c.promo.code, title: c.promo.title, capPkr: c.promo.capPkr, percentOff: c.promo.percentOff, ...(split ?? {}) };
  }

  function mutate(fn) {
    tracking++;
    try {
      sweep();
      const out = fn();
      emit();
      return out;
    } finally { tracking--; }
  }

  // ------------------------------------------------------------ auth (demo)
  function startPhone(phone) {
    const p = normalizePhone(phone);
    return { phone: p, sent: true, demoCode: DEMO_OTP };
  }

  function verifyCode(phone, code, role) {
    return mutate(() => {
      const p = normalizePhone(phone);
      if (String(code).trim() !== DEMO_OTP) err('wrong_code', 'That code is not right. Check the SMS and try again.');
      const existing = [...users.values()].find((u) => u.phone === p && !u.deleted);
      if (existing) return { userId: existing.id, isNew: false };
      if (!['rider', 'driver'].includes(role)) err('bad_role', 'Choose rider or driver');
      const id = nextId('u');
      users.set(id, {
        id, role, phone: p, name: '', verification: { status: 'none' }, rating: null, ratingCount: 0, trips: 0, blocked: [],
        trustedContacts: [], savedPlaces: {}, settings: { autoShare: 'night' }, notifications: [], createdAt: now(),
        stats: { completed: 0, cancelledAfterMatch: 0, riderCancels: 0 },
        ...(role === 'driver' ? { driver: { documentsStatus: 'none', prefs: prefs() }, start: { lat: 31.509, lng: 74.342 } } : {}),
      });
      return { userId: id, isNew: true };
    });
  }

  function setProfile(userId, { name }) {
    return mutate(() => {
      const n = String(name ?? '').trim().slice(0, 40);
      if (n.length < 2) err('bad_name', 'Please enter your name');
      user(userId).name = n;
      return { ok: true };
    });
  }

  /** One account, two modes: switch between riding and driving (not mid-trip or while online). */
  function switchRole(userId, role) {
    return mutate(() => {
      if (!['rider', 'driver'].includes(role)) err('bad_role', 'Choose rider or driver');
      const u = user(userId);
      if (u.role === role) return { role };
      if (activeTripOf(userId)) err('on_trip', 'Finish your trip first');
      if (openRequestOf(userId)) err('already_requesting', 'Cancel your ride request first');
      if (online.has(userId)) err('online', 'Go offline before you switch to riding');
      u.role = role;
      if (role === 'driver' && !u.driver) u.driver = { documentsStatus: 'none', prefs: prefs() };
      if (role === 'driver' && !u.start) u.start = { lat: 31.509, lng: 74.342 };
      return { role };
    });
  }

  // ----------------------------------------------- women-only verification
  // The real app opens the provider's secure CNIC + liveness screen. The provider
  // then calls OUR server with the result. Here a fake provider answers after 3 s.
  function startVerification(userId, cnic = null, auto = null) {
    return mutate(() => {
      const u = user(userId);
      if (u.verification.status === 'approved') return u.verification;
      if (live) {
        const missing = VERIFY_PHOTOS.filter((k) => !u.photos?.[k]);
        if (missing.length && !auto) err('missing_photos', 'Please add both sides of your CNIC and a selfie.');
        if (!cnic?.hash) err('bad_cnic', 'Enter your 13-digit CNIC number.');
        const twin = [...users.values()].find((x) => x.id !== userId && x.cnic?.hash === cnic.hash && (!x.deleted || x.suspended?.banned));
        if (twin) err('cnic_used', 'This CNIC is already linked to another account. Please contact support.');
        u.cnic = { hash: cnic.hash, last4: cnic.last4, femaleDigit: cnic.femaleDigit };
      }
      u.verification = auto
        ? { status: 'pending', provider: 'didit', sessionId: auto.sessionId, url: auto.url, ref: `KYC-${nextId('')}`, submittedAt: now() }
        : { status: 'pending', provider: live ? 'in-person' : 'demo-kyc', ref: `KYC-${nextId('')}`, submittedAt: now() };
      if (!live) schedule(() => providerResult(userId, { eligible: true }), 3000);
      return u.verification;
    });
  }

  function providerResult(userId, { eligible }) {
    const u = users.get(userId);
    if (!u || u.verification.status !== 'pending') return;
    mutate(() => {
      u.verification = { ...u.verification, status: eligible ? 'approved' : 'rejected', eligible, checkedAt: now() };
      notify(userId, eligible ? 'You are verified. Welcome!' : 'We could not verify your eligibility.', eligible ? 'ok' : 'warn');
    });
  }

  /** Free AI pre-check result (flags only) for the check that is still waiting. */
  function setPrecheck(userId, ref, result) {
    mutate(() => {
      const u = users.get(userId); // read inside mutate so the change is saved
      if (!u || u.verification.status !== 'pending' || u.verification.ref !== ref) return;
      u.verification = { ...u.verification, precheck: { ...result, at: now() } };
    });
  }

  /** Checks the CNIC number before a Didit session is made (same rules as startVerification). */
  function checkCnicFree(userId, hash) {
    const u = user(userId);
    if (u.verification.status === 'approved') err('bad_state', 'You are already verified');
    if ([...users.values()].some((x) => x.id !== userId && x.cnic?.hash === hash && (!x.deleted || x.suspended?.banned))) err('cnic_used', 'This CNIC is already linked to another account. Please contact support.');
  }

  /** Didit's answer (from its signed webhook). idHash: hash of the number read from the card. */
  function kycResult({ userId, sessionId, status, gender, idHash }) {
    const u = users.get(userId);
    if (!u || u.verification.provider !== 'didit' || u.verification.sessionId !== sessionId || u.verification.status !== 'pending') return { ignored: true };
    return mutate(() => {
      const v = u.verification;
      const t = now();
      if (status === 'approved') {
        if (gender !== 'F') {
          u.verification = { ...v, status: 'rejected', eligible: false, checkedAt: t, url: null };
          notify(userId, 'We could not verify your eligibility.', 'warn');
        } else if (idHash && u.cnic?.hash && idHash !== u.cnic.hash) {
          u.verification = { ...v, provider: 'in-person', url: null, note: 'The CNIC number you typed is different from your card. Please visit the sign-up desk.' };
        } else {
          u.verification = { ...v, status: 'approved', eligible: true, checkedAt: t, url: null };
          notify(userId, 'You are verified. Welcome!', 'ok');
        }
      } else if (status === 'in review') {
        u.verification = { ...v, url: null, note: 'Our team is taking a second look. This screen changes by itself.' };
      } else if (['declined', 'abandoned', 'expired'].includes(status)) {
        u.verification = { status: 'none', note: status === 'declined'
          ? 'The automatic check did not pass. Try again in good light, or visit the sign-up desk with your CNIC.'
          : 'The check was not finished. Please start it again.' };
      } else return { ignored: true };
      return { status: u.verification.status };
    });
  }

  function applyDriver(userId, app) {
    return mutate(() => {
      const u = user(userId);
      if (u.role !== 'driver') err('not_driver', 'This account is not a driver account');
      const vt = app.vehicleType;
      if (!VEHICLES[vt]) err('bad_vehicle', 'Choose a bicycle, scooty, bike, car or premium car');
      const needs = VEHICLES[vt];
      const vehicle = String(app.vehicle ?? '').trim().slice(0, 40);
      const colour = String(app.colour ?? '').trim().slice(0, 20);
      const plate = String(app.plate ?? '').trim().toUpperCase().slice(0, 12);
      if (!vehicle || !colour || (needs.plate && !/^[A-Z]{2,4}[- ]?\d{1,4}$/.test(plate))) err('bad_vehicle_info', needs.plate ? 'Add the make and model, colour and number plate (e.g. LEA-1234)' : 'Add the make and model and colour');
      const docs = live ? Object.fromEntries(DOC_PHOTOS.map((k) => [k, Boolean(u.photos?.[k])])) : app.docs || {};
      if (!needs.docs.every((k) => docs[k])) err('missing_docs', live ? 'Please add a photo of each document' : 'Please add all documents');
      if (!app.conductAccepted) err('conduct_required', 'Please accept the code of conduct');
      u.driver = { ...u.driver, documentsStatus: 'pending', vehicleType: vt, vehicle, colour, plate: needs.plate ? plate : '', docs, conductAcceptedAt: now(), appliedAt: now() };
      return u.driver;
    });
  }

  // ---------------------------------------------------- settings & safety
  function updateSettings(userId, patch) {
    return mutate(() => {
      const u = user(userId);
      if (patch.autoShare !== undefined) {
        if (!['night', 'always', 'off'].includes(patch.autoShare)) err('bad_setting', 'Unknown option');
        u.settings.autoShare = patch.autoShare;
      }
      if (patch.savedPlaces) {
        for (const [k, v] of Object.entries(patch.savedPlaces)) {
          if (!['home', 'work'].includes(k)) continue;
          if (!v) { delete u.savedPlaces[k]; continue; }
          const place = cleanPlace(v);
          if (!place) err('bad_place', 'Unknown place');
          if (!inServiceArea(place)) err('outside_area', `We only serve ${SERVICE_AREA.name} for now`);
          u.savedPlaces[k] = place;
        }
      }
      if (patch.payoutNumber !== undefined && u.driver) {
        // EasyPaisa / JazzCash wallet number for promo payouts (only the safety team sees it in full).
        u.driver.payoutNumber = patch.payoutNumber ? normalizePhone(patch.payoutNumber) : null;
      }
      if (patch.driverPrefs && u.driver) {
        const { maxPickupKm, onlineUntil } = patch.driverPrefs;
        if (maxPickupKm !== undefined) {
          if (![2, 3, 5].includes(Number(maxPickupKm))) err('bad_setting', 'Choose 2, 3 or 5 km');
          u.driver.prefs.maxPickupKm = Number(maxPickupKm);
        }
        if (onlineUntil !== undefined) u.driver.prefs.onlineUntil = onlineUntil ? Number(onlineUntil) : null;
      }
      return u.settings;
    });
  }

  function addContact(userId, contact) {
    return mutate(() => {
      const u = user(userId);
      if (u.trustedContacts.length >= SAFETY.maxTrustedContacts) err('too_many', `Up to ${SAFETY.maxTrustedContacts} trusted contacts`);
      let c;
      try { c = cleanContact(contact); } catch (e) { err(e.code, e.message); }
      if (u.trustedContacts.some((x) => x.phone === c.phone)) err('duplicate', 'This number is already a trusted contact');
      u.trustedContacts.push(c);
      sms(c, `${firstName(u.name) || 'A friend'} added you as a trusted contact on Nisa. You may get trip links or safety alerts from her.`);
      return u.trustedContacts;
    });
  }

  function removeContact(userId, index) {
    return mutate(() => {
      const u = user(userId);
      u.trustedContacts.splice(Number(index), 1);
      return u.trustedContacts;
    });
  }

  function block(userId, otherId) {
    return mutate(() => {
      const u = user(userId);
      if (!users.has(otherId)) err('unknown_user', 'Unknown user');
      if (!u.blocked.includes(otherId)) u.blocked.push(otherId);
      return { ok: true };
    });
  }

  function deleteAccount(userId) {
    return mutate(() => {
      const u = user(userId);
      if (activeTripOf(userId)) err('on_trip', 'Finish or cancel your trip first');
      const r = openRequestOf(userId);
      if (r) requests.set(r.id, cancelRequest(r, { riderId: userId, now: now() }));
      online.delete(userId);
      // Personal data removed now; trip and safety records kept (anonymised) for the legal retention period.
      Object.assign(u, { deleted: true, deletedAt: now(), name: 'Deleted user', phone: null, trustedContacts: [], savedPlaces: {}, notifications: [], pin: null });
      for (const [k, v] of sessions) if (v.userId === userId) sessions.delete(k);
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------- rider
  function requestRide(riderId, { pickupId, dropoffId, pickup, dropoff, fare, vehicle = 'car', note = '', route = null, promoCode = null }) {
    return mutate(() => {
      if (openRequestOf(riderId)) err('already_requesting', 'You already have an open request');
      if (activeTripOf(riderId)) err('on_trip', 'You are already on a trip');
      const from = cleanPlace(pickup ?? pickupId), to = cleanPlace(dropoff ?? dropoffId);
      if (!from || !to) err('missing_places', 'Choose a pickup and a drop-off');
      if (!inServiceArea(from) || !inServiceArea(to)) err('outside_area', `We only serve ${SERVICE_AREA.name} for now`);
      checkZone(from, to);
      let promo = null;
      if (promoCode) {
        const c = checkPromo(promoCode, promoUsage(normalizeCode(promoCode), riderId));
        if (!c.ok) err(c.code, c.message);
        promo = { code: c.promo.code, capPkr: c.promo.capPkr, percentOff: c.promo.percentOff };
      }
      const r = createRequest({
        id: nextId('q'), rider: user(riderId), pickup: from, dropoff: to, fare, vehicle, route,
        note: maskContactInfo(note).text, now: now(),
      });
      r.promo = promo;
      requests.set(r.id, r);
      const t = now();
      const ridersById = { [riderId]: user(riderId) };
      for (const [driverId, o] of online) {
        if (activeTripOf(driverId)) continue;
        if (Boolean(peek(users, driverId)?.reviewer) !== Boolean(ridersById[riderId].reviewer)) continue;
        if (visibleRequests([r], { driver: users.get(driverId), location: o.location, ridersById, now: t }).length) {
          notify(driverId, `New ${VEHICLES[r.vehicle].label.toLowerCase()} request: ${r.pickup.name} → ${r.dropoff.name}, ${RULES.currency} ${r.fare}`, 'request');
        }
      }
      return r;
    });
  }

  const getRequest = (requestId) => requests.get(requestId) ?? err('request_not_found', 'Request not found');

  function raise(riderId, requestId, fare) {
    return mutate(() => {
      const r = raiseFare(getRequest(requestId), { riderId, fare, now: now() });
      requests.set(r.id, r);
      return r;
    });
  }

  function cancel(riderId, requestId) {
    return mutate(() => {
      const r = cancelRequest(getRequest(requestId), { riderId, now: now() });
      requests.set(r.id, r);
      return r;
    });
  }

  /** Who made this offer and where is she? (the server uses it to fetch the road route to the pickup) */
  function offerDriver(requestId, offerId) {
    const r = requests.get(requestId);
    const o = r?.offers.find((x) => x.id === offerId);
    return o ? { driverId: o.driverId, location: online.get(o.driverId)?.location ?? null, pickup: r.pickup } : null;
  }

  /** The road route to the pickup arrives a moment after the match (the rider isn't kept waiting). */
  function setApproach(tripId, coords) {
    if (!coords?.length) return false;
    return mutate(() => {
      const t = trips.get(tripId);
      if (!t || t.status !== 'driver_on_way' || t.approach) return false;
      t.approach = coords;
      return true;
    });
  }

  function choose(riderId, requestId, offerId, { approach = null } = {}) {
    return mutate(() => {
      const r0 = getRequest(requestId);
      const offer = r0.offers.find((o) => o.id === offerId);
      const driverBusy = offer ? Boolean(activeTripOf(offer.driverId)) : false;
      const { request, trip } = chooseOffer(r0, { riderId, offerId, now: now(), tripId: nextId('t'), pin: makePin(random), driverBusy });
      trip.shareToken = Math.floor(random() * 1e12).toString(36) + nextId('s');
      trip.messages = [];
      trip.sharedWith = [];
      trip.approach = Array.isArray(approach) && approach.length > 1 ? approach : null;
      trip.simKm = 0;
      if (request.promo) {
        // Promo ride: the rider pays `riderPays` in cash; Nisa owes the Captain `covered`.
        const { covered, riderPays } = promoSplit(trip.fare, PROMOS[request.promo.code] ?? request.promo);
        trip.promo = { code: request.promo.code, covered, riderPays, paidAt: null, payoutId: null };
      }
      requests.set(request.id, request);
      trips.set(trip.id, trip);
      const rider = user(riderId);
      if (shouldAutoShare(rider.settings, rider.trustedContacts, now())) shareTrip(trip, rider, true);
      for (const o of request.offers) {
        if (o.status === 'declined') notify(o.driverId, `${firstName(rider.name)} chose another driver this time.`, 'info');
      }
      notify(trip.driverId, trip.promo
        ? `${firstName(rider.name)} chose you! Go to ${trip.pickup.name}. Launch ride: collect ${RULES.currency} ${trip.promo.riderPays} cash, Nisa pays you ${RULES.currency} ${trip.promo.covered}.`
        : `${firstName(rider.name)} chose you! Go to ${trip.pickup.name}. Fare ${RULES.currency} ${trip.fare} (cash).`, 'ok');
      // The chosen driver's offers on other requests are withdrawn.
      for (const [id, other] of requests) {
        if (id === request.id) continue;
        const mine = other.offers.find((o) => o.driverId === trip.driverId && o.status === 'pending');
        if (mine) requests.set(id, withdrawOffer(other, { driverId: trip.driverId, offerId: mine.id }));
      }
      return trip;
    });
  }

  function shareTrip(trip, rider, auto = false, contactName = null) {
    if (live) {
      // The real app can't send SMS for her: her own phone opens WhatsApp/SMS with the link.
      if (auto) { notify(rider.id, `It's night: share this trip with ${rider.trustedContacts.map((c) => c.name).join(', ')}. Tap Share on the trip screen.`, 'info'); return trip.sharedWith; }
      for (const c of rider.trustedContacts) if ((!contactName || c.name === contactName) && !trip.sharedWith.includes(c.name)) trip.sharedWith.push(c.name);
      return trip.sharedWith;
    }
    const fresh = rider.trustedContacts.filter((c) => !trip.sharedWith.includes(c.name));
    for (const c of fresh) {
      sms(c, `${firstName(rider.name)} is on a ${(VEHICLES[trip.vehicle]?.label ?? trip.vehicle).toLowerCase()} ride to ${trip.dropoff.name}. Follow live: /track/${trip.shareToken}`);
      trip.sharedWith.push(c.name);
    }
    if (auto && fresh.length) notify(rider.id, `It's night, so we shared this trip with ${fresh.map((c) => c.name).join(', ')} automatically.`, 'ok');
    return trip.sharedWith;
  }

  function share(userId, tripId, contactName = null) {
    return mutate(() => {
      const t = getTrip(tripId);
      if (t.riderId !== userId) err('not_allowed', 'Only the rider can share her trip');
      const rider = user(userId);
      if (!rider.trustedContacts.length && !live) err('no_contacts', 'Add a trusted contact first (Safety → Trusted contacts)');
      return { sharedWith: shareTrip(t, rider, false, contactName), link: `/track/${t.shareToken}`, contacts: rider.trustedContacts.map((c) => ({ name: c.name, phone: c.phone })) };
    });
  }

  // --------------------------------------------------------------- driver
  function setOnline(driverId, isOnline, location) {
    return mutate(() => {
      const d = user(driverId);
      const ok = checkEligibility(d, 'driver');
      if (isOnline && !ok.ok) err(ok.reason, 'Driver is not approved yet');
      if (isOnline && walletBlock(d)) err('low_balance', walletBlock(d));
      if (!isOnline && activeTripOf(driverId)) err('on_trip', "Can't go offline during a trip");
      let loc = location ? cleanPlace(location) : null;
      if (d.reviewer) loc = reviewerSpot(); // Google's reviewers aren't in Lahore: a fixed spot in the zone
      if (isOnline && live && !loc && !online.get(driverId)?.location) err('need_location', 'Turn on location so riders can find you');
      if (isOnline) online.set(driverId, { location: loc ? { lat: loc.lat, lng: loc.lng } : online.get(driverId)?.location ?? d.start, lastMovedAt: now(), seenAt: now() });
      else {
        online.delete(driverId);
        d.driver.prefs.onlineUntil = null;
        for (const [id, r] of requests) {
          const mine = r.offers.find((o) => o.driverId === driverId && o.status === 'pending');
          if (mine) requests.set(id, withdrawOffer(r, { driverId, offerId: mine.id }));
        }
      }
      return isOnline;
    });
  }

  function offer(driverId, requestId, price) {
    return mutate(() => {
      const loc = online.get(driverId)?.location;
      if (!loc) err('offline', 'Go online first');
      if (activeTripOf(driverId)) err('on_trip', 'Finish your current trip first');
      const r0 = getRequest(requestId);
      const driver = user(driverId);
      if (walletBlock(driver)) err('low_balance', walletBlock(driver));
      if (Boolean(driver.reviewer) !== Boolean(peek(users, r0.riderId)?.reviewer)) err('request_closed', 'This request is no longer open');
      const { request, offer: o } = makeOffer(r0, {
        id: nextId('o'), driver, rider: users.get(r0.riderId), driverLocation: loc, price, now: now(),
      });
      requests.set(request.id, request);
      notify(r0.riderId, o.kind === 'accept'
        ? `${firstName(driver.name)} accepted ${RULES.currency} ${o.price} · ${o.etaMin} min away`
        : `${firstName(driver.name)} offered ${RULES.currency} ${o.price} · ${o.etaMin} min away`, 'offer');
      return o;
    });
  }

  function withdraw(driverId, requestId, offerId) {
    return mutate(() => {
      const r = withdrawOffer(getRequest(requestId), { driverId, offerId });
      requests.set(r.id, r);
      return r;
    });
  }

  // ----------------------------------------------------------------- trip
  const getTrip = (id) => trips.get(id) ?? err('trip_not_found', 'Trip not found');

  function tripAction(userId, tripId, action, { pin, reason } = {}) {
    return mutate(() => {
      const t0 = getTrip(tripId);
      const driverLocation = peek(users, t0.driverId)?.reviewer && action === 'arrive' ? t0.pickup : online.get(t0.driverId)?.location;
      const t = advanceTrip(t0, { action, userId, pin, reason, driverLocation, now: now() });
      trips.set(t.id, { ...t, messages: t0.messages, sharedWith: t0.sharedWith, promo: t0.promo });
      const rider = users.get(t.riderId), driver = users.get(t.driverId);
      if (action === 'arrive') notify(t.riderId, `${firstName(driver.name)} has arrived. Check the plate ${driver.driver.plate}, then give your PIN.`, 'ok');
      if (action === 'start') {
        if (online.get(t.driverId)) online.get(t.driverId).lastMovedAt = now();
        trips.get(t.id).simKm = 0;
        notify(t.riderId, 'Trip started. Have a safe ride!', 'ok');
        for (const c of rider.trustedContacts) if (t.sharedWith.includes(c.name)) sms(c, `${firstName(rider.name)} has started her trip.`);
      }
      if (action === 'complete') {
        online.set(t.driverId, { location: { ...t.dropoff }, lastMovedAt: now(), seenAt: now() });
        const pct = settings.commissionPercent;
        if (pct > 0) {
          const amount = commissionOn(t.fare, pct);
          trips.get(t.id).commission = { percent: pct, amount };
          counters.commissionTotal += amount; mark('m:core');
          const w = walletOf(driver);
          ledger(driver, { kind: 'commission', amount: -amount, tripId: t.id, note: `${pct}% of ${RULES.currency} ${t.fare}` });
          if (w.balance < settings.minBalance) notify(t.driverId, `Your balance is ${RULES.currency} ${w.balance}. Top up to keep receiving rides.`, 'warn');
        }
        rider.trips += 1; driver.trips += 1;
        driver.stats.completed += 1; rider.stats.completed += 1;
        notify(t.riderId, t.promo
          ? (t.promo.riderPays ? `You have arrived. ${t.promo.code} covered ${RULES.currency} ${t.promo.covered}. Please pay ${RULES.currency} ${t.promo.riderPays} in cash.` : `You have arrived. This ride is free with ${t.promo.code}. Nothing to pay!`)
          : `You have arrived. Please pay ${RULES.currency} ${t.fare} in cash.`, 'ok');
        for (const c of rider.trustedContacts) if (t.sharedWith.includes(c.name)) sms(c, `${firstName(rider.name)} has arrived safely at ${t.dropoff.name}.`);
      }
      if (action === 'cancel') {
        if (t.blamesDriver) driver.stats.cancelledAfterMatch += 1;
        if (t.cancelledBy === 'rider') rider.stats.riderCancels += 1;
        const label = CANCEL_REASONS[t.cancelledBy].find((r) => r.id === t.cancelReason)?.label;
        notify(t.cancelledBy === 'rider' ? t.driverId : t.riderId, `The trip was cancelled: ${label}.`, 'warn');
        for (const c of rider.trustedContacts) if (t.sharedWith.includes(c.name)) sms(c, `${firstName(rider.name)}'s trip was cancelled.`);
      }
      return trips.get(t.id);
    });
  }

  function rate(userId, tripId, stars, tags) {
    return mutate(() => {
      const t = rateTrip(getTrip(tripId), { userId, stars, tags });
      trips.set(t.id, t);
      const other = users.get(userId === t.riderId ? t.driverId : t.riderId);
      Object.assign(other, updateAverage(other.rating, other.ratingCount, Number(stars)));
      return t;
    });
  }

  function sendMessage(userId, tripId, text) {
    return mutate(() => {
      const t = getTrip(tripId);
      if (userId !== t.riderId && userId !== t.driverId) err('not_allowed', 'Not part of this trip');
      if (!chatOpen(t, now())) err('chat_closed', 'Chat closes 30 minutes after a trip ends');
      const { text: clean, masked } = maskContactInfo(text);
      if (!clean) err('empty', 'Type a message');
      const m = { id: nextId('m'), from: userId, text: clean, masked, at: now() };
      t.messages.push(m);
      const sender = users.get(userId);
      notify(userId === t.riderId ? t.driverId : t.riderId, `${firstName(sender.name)}: ${clean}`, 'chat');
      return m;
    });
  }

  function answerSafetyCheck(userId, tripId, answer) {
    return mutate(() => {
      const t = getTrip(tripId);
      if (t.riderId !== userId) err('not_allowed', 'Only the rider answers this');
      if (!t.safetyCheck || t.safetyCheck.status === 'ok') err('no_check', 'Nothing to answer');
      if (answer === 'ok') {
        t.safetyCheck = { ...t.safetyCheck, status: 'ok', answeredAt: now() };
        t.detour = false; t.stopped = false;
        return t.safetyCheck;
      }
      t.safetyCheck = { ...t.safetyCheck, status: 'help', answeredAt: now() };
      return raiseAlert(userId, t.id, 'sos');
    });
  }

  // ------------------------------------------------------- SOS & reports
  function raiseAlert(userId, tripId, kind, phoneLocation = null) {
    const u = users.get(userId);
    const t = tripId ? trips.get(tripId) : activeTripOf(userId);
    const otherId = t ? (t.riderId === userId ? t.driverId : t.riderId) : null;
    const here = phoneLocation ? cleanPlace(phoneLocation) : null;
    const loc = here ? { lat: here.lat, lng: here.lng } : t ? online.get(t.driverId)?.location : null;
    const a = { id: nextId('A'), userId, tripId: t?.id ?? null, kind, at: now(), location: loc ?? null, status: 'active', otherId };
    alerts.push(a);
    mark('m:alerts');
    if (t) trips.touch(t.id, t);
    staffPush(`${kind === 'sos' ? 'SOS' : 'Safety alert'}: ${u?.name ?? 'a rider'}`, 'Open the safety console and call her now.');
    for (const c of u.trustedContacts) {
      sms(c, kind === 'no_answer'
        ? `Safety alert: ${firstName(u.name)} did not answer a safety check during her ride. Live location: /track/${t?.shareToken}. Call her or 15.`
        : `SOS from ${firstName(u.name)}. Live location: ${t ? `/track/${t.shareToken}` : 'not on a trip'}. Call her or 15 now.`);
      if (t && !t.sharedWith.includes(c.name)) t.sharedWith.push(c.name);
    }
    if (t) t.alertId = a.id;
    return a;
  }

  function sos(userId, tripId, location = null) {
    return mutate(() => {
      const u = user(userId);
      const a = raiseAlert(userId, tripId, 'sos', location);
      const t = a.tripId ? peek(trips, a.tripId) : null;
      // Her own trusted contacts, so her phone can send them the alert (WhatsApp / SMS).
      return { ...a, link: t ? `/track/${t.shareToken}` : null, contacts: u.trustedContacts.map((c) => ({ name: c.name, phone: c.phone })) };
    });
  }

  function report(userId, { tripId, againstId, kind, text = '', callback = false }) {
    return mutate(() => {
      const reporter = user(userId);
      const tri = triageReport(kind) ?? err('bad_kind', 'Choose what happened');
      const t = tripId ? trips.get(tripId) : null;
      const against = againstId ?? (t ? (t.riderId === userId ? t.driverId : t.riderId) : null);
      if (t && userId !== t.riderId && userId !== t.driverId) err('not_allowed', 'Not part of this trip');
      const c = {
        id: `C-${++caseSeq}`, reporterId: userId, againstId: against, tripId: t?.id ?? null, kind, label: REPORT_KINDS[kind].label,
        severity: tri.severity, text: maskContactInfo(text).text.slice(0, 1000), callback: Boolean(callback), status: 'received',
        createdAt: now(), replyBy: now() + tri.replyWithinHours * 3_600_000, log: [{ at: now(), text: 'Report received' }],
      };
      if (against && users.has(against)) {
        if (!reporter.blocked.includes(against)) reporter.blocked.push(against);
        c.log.push({ at: now(), text: 'You will not be matched with this person again' });
        const other = users.get(against);
        if (tri.autoSuspend && !other.suspended) {
          other.suspended = { caseId: c.id, at: now() };
          // Taken offline now; if mid-trip, the trip keeps its live location so it can be tracked to the end.
          if (!activeTripOf(against)) online.delete(against);
          c.log.push({ at: now(), text: 'Their account is paused while we review' });
        }
      }
      cases.push(c);
      mark('m:cases');
      return c;
    });
  }

  // -------------------------------------------------------------- waitlist
  /** Someone outside the beta zone asks to be told when we open in her sector. */
  function joinWaitlist({ userId = null, sector, phone = null, role = 'rider', location = null } = {}) {
    return mutate(() => {
      const name = cleanSector(sector);
      if (name.length < 2) err('bad_sector', 'Enter your sector or area, e.g. Johar Town');
      const u = userId ? user(userId) : null;
      const p = phone ? normalizePhone(phone) : u?.phone ?? null;
      const key = u?.id ?? p;
      const existing = key ? waitlist.find((w) => (w.userId ?? w.phone) === key) : null;
      const entry = existing ?? { id: nextId('w'), at: now() };
      Object.assign(entry, {
        userId: u?.id ?? null, phone: p, sector: name, role: role === 'driver' ? 'driver' : 'rider', updatedAt: now(),
        // Rounded to ~1 km: enough to plan the next zone, not a home address.
        approx: location && Number.isFinite(location.lat) ? { lat: Math.round(location.lat * 100) / 100, lng: Math.round(location.lng * 100) / 100 } : null,
      });
      if (!existing) waitlist.push(entry);
      mark('m:waitlist');
      const same = waitlist.filter((w) => w.sector.toLowerCase() === name.toLowerCase());
      return { sector: name, inSector: same.length, position: same.indexOf(entry) + 1, total: waitlist.length, updated: Boolean(existing), notify: Boolean(p) };
    });
  }

  // ----------------------------------------------------------- promo payouts
  /** Completed promo rides not paid yet, grouped by Captain (what the founder owes tonight). */
  // ------------------------------------------------------- Captain wallet
  // Like inDrive: Captains top up a balance by sending money to the founder's EasyPaisa,
  // the commission is taken from it when each ride ends, and below the minimum balance
  // she can't take new rides until she tops up. The founder confirms each top-up by hand
  // (checking the EasyPaisa SMS / app for the transaction ID).
  const walletOf = (u) => { u.driver.wallet ??= { balance: 0, ledger: [] }; return u.driver.wallet; };
  function ledger(u, entry) {
    const w = walletOf(u);
    w.balance += entry.amount;
    w.ledger.push({ id: nextId('W'), at: now(), balance: w.balance, ...entry });
    if (w.ledger.length > 200) w.ledger.shift();
  }
  /** Can this Captain take a new ride right now? */
  function walletBlock(u) {
    if (!(settings.commissionPercent > 0) || !u.driver) return null;
    const bal = walletOf(u).balance;
    return bal < settings.minBalance ? `Your balance is ${RULES.currency} ${bal}. Top up at least ${RULES.currency} ${settings.minBalance - bal} to take rides.` : null;
  }
  function requestTopup(driverId, { amount, tid, from }) {
    return mutate(() => {
      const u = user(driverId);
      if (!u.driver) err('not_driver', 'Only Captains have a wallet');
      const a = cleanAmount(amount) ?? err('bad_amount', `Top up between ${RULES.currency} ${WALLET.minTopup} and ${RULES.currency} ${WALLET.maxTopup}`);
      const id = cleanTid(tid) ?? err('bad_tid', 'Enter the Transaction ID (TID) from your EasyPaisa receipt, e.g. 39012345678');
      if (topups.some((x) => x.tid === id && x.status !== 'rejected')) err('tid_used', 'This Transaction ID was already used.');
      if (topups.filter((x) => x.driverId === driverId && x.status === 'pending').length >= 3) err('too_many', 'Please wait until your earlier top-ups are confirmed.');
      const sender = from ? normalizePhone(from) : u.phone;
      const x = { id: `T-${topups.length + 1001}`, driverId, name: u.name, amount: a, tid: id, from: sender, at: now(), status: 'pending' };
      topups.push(x);
      mark('m:topups');
      const rc = receipts.find((r) => r.tid === id && r.status === 'waiting');
      if (rc) matchReceipt(rc, x);
      return x;
    });
  }
  // ---- automatic matching: the founder's phone forwards EasyPaisa SMS ----
  function matchReceipt(rc, x) {
    mark('m:receipts'); mark('m:topups');
    if (rc.amount === x.amount) {
      decideTopup(x.id, true, 'Matched EasyPaisa SMS automatically');
      x.auto = true;
      rc.status = 'matched'; rc.topupId = x.id;
      logAudit({ type: 'topup', id: x.id, decision: 'confirm', note: 'automatic (EasyPaisa SMS)' });
    } else {
      rc.status = 'mismatch'; rc.topupId = x.id;
      x.smsAmount = rc.amount; // the founder decides
    }
  }
  /** A forwarded SMS from the founder's phone. */
  function smsReceipt({ text, from }) {
    return mutate(() => {
      relaySeenAt = now();
      mark('m:core');
      const parsed = parseEasypaisaSms(text);
      const rc = { id: nextId('R'), at: now(), from: String(from ?? '').slice(0, 30), text: String(text ?? '').replace(/\s+/g, ' ').slice(0, 300),
        amount: parsed?.amount ?? null, tid: parsed?.tid ?? null, status: parsed ? 'waiting' : 'unreadable', topupId: null };
      if (parsed && receipts.some((r) => r.tid === parsed.tid && r.status !== 'unreadable')) return { duplicate: true };
      receipts.push(rc);
      mark('m:receipts');
      if (receipts.length > 300) receipts.shift();
      if (parsed) {
        const x = topups.find((y) => y.tid === parsed.tid && y.status === 'pending');
        if (x) matchReceipt(rc, x);
      }
      return { status: rc.status, amount: rc.amount, tid: rc.tid };
    });
  }

  function decideTopup(topupId, ok, note) {
    const x = topups.find((y) => y.id === topupId) ?? err('not_found', 'Top-up not found');
    if (x.status !== 'pending') err('bad_state', 'Already decided');
    const u = user(x.driverId);
    mark('m:topups');
    x.status = ok ? 'confirmed' : 'rejected';
    x.decidedAt = now(); x.note = String(note ?? '').slice(0, 120);
    if (ok) {
      ledger(u, { kind: 'topup', amount: x.amount, ref: x.tid, note: `EasyPaisa top-up ${x.id}` });
      notify(x.driverId, `Top-up of ${RULES.currency} ${x.amount} received. Your balance is ${RULES.currency} ${walletOf(u).balance}.`, 'ok');
    } else notify(x.driverId, `Your top-up of ${RULES.currency} ${x.amount} (TID ${x.tid}) was not found in our EasyPaisa. ${x.note || 'Please check the Transaction ID.'}`, 'warn');
    return x;
  }
  function walletFor(u) {
    const w = walletOf(u);
    return {
      balance: w.balance, percent: settings.commissionPercent, minBalance: settings.minBalance, collectNumber: settings.collectNumber,
      blocked: walletBlock(u), minTopup: WALLET.minTopup, maxTopup: WALLET.maxTopup,
      pending: topups.filter((x) => x.driverId === u.id && x.status === 'pending').map((x) => ({ id: x.id, amount: x.amount, tid: x.tid, at: x.at })),
      ledger: w.ledger.slice(-20).reverse(),
    };
  }
  function walletSummary() {
    const caps = [...users.values()].filter((u) => u.driver && !u.deleted && u.driver.documentsStatus === 'approved');
    const confirmed = topups.filter((x) => x.status === 'confirmed');
    return {
      percent: settings.commissionPercent, collectNumber: settings.collectNumber, minBalance: settings.minBalance, maxPercent: WALLET.maxPercent,
      pending: topups.filter((x) => x.status === 'pending').map((x) => ({ ...x, phone: live ? users.get(x.driverId)?.phone : maskPhone(users.get(x.driverId)?.phone) })),
      relaySeenAt, receipts: receipts.slice(-30).reverse(),
      recent: topups.filter((x) => x.status !== 'pending').slice(-40).reverse(),
      captains: caps.map((u) => ({ id: u.id, name: u.name, balance: walletOf(u).balance, low: Boolean(walletBlock(u)), online: online.has(u.id) })).sort((a, b) => a.balance - b.balance),
      receivedTotal: confirmed.reduce((a, x) => a + x.amount, 0),
      receivedToday: confirmed.filter((x) => x.decidedAt >= startOfDayPK(now())).reduce((a, x) => a + x.amount, 0),
      commissionTotal: counters.commissionTotal,
      heldTotal: caps.reduce((a, u) => a + Math.max(0, walletOf(u).balance), 0),
    };
  }

  function promoOwed() {
    const t = now();
    const byDriver = new Map();
    for (const x of trips.values()) {
      if (x.status !== 'completed' || !x.promo || x.promo.paidAt || !x.promo.covered) continue;
      const d = users.get(x.driverId);
      const row = byDriver.get(x.driverId) ?? {
        driverId: x.driverId, name: d?.name ?? x.driverId, payoutNumber: d?.driver?.payoutNumber ?? d?.phone ?? null,
        payoutIsPhone: !d?.driver?.payoutNumber, rides: 0, todayRides: 0, owed: 0, todayOwed: 0, trips: [],
      };
      const today = x.completedAt >= startOfDayPK(t);
      row.rides += 1; row.owed += x.promo.covered;
      if (today) { row.todayRides += 1; row.todayOwed += x.promo.covered; }
      row.trips.push({ id: x.id, at: x.completedAt, fare: x.fare, covered: x.promo.covered, riderPays: x.promo.riderPays, from: x.pickup.name, to: x.dropoff.name, today });
      byDriver.set(x.driverId, row);
    }
    return [...byDriver.values()].sort((a, b) => b.owed - a.owed);
  }
  function promoSummary() {
    const promo = PROMOS['SAFE-LAUNCH'];
    const list = [...trips.values()].filter((x) => x.promo?.code === promo.code);
    const done = list.filter((x) => x.status === 'completed');
    const live = list.filter((x) => ACTIVE_TRIP.includes(x.status));
    const openReqs = [...requests.values()].filter((r) => r.status === 'open' && r.promo?.code === promo.code).length;
    const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
    const covered = sum(done, (x) => x.promo.covered);
    const paid = sum(done.filter((x) => x.promo.paidAt), (x) => x.promo.covered);
    const start = startOfDayPK(now());
    return {
      code: promo.code, capPkr: promo.capPkr, maxRides: promo.maxRides, budgetPkr: promo.budgetPkr,
      ridesDone: done.length, ridesLive: live.length, waitingForDriver: openReqs, ridesLeft: Math.max(0, promo.maxRides - done.length - live.length - openReqs),
      coveredPkr: covered, paidPkr: paid, owedPkr: covered - paid, onTheWayPkr: sum(live, (x) => promoSplit(x.fare, promo).covered),
      todayRides: done.filter((x) => x.completedAt >= start).length, todayCoveredPkr: sum(done.filter((x) => x.completedAt >= start), (x) => x.promo.covered),
      owed: promoOwed(), payouts: payouts.slice().reverse(),
    };
  }
  /** The founder sent the money: mark this Captain's unpaid promo rides as paid. */
  function markPromoPaid(driverId, note = '') {
    const row = promoOwed().find((r) => r.driverId === driverId) ?? err('nothing_owed', 'Nothing is owed to this Captain');
    const p = { id: `P-${payouts.length + 1001}`, driverId, name: row.name, payoutNumber: row.payoutNumber, amount: row.owed, rides: row.rides, at: now(), note: String(note).slice(0, 120) };
    for (const tr of row.trips) { const x = trips.get(tr.id); x.promo = { ...x.promo, paidAt: p.at, payoutId: p.id }; }
    payouts.push(p);
    mark('m:payouts');
    notify(driverId, `Nisa sent you ${RULES.currency} ${p.amount} for ${row.rides} launch ride${row.rides === 1 ? '' : 's'}. Thank you!`, 'ok');
    return p;
  }

  // ------------------------------------------------------- simulation tick
  // Moves drivers on active trips and runs the route watch. In the real app the
  // driver's phone sends its location; the rules are the same.
  function tick() {
    tracking++;
    try { return tickInner(); } finally { tracking--; }
  }
  function tickInner() {
    sweep();
    const t = now();
    if (t - lastHousekeep > 10 * 60_000) { lastHousekeep = t; housekeeping(); }
    let changed = false;
    for (const trip of trips.values()) {
      if (!ACTIVE_TRIP.includes(trip.status)) continue;
      const o = online.get(trip.driverId);
      if (!o) continue;
      // Follow the road route when we have one; otherwise drive straight.
      const path = trip.status === 'driver_on_way' ? trip.approach : trip.status === 'in_progress' ? trip.path : null;
      const end = trip.status === 'driver_on_way' ? trip.pickup : trip.dropoff;
      let target = null;
      if (!live && (trip.status === 'driver_on_way' || (trip.status === 'in_progress' && !trip.stopped))) {
        if (trip.status === 'in_progress' && trip.detour) target = detourPoint(trip);
        else if (path) {
          const onPath = pointAlongPath(path, trip.simKm ?? 0);
          if (haversineKm(o.location, onPath) > 0.05) target = onPath; // rejoin the route first
          else if ((trip.simKm ?? 0) < pathKm(path)) {
            trip.simKm = Math.min(pathKm(path), (trip.simKm ?? 0) + simStepKm);
            target = pointAlongPath(path, trip.simKm);
          } else target = end;
        } else target = end;
      }
      if (target && haversineKm(o.location, target) > 0.001) {
        o.location = path && !trip.detour && haversineKm(o.location, target) <= simStepKm * 1.01 ? { ...target } : stepTowards(o.location, target, simStepKm);
        o.lastMovedAt = t;
        changed = true;
      }
      const issue = routeCheck(trip, { location: o.location, lastMovedAt: o.lastMovedAt, now: t });
      // Ask again only if there's no open check, and not within 3 min of an "I'm OK".
      const prev = trip.safetyCheck;
      const canAsk = !prev || (prev.status === 'ok' && t - prev.answeredAt >= 3 * 60_000);
      if (issue && canAsk) {
        trip.safetyCheck = { kind: issue.kind, status: 'waiting', at: t };
        notify(trip.riderId, issue.kind === 'off_route' ? 'Your car seems to be off the route. Are you OK?' : 'Your car has stopped for a while. Are you OK?', 'danger');
        alerts.push({ id: nextId('A'), userId: trip.riderId, tripId: trip.id, kind: issue.kind, at: t, location: { ...o.location }, status: 'active', otherId: trip.driverId });
        mark('m:alerts'); trips.touch(trip.id, trip);
        staffPush(`Route alert: ${peek(users, trip.riderId)?.name ?? 'a rider'}`, issue.kind === 'off_route' ? 'Car is off the route. Check the console.' : 'Car stopped for a long time. Check the console.');
        changed = true;
      }
      if (trip.safetyCheck?.status === 'waiting' && t - trip.safetyCheck.at >= SAFETY.checkAnswerMs) {
        trip.safetyCheck = { ...trip.safetyCheck, status: 'escalated' };
        trips.touch(trip.id, trip);
        raiseAlert(trip.riderId, trip.id, 'no_answer');
        changed = true;
      }
    }
    if (changed) emit();
    if (botsOn && !live) botTick();
  }

  // ------------------------------------------------- demo robots (prototype only)
  // So one person can try every side from one phone: demo drivers that nobody is
  // using answer requests and drive the trip, and robot riders (Nida, Sadia) send
  // requests to a real person who is online as a driver. Off in tests; the safety
  // console can switch them off.
  let botsOn = bots;
  const seen = new Map(); // userId -> last time a phone or browser looked as this person
  const botMemo = new Map(); // key -> time an action becomes due
  const botBusy = new Set(); // keys with a road lookup in flight
  const HUMAN_MS = 60_000;
  const isHuman = (id) => now() - (seen.get(id) ?? -Infinity) < HUMAN_MS;
  const rnd = (a, b) => a + random() * (b - a);
  /** True once `waitMs` has passed since this key was first asked about. */
  const due = (key, waitMs) => {
    const t = now();
    if (!botMemo.has(key)) { botMemo.set(key, t + waitMs); return false; }
    return t >= botMemo.get(key);
  };
  const quietly = (fn) => { try { fn(); } catch { /* the demo just tries again later */ } };
  const lookup = (a, b) => Promise.resolve(routeLookup && a && b ? routeLookup(a, b) : null).catch(() => null);
  const nearPoint = (p, km) => {
    const a = random() * 2 * Math.PI;
    return { lat: p.lat + (km / 110.57) * Math.cos(a), lng: p.lng + (km / (111.32 * Math.cos((p.lat * Math.PI) / 180))) * Math.sin(a) };
  };
  const BOT_REPLY = {
    driver_on_way: "Okay, I'm on my way 🙂",
    driver_arrived: "I'm at the pickup. Take your time.",
    in_progress: 'Okay 👍',
    completed: 'Thank you! Have a good day.',
  };

  function botTick() {
    const t = now();
    // 1. Robot drivers answer a real rider's request with an offer (some accept, some counter).
    const botDrivers = [...online.keys()].filter((id) => !isHuman(id) && !users.get(id)?.suspended);
    for (const r of requests.values()) {
      const rider = users.get(r.riderId);
      if (r.status !== 'open' || t >= r.expiresAt || !rider || rider.bot) continue;
      for (const id of botDrivers) {
        const d = users.get(id);
        if (activeTripOf(id) || (d.driver?.vehicleType ?? 'car') !== r.vehicle || isBlockedPair(rider, d)) continue;
        if (r.offers.some((o) => o.driverId === id && o.status === 'pending' && o.price >= r.fare)) continue;
        const key = `offer:${id}:${r.id}:${r.fare}`;
        if (!due(key, rnd(3000, 10000))) continue;
        botMemo.set(key, t + 30_000); // if the offer runs out, offer again later
        const o = online.get(id);
        if (roadKm(o.location, r.pickup) > 4) o.location = nearPoint(r.pickup, rnd(0.8, 2.5)); // demo: bring a car nearby
        const counter = random() < 0.5 ? Math.min(maxCounterFare(r.suggestedFare), r.fare + 10 * Math.round(rnd(2, 6))) : r.fare;
        quietly(() => offer(id, r.id, Math.max(r.fare, counter)));
      }
    }
    // 2. Robot riders choose a real driver's offer.
    for (const r of requests.values()) {
      const rider = users.get(r.riderId);
      if (!rider?.bot || r.status !== 'open') continue;
      const o = r.offers.find((x) => x.status === 'pending' && t < x.expiresAt);
      const key = `choose:${r.id}`;
      if (!o || botBusy.has(key) || !due(key, 4000)) continue;
      botBusy.add(key);
      lookup(online.get(o.driverId)?.location, r.pickup).then((route) => {
        botBusy.delete(key);
        if (botsOn) quietly(() => choose(rider.id, r.id, o.id, { approach: route?.coords ?? null }));
      });
    }
    // 3. Robot riders send a request to each real driver who is online and free.
    const freeRiders = [...users.values()].filter((u) => u.bot && !u.deleted && !openRequestOf(u.id) && !activeTripOf(u.id));
    for (const driverId of online.keys()) {
      const d = users.get(driverId);
      if (!isHuman(driverId) || activeTripOf(driverId) || d.suspended || !d.driver) continue;
      const loc = online.get(driverId).location;
      if (!inServiceArea(loc) || (zone && haversineKm(loc, zone.places[0]) > 6)) continue;
      const ridersById = Object.fromEntries([...users.values()].filter((u) => u.bot).map((u) => [u.id, u]));
      const botAsks = [...requests.values()].filter((r) => users.get(r.riderId)?.bot);
      const key = `ask:${driverId}`;
      if (visibleRequests(botAsks, { driver: d, location: loc, ridersById, now: t }).length || botBusy.has(key)) { botMemo.delete(key); continue; }
      const rider = freeRiders.shift();
      if (!rider || !due(key, rnd(5000, 10000))) continue;
      botMemo.delete(key);
      botBusy.add(key);
      let pickup, dropoff;
      if (zone) {
        // Beta: a ride between two stops inside the zone, starting near the Captain.
        const stops = zone.places.slice().sort((a, b) => haversineKm(a, loc) - haversineKm(b, loc));
        pickup = { ...stops[Math.floor(random() * Math.min(2, stops.length))] };
        const others = zone.places.filter((p) => haversineKm(p, pickup) > 0.5);
        dropoff = { ...(others[Math.floor(random() * others.length)] ?? stops.at(-1)) };
      } else {
        const spot = nearPoint(loc, rnd(0.6, 2));
        const near = PLACES.slice().sort((a, b) => haversineKm(a, spot) - haversineKm(b, spot))[0];
        pickup = { name: `Near ${near.name}`, area: near.area, lat: Math.round(spot.lat * 1e6) / 1e6, lng: Math.round(spot.lng * 1e6) / 1e6 };
        const far = PLACES.filter((p) => haversineKm(p, pickup) > 2.5);
        dropoff = far[Math.floor(random() * far.length)] ?? placeById('liberty');
      }
      const vehicle = d.driver.vehicleType ?? 'car';
      lookup(pickup, dropoff).then((route) => {
        botBusy.delete(key);
        if (!botsOn) return;
        quietly(() => requestRide(rider.id, { pickup, dropoff, vehicle, route, note: random() < 0.4 ? "I'm at the main gate." : '' }));
      });
    }
    // 4. Robots on a trip: drive it, share the PIN, reply in chat, rate at the end.
    for (const trip of trips.values()) {
      const riderBot = Boolean(users.get(trip.riderId)?.bot);
      const driverBot = !riderBot && !isHuman(trip.driverId);
      if (!riderBot && !driverBot) continue;
      const loc = online.get(trip.driverId)?.location;
      const k = `${trip.id}:${trip.status}`;
      if (driverBot) {
        if (trip.status === 'driver_on_way' && loc && haversineKm(loc, trip.pickup) <= RULES.arriveRadiusKm && due(k, 2000)) quietly(() => tripAction(trip.driverId, trip.id, 'arrive'));
        else if (trip.status === 'driver_arrived' && due(k, 15000)) quietly(() => tripAction(trip.driverId, trip.id, 'start', { pin: trip.pin }));
        else if (trip.status === 'in_progress' && loc && haversineKm(loc, trip.dropoff) < 0.05 && due(k, 3000)) quietly(() => tripAction(trip.driverId, trip.id, 'complete'));
        else if (trip.status === 'completed' && !trip.ratings?.byDriver && due(k, 2000)) quietly(() => rate(trip.driverId, trip.id, 5, []));
      }
      if (riderBot) {
        if (trip.status === 'driver_arrived' && due(k, 3000) && !trip.pinSent) {
          trip.pinSent = true;
          quietly(() => sendMessage(trip.riderId, trip.id, `Coming out now. My trip PIN is ${trip.pin}.`));
        } else if (trip.status === 'completed' && !trip.ratings?.byRider && due(k, 3000)) quietly(() => rate(trip.riderId, trip.id, 5, []));
      }
      const last = trip.messages?.at(-1);
      const robot = riderBot ? trip.riderId : trip.driverId;
      if (last && last.from !== robot && !last.replied && chatOpen(trip, t) && due(`chat:${last.id}`, 3000)) {
        last.replied = true;
        quietly(() => sendMessage(robot, trip.id, riderBot ? 'Okay, thank you 🙂' : BOT_REPLY[trip.status] ?? 'Okay 👍'));
      }
    }
  }

  function detourPoint(trip) {
    // 2.5 km sideways from the middle of the route
    const mid = { lat: (trip.pickup.lat + trip.dropoff.lat) / 2, lng: (trip.pickup.lng + trip.dropoff.lng) / 2 };
    const dLat = trip.dropoff.lat - trip.pickup.lat, dLng = trip.dropoff.lng - trip.pickup.lng;
    const len = Math.hypot(dLat, dLng) || 1;
    return { lat: mid.lat - (dLng / len) * 0.025, lng: mid.lng + (dLat / len) * 0.025 };
  }

  // ---------------------------------------------------------------- reads
  function tripViewFor(trip, userId) {
    const t = now();
    const isRider = trip.riderId === userId;
    const loc = online.get(trip.driverId)?.location ?? null;
    const target = trip.status === 'in_progress' ? trip.dropoff : trip.pickup;
    const vSpeed = VEHICLES[trip.vehicle]?.speedKmh;
    const remainingKm = loc ? roadKm(loc, target) : null;
    return {
      id: trip.id, status: trip.status, vehicle: trip.vehicle, pickup: trip.pickup, dropoff: trip.dropoff, note: trip.note,
      distanceKm: trip.distanceKm, fare: trip.fare, fareLocked: true, path: trip.path ?? null, approach: trip.approach ?? null, payment: trip.payment, createdAt: trip.createdAt,
      driver_arrivedAt: trip.driver_arrivedAt ?? null, in_progressAt: trip.in_progressAt ?? null, completedAt: trip.completedAt ?? null,
      cancelledAt: trip.cancelledAt ?? null, cancelledBy: trip.cancelledBy ?? null, cancelReason: trip.cancelReason ?? null,
      riderId: trip.riderId, driverId: trip.driverId,
      pin: isRider ? trip.pin : undefined, // the driver never sees the PIN
      rider: publicUser(users.get(trip.riderId)),
      driver: publicUser(users.get(trip.driverId)),
      driverLocation: ACTIVE_TRIP.includes(trip.status) ? loc : null,
      remainingKm: ACTIVE_TRIP.includes(trip.status) ? remainingKm : null,
      etaMin: ACTIVE_TRIP.includes(trip.status) && remainingKm != null ? (remainingKm < 0.05 ? 0 : etaMinutes(remainingKm, vSpeed)) : null,
      pickupKm: loc ? Math.round(haversineKm(loc, trip.pickup) * 100) / 100 : null,
      canArrive: loc ? haversineKm(loc, trip.pickup) <= RULES.arriveRadiusKm : false,
      waitEndsAt: trip.driver_arrivedAt ? trip.driver_arrivedAt + RULES.freeWaitMs : null,
      chat: { open: chatOpen(trip, t), messages: trip.messages ?? [], quickReplies: QUICK_REPLIES[isRider ? 'rider' : 'driver'] },
      safetyCheck: isRider ? trip.safetyCheck ?? null : null,
      sharedWith: isRider ? trip.sharedWith : undefined,
      shareLink: isRider ? `/track/${trip.shareToken}` : undefined,
      alertActive: Boolean(trip.alertId && alerts.find((a) => a.id === trip.alertId && a.status !== 'closed')),
      myRating: isRider ? trip.ratings.byRider : trip.ratings.byDriver,
      promo: trip.promo ? { code: trip.promo.code, covered: trip.promo.covered, riderPays: trip.promo.riderPays, paid: Boolean(trip.promo.paidAt) } : null,
    };
  }

  function historyFor(userId) {
    return tripsOfUser(userId)
      .filter((x) => ['completed', 'cancelled'].includes(x.status))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 30)
      .map((x) => {
        const other = users.get(x.riderId === userId ? x.driverId : x.riderId);
        return {
          id: x.id, status: x.status, vehicle: x.vehicle, pickup: x.pickup.name, dropoff: x.dropoff.name, dropoffPlace: x.dropoff, fare: x.fare, at: x.createdAt,
          endedAt: x.completedAt ?? x.cancelledAt, other: publicUser(other), myRating: x.riderId === userId ? x.ratings.byRider : x.ratings.byDriver,
          cancelReason: x.cancelReason ?? null, chatOpen: chatOpen(x, now()),
          promo: x.promo ? { code: x.promo.code, covered: x.promo.covered, riderPays: x.promo.riderPays, paid: Boolean(x.promo.paidAt) } : null,
        };
      });
  }

  function snapshot(userId) {
    sweep();
    const me = user(userId);
    seen.set(userId, now()); // a real person is using this account (demo robots leave it alone)
    const t = now();
    const active = activeTripOf(userId);
    const trip = active || unratedTripOf(userId) || null;
    const myCases = cases.filter((c) => c.reporterId === userId).map((c) => ({ ...c, against: publicUser(users.get(c.againstId)) }));
    const base = {
      now: t,
      night: isNight(t),
      features,
      me: {
        id: me.id, name: me.name, role: me.role, phone: maskPhone(me.phone), rating: me.rating, trips: me.trips,
        verification: { status: me.verification.status, eligible: me.verification.eligible ?? null, checkedAt: me.verification.checkedAt ?? null, ref: me.verification.ref ?? null, note: me.verification.note ?? null, provider: me.verification.provider ?? null, url: me.verification.url ?? null },
        photos: Object.keys(me.photos ?? {}),
        driver: me.driver ? { documentsStatus: me.driver.documentsStatus, reviewNote: me.driver.reviewNote ?? null, vehicleType: me.driver.vehicleType, vehicle: me.driver.vehicle, colour: me.driver.colour, plate: me.driver.plate, prefs: me.driver.prefs,
          payoutNumber: maskPhone(me.driver.payoutNumber ?? me.phone), payoutIsPhone: !me.driver.payoutNumber } : null,
        reliability: me.driver ? reliability(me.stats) : null,
        stats: me.stats, settings: me.settings, trustedContacts: me.trustedContacts.map((c) => ({ name: c.name, phone: maskPhone(c.phone) })),
        savedPlaces: me.savedPlaces, suspended: Boolean(me.suspended), blockedCount: me.blocked.length,
        suspendedReason: me.suspended ? (me.suspended.banned ? 'removed' : me.suspended.unpaid ? 'unpaid' : 'paused') : null,
        wallet: me.driver ? walletFor(me) : null,
      },
      eligibility: { rider: checkEligibility(me, 'rider'), driver: checkEligibility(me, 'driver') },
      rules: { currency: RULES.currency, offerTtlMs: RULES.offerTtlMs, freeWaitMs: RULES.freeWaitMs, arriveRadiusKm: RULES.arriveRadiusKm, maxContacts: SAFETY.maxTrustedContacts },
      vehicles: VEHICLES,
      places: zonePlaces(),
      serviceArea: SERVICE_AREA,
      zone: me.reviewer && zone ? { ...zoneView(), deviceCheck: false } : zoneView(),
      cancelReasons: CANCEL_REASONS[me.role === 'driver' ? 'driver' : 'rider'],
      ratingTags: RATING_TAGS,
      reportKinds: REPORT_KINDS,
      notifications: me.notifications.slice(-20),
      trip: trip ? tripViewFor(trip, userId) : null,
      history: historyFor(userId),
      cases: myCases,
    };
    if (me.role === 'driver') {
      const loc = online.get(userId)?.location ?? null;
      const ridersById = Object.fromEntries([...users.values()].map((u) => [u.id, u]));
      const pool = [...requests.values()].filter((r) => Boolean(peek(users, r.riderId)?.reviewer) === Boolean(me.reviewer));
      const visible = active ? [] : visibleRequests(pool, { driver: me, location: loc, ridersById, now: t });
      const done = tripsOfUser(userId).filter((x) => x.driverId === userId && x.status === 'completed');
      const sum = (list) => list.reduce((s, x) => s + x.fare, 0);
      const today = done.filter((x) => x.completedAt >= startOfDayPK(t));
      const week = done.filter((x) => x.completedAt >= t - 7 * 86_400_000);
      return {
        ...base,
        driver: {
          online: online.has(userId),
          location: loc,
          // Nearest 8 (plus any she offered on), map lines for the nearest 3: keeps each screen small.
          requestsTotal: visible.length,
          requests: visible.filter((r, i) => i < 8 || r.offers.some((o) => o.driverId === userId)).map((r, i) => ({
            id: r.id, vehicle: r.vehicle, pickup: r.pickup, dropoff: r.dropoff, note: r.note, path: i < 3 ? r.path : null, distanceKm: r.distanceKm, tripMin: r.tripMin,
            fare: r.fare, suggestedFare: r.suggestedFare, pickupKm: r.pickupKm, etaMin: r.etaMin, expiresAt: r.expiresAt,
            rider: publicUser(users.get(r.riderId)),
            myOffer: r.offers.filter((o) => o.driverId === userId).at(-1) ?? null,
            offerCount: r.offers.filter((o) => o.status === 'pending').length,
            promo: r.promo ? { code: r.promo.code, capPkr: r.promo.capPkr } : null,
          })),
          earnings: {
            todayCash: sum(today), todayTrips: today.length, weekCash: sum(week), weekTrips: week.length,
            commission: settings.commissionPercent, byDay: [...Array(7)].map((_, i) => {
              const from = startOfDayPK(t) - (6 - i) * 86_400_000;
              return { from, cash: sum(done.filter((x) => x.completedAt >= from && x.completedAt < from + 86_400_000)) };
            }),
          },
        },
      };
    }
    const req = openRequestOf(userId);
    // Nearby free drivers for the home map: rounded positions (about 100 m) so exact locations aren't exposed.
    const nearby = [...online].filter(([id]) => !activeTripOf(id) && !users.get(id)?.suspended).map(([id, o]) => ({
      vehicleType: users.get(id)?.driver?.vehicleType ?? 'car',
      location: { lat: Math.round(o.location.lat * 1000) / 1000, lng: Math.round(o.location.lng * 1000) / 1000 },
    }));
    return { ...base, request: req ?? null, nearby };
  }

  function trackView(token) {
    const trip = [...trips.values()].find((x) => x.shareToken === token);
    if (!trip) err('not_found', 'This trip link is not valid');
    const ended = !ACTIVE_TRIP.includes(trip.status);
    const d = users.get(trip.driverId), r = users.get(trip.riderId);
    return {
      status: trip.status, ended, riderName: firstName(r.name), driver: publicUser(d), vehicle: trip.vehicle,
      pickup: trip.pickup, dropoff: trip.dropoff, path: trip.path ?? null,
      location: ended ? null : online.get(trip.driverId)?.location ?? null,
      startedAt: trip.in_progressAt ?? null, endedAt: trip.completedAt ?? trip.cancelledAt ?? null,
      alert: Boolean(trip.alertId), places: zonePlaces(), now: now(),
    };
  }

  /** Rows for the console's People list. */
  const peopleList = (list) => list.map((u) => ({
        id: u.id, name: u.name, role: u.role, verification: u.verification.status, documents: u.driver?.documentsStatus ?? null,
        rating: u.rating, trips: u.trips, suspended: u.suspended ? (u.suspended.banned ? 'banned' : 'paused') : null,
        online: online.has(u.id), reliability: u.driver ? reliability(u.stats) : null,
        phone: live ? u.phone : maskPhone(u.phone), hasPin: Boolean(u.pin), createdAt: u.createdAt ?? null, cnicLast4: u.cnic?.last4 ?? null,
        reviewer: Boolean(u.reviewer), pushPhones: u.pushTokens?.length ?? 0, suspendedNote: u.suspended?.note ?? null, balance: u.driver?.wallet?.balance ?? null, onTrip: Boolean(activeTripOf(u.id)), reports: cases.filter((c) => c.againstId === u.id).length,
  }));

  // ---------------------------------------------------------------- admin
  function adminState() {
    sweep();
    const name = (id) => users.get(id)?.name || id;
    return {
      now: now(),
      alerts: alerts.slice().reverse().map((a) => {
        const u = peek(users, a.userId);
        // Staff call her and her contacts: full numbers on the real server (staff only).
        return { ...a, userName: name(a.userId), otherName: a.otherId ? name(a.otherId) : null, phone: live ? u?.phone ?? null : maskPhone(u?.phone),
          contacts: (u?.trustedContacts ?? []).map((c) => ({ name: c.name, phone: live ? c.phone : maskPhone(c.phone) })),
          shareToken: a.tripId ? peek(trips, a.tripId)?.shareToken ?? null : null };
      }),
      cases: cases.slice().reverse().map((c) => ({ ...c, reporterName: name(c.reporterId), againstName: c.againstId ? name(c.againstId) : null,
        againstSuspended: Boolean(users.get(c.againstId)?.suspended), againstBanned: Boolean(users.get(c.againstId)?.suspended?.banned) })),
      pendingVerifications: [...users.values()].filter((u) => u.verification.status === 'pending' && !u.deleted)
        .map((u) => ({ id: u.id, name: u.name || '(no name yet)', role: u.role, ref: u.verification.ref, submittedAt: u.verification.submittedAt, phone: live ? u.phone : maskPhone(u.phone),
          createdAt: u.createdAt ?? null, photos: VERIFY_PHOTOS.filter((k) => u.photos?.[k]), cnicLast4: u.cnic?.last4 ?? null, femaleDigit: u.cnic?.femaleDigit ?? null, precheck: u.verification.precheck ?? null })),
      pendingDrivers: [...users.values()].filter((u) => u.driver?.documentsStatus === 'pending' && !u.deleted)
        .map((u) => ({ id: u.id, name: u.name, verified: u.verification.status === 'approved', phone: live ? u.phone : maskPhone(u.phone), photos: DOC_PHOTOS.filter((k) => u.photos?.[k]), ...u.driver })),
      liveTrips: [...trips.values()].filter((x) => ACTIVE_TRIP.includes(x.status)).map((x) => ({
        id: x.id, status: x.status, rider: name(x.riderId), driver: name(x.driverId), fare: x.fare, pickup: x.pickup.name, dropoff: x.dropoff.name,
        detour: Boolean(x.detour), stopped: Boolean(x.stopped), safetyCheck: x.safetyCheck ?? null,
      })),
      usersTotal: [...users.values()].filter((u) => !u.deleted).length,
      users: peopleList([...users.values()].filter((u) => !u.deleted).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
        .filter((u, i) => i < 300 || u.suspended || u.verification.status === 'pending' || u.driver?.documentsStatus === 'pending')),
      recentTrips: [...trips.values()].filter((x) => !ACTIVE_TRIP.includes(x.status)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60).map((x) => ({
        id: x.id, status: x.status, rider: name(x.riderId), driver: name(x.driverId), fare: x.fare, pickup: x.pickup.name, dropoff: x.dropoff.name,
        at: x.createdAt, endedAt: x.completedAt ?? x.cancelledAt ?? null, cancelReason: x.cancelReason ?? null,
        ratings: { byRider: x.ratings?.byRider ?? null, byDriver: x.ratings?.byDriver ?? null }, promo: x.promo?.code ?? null,
      })),
      audit: audit.slice(-300).reverse(),
      wallet: walletSummary(),
      deletions: deletions.filter((d) => d.status === 'pending').map((d) => ({ ...d, phone: live ? d.phone : maskPhone(d.phone) })),
      errors: errors.slice().sort((a, b) => b.lastAt - a.lastAt).slice(0, 50),
      live,
      outbox: outbox.slice(-25).reverse().map(({ raw, rawText, ...m }) => m),
      relayOn: relayAlive(),
      demoBots: botsOn,
      zone: zoneView(),
      promo: promoSummary(),
      waitlist: {
        total: waitlist.length,
        bySector: Object.values(waitlist.reduce((acc, w) => {
          const k = w.sector.toLowerCase();
          acc[k] = acc[k] ?? { sector: w.sector, count: 0, withPhone: 0 };
          acc[k].count += 1; if (w.phone) acc[k].withPhone += 1;
          return acc;
        }, {})).sort((a, b) => b.count - a.count),
        latest: waitlist.slice(-15).reverse().map((w) => ({ id: w.id, sector: w.sector, role: w.role, at: w.at, phone: w.phone ? maskPhone(w.phone) : null, name: w.userId ? users.get(w.userId)?.name || null : null })),
      },
    };
  }

  function adminAction(a) {
    if (a.type === 'commission_settings') {
      const out = mutate(() => {
        const pct = cleanPercent(a.percent);
        if (pct == null) err('bad_percent', `Commission must be between 0 and ${WALLET.maxPercent}%`);
        const min = a.minBalance == null || a.minBalance === '' ? settings.minBalance : Math.round(Number(a.minBalance));
        if (!Number.isFinite(min) || min < 0 || min > 2000) err('bad_min', 'Minimum balance must be between PKR 0 and 2,000');
        let num = null;
        if (a.collectNumber) num = normalizePhone(a.collectNumber);
        if (pct > 0 && !num) err('need_number', 'Add your EasyPaisa number so Captains can top up.');
        const was = settings.commissionPercent;
        settings = { ...settings, commissionPercent: pct, collectNumber: num, minBalance: min };
        mark('m:core');
        if (pct !== was) for (const u of users.values()) if (u.driver && !u.deleted) notify(u.id, pct === 0 ? 'Good news: no commission on your rides for now.' : `From now on, Nisa commission is ${pct}% of each ride, taken from your balance. Keep at least ${RULES.currency} ${min} to take rides.`, 'info');
        return { ...settings };
      });
      logAudit({ type: 'commission_settings', note: `${a.percent}% · min balance ${a.minBalance ?? settings.minBalance}${a.collectNumber ? ` · EasyPaisa ${a.collectNumber}` : ''}` });
      emit();
      return out;
    }
    const out = runAdmin(a);
    if (!String(a.type).startsWith('demo_')) { logAudit(a); emit(); }
    return out;
  }

  function runAdmin({ type, id, decision, note, amount }) {
    return mutate(() => {
      const t = now();
      switch (type) {
        case 'verification': {
          const u = user(id);
          if (u.verification.status !== 'pending') err('bad_state', 'Not waiting for a result');
          if (decision === 'retry') {
            // Not a "no": photos unclear or details didn't match. She can send them again.
            const why = RETRY_REASONS[note] ?? (String(note ?? '').slice(0, 160) || RETRY_REASONS.blurry);
            u.verification = { status: 'none', note: why, retryAt: t };
            dropPhotos(u, VERIFY_PHOTOS);
            notify(id, why, 'warn');
            return u.verification;
          }
          u.verification = { ...u.verification, status: decision === 'approve' ? 'approved' : 'rejected', eligible: decision === 'approve', checkedAt: t, by: 'admin', note: decision === 'approve' ? null : 'This app is only for women.' };
          dropPhotos(u, VERIFY_PHOTOS);
          notify(id, decision === 'approve' ? 'You are verified. Welcome!' : 'We could not verify your eligibility.', decision === 'approve' ? 'ok' : 'warn');
          return u.verification;
        }
        case 'driver': {
          const u = user(id);
          if (u.driver?.documentsStatus !== 'pending') err('bad_state', 'No application waiting');
          u.driver.documentsStatus = decision === 'approve' ? 'approved' : 'rejected';
          u.driver.reviewNote = note ?? '';
          dropPhotos(u, DOC_PHOTOS);
          notify(id, decision === 'approve' ? 'Your documents are approved. You can go online now!' : `Your documents need another look: ${note || 'please re-upload clear photos.'}`, decision === 'approve' ? 'ok' : 'warn');
          return u.driver;
        }
        case 'case': {
          const c = cases.find((x) => x.id === id) ?? err('not_found', 'Case not found');
          mark('m:cases');
          const other = users.get(c.againstId);
          if (decision === 'reviewing') { c.status = 'reviewing'; c.log.push({ at: t, text: 'A safety team member is reviewing your report' }); }
          if (decision === 'ban') {
            if (other) other.suspended = { ...(other.suspended || {}), banned: true, caseId: c.id, at: t };
            if (other && !activeTripOf(other.id)) online.delete(other.id);
            c.status = 'resolved'; c.outcome = 'Account removed'; c.log.push({ at: t, text: 'Resolved: the other account has been removed from the app' });
          }
          if (decision === 'resolve') {
            c.status = 'resolved'; c.outcome = note || 'Warning given';
            c.log.push({ at: t, text: `Resolved: ${c.outcome}` });
          }
          if (decision === 'reinstate' && other) {
            other.suspended = null; c.log.push({ at: t, text: 'Review finished' });
          }
          if (c.status === 'resolved' || decision === 'reviewing') notify(c.reporterId, `Update on your report ${c.id}: ${c.log.at(-1).text}`, 'info');
          return c;
        }
        case 'alert': {
          const a = alerts.find((x) => x.id === id) ?? err('not_found', 'Alert not found');
          mark('m:alerts');
          a.status = decision === 'close' ? 'closed' : 'acknowledged';
          if (a.status === 'acknowledged') notify(a.userId, 'Our safety team has seen your alert and is calling you now.', 'danger');
          return a;
        }
        case 'demo_bots': botsOn = decision === 'on'; return { demoBots: botsOn };
        case 'zone_device_check': zoneDeviceCheck = decision === 'on'; mark('m:core'); return { deviceCheck: zoneDeviceCheck };
        case 'promo_paid': return markPromoPaid(id, note);
        case 'deletion': {
          const d = deletions.find((x) => x.id === id) ?? err('not_found', 'Request not found');
          mark('m:deletions');
          if (decision === 'done' && d.userId) {
            const u = peek(users, d.userId);
            if (u && !u.deleted) {
              if (activeTripOf(d.userId)) err('on_trip', 'She is on a trip. Try again after it ends.');
              online.delete(d.userId);
              users.touch(d.userId);
              Object.assign(u, { deleted: true, deletedAt: t, name: 'Deleted user', phone: null, trustedContacts: [], savedPlaces: {}, notifications: [], pin: null, photos: {} });
              for (const [k, v] of sessions) if (v.userId === d.userId) sessions.delete(k);
            }
          }
          d.status = decision === 'done' ? 'done' : 'rejected'; d.decidedAt = t;
          return d;
        }
        case 'errors_clear': errors = []; mark('m:errors'); return { ok: true };
        case 'test_push': {
          const u = user(id);
          if (!u.pushTokens?.length) err('no_phone', `${u.name || 'She'} hasn't allowed notifications on her phone yet (open the app once and tap Allow).`);
          notify(id, 'Test notification from Nisa. Notifications are working!', 'ok');
          return { phones: u.pushTokens.length };
        }
        case 'topup': return decideTopup(id, decision === 'confirm', note);
        case 'wallet_adjust': {
          const u = user(id);
          if (!u.driver) err('not_driver', 'Only Captains have a wallet');
          const a = Math.round(Number(amount));
          if (!Number.isFinite(a) || a === 0 || Math.abs(a) > 20000) err('bad_amount', 'Enter an amount between -20,000 and 20,000');
          ledger(u, { kind: 'adjust', amount: a, note: String(note ?? '').slice(0, 120) || (a > 0 ? 'Credit from Nisa' : 'Correction') });
          notify(id, a > 0 ? `Nisa added ${RULES.currency} ${a} to your balance.` : `Your balance was corrected by ${RULES.currency} ${a}.`, 'info');
          return { balance: walletOf(u).balance };
        }
        case 'pause':
        case 'ban': {
          const u = user(id);
          u.suspended = { ...(u.suspended || {}), banned: type === 'ban' || Boolean(u.suspended?.banned), by: 'admin', note: String(note ?? '').slice(0, 200), at: t };
          if (!activeTripOf(id)) online.delete(id);
          const r = openRequestOf(id);
          if (r) requests.set(r.id, cancelRequest(r, { riderId: id, now: t }));
          for (const [k, v] of sessions) if (type === 'ban' && v.userId === id) sessions.delete(k);
          return { ok: true };
        }
        case 'unpause': {
          const u = user(id);
          if (u.suspended?.banned) err('bad_state', 'This account is removed. It cannot be un-paused.');
          u.suspended = null;
          notify(id, 'Your account is active again.', 'ok');
          return { ok: true };
        }
        case 'offline': {
          if (activeTripOf(id)) err('on_trip', 'She is on a trip. Wait until it ends.');
          online.delete(id);
          notify(id, 'The safety team switched you offline.', 'warn');
          return { ok: true };
        }
        case 'reset_pin': {
          const u = user(id);
          u.pin = null; u.pinFails = 0; u.pinLockedUntil = null;
          for (const [k, v] of sessions) if (v.userId === id) sessions.delete(k);
          return { ok: true };
        }
        case 'demo_detour': { const x = getTrip(id); x.detour = true; return { ok: true }; }
        case 'demo_stop': { const x = getTrip(id); x.stopped = true; online.get(x.driverId).lastMovedAt = t - SAFETY.longStopMs; return { ok: true }; }
        case 'demo_teleport': {
          // Demo helper: jump the driver to the pickup so the demo doesn't wait.
          const x = getTrip(id); const o = online.get(x.driverId);
          o.location = { ...(x.status === 'in_progress' ? x.dropoff : x.pickup) }; return { ok: true };
        }
        default: err('bad_action', 'Unknown admin action');
      }
    });
  }

  // ------------------------------------------------- photos for the manual check
  function notePhoto(userId, kind) {
    return mutate(() => {
      const u = user(userId);
      if (!PHOTO_KINDS.includes(kind)) err('bad_photo', 'Unknown photo');
      if (VERIFY_PHOTOS.includes(kind) && ['pending', 'approved'].includes(u.verification.status)) err('bad_state', 'Your ID is already sent for checking.');
      if (DOC_PHOTOS.includes(kind) && (!u.driver || ['pending', 'approved'].includes(u.driver.documentsStatus))) err('bad_state', 'Your documents are already sent for checking.');
      u.photos = { ...(u.photos ?? {}), [kind]: now() };
      return { ok: true, photos: Object.keys(u.photos) };
    });
  }
  const hasPhoto = (userId, kind) => Boolean(users.get(userId)?.photos?.[kind]);
  function dropPhotos(u, kinds) {
    if (!u.photos) return;
    for (const k of kinds) delete u.photos[k];
  }
  function logAudit({ type, id, decision, note, amount }) {
    mark('m:audit');
    const tp = type === 'topup' ? topups.find((x) => x.id === id) : null;
    audit.push({ id: nextId('L'), at: now(), type, decision: decision ?? null, targetId: id ?? null,
      target: tp ? `${tp.name} · ${RULES.currency} ${tp.amount} · TID ${tp.tid}` : users.get(id)?.name || (id ?? ''),
      note: [amount != null ? `${RULES.currency} ${amount}` : null, note].filter(Boolean).join(' · ').slice(0, 200) });
    if (audit.length > 3000) audit.shift();
  }

  // ------------------------------------------------- phone notifications (live)
  function staffPush(title, body) {
    if (!live) return;
    for (const token of settings.staffTokens ?? []) pushQueue.push({ token, title, body, urgent: true, data: { kind: 'staff' } });
  }
  /** This phone wants notifications for this person. */
  function registerPush(userId, token) {
    return mutate(() => {
      const u = user(userId);
      const tk = String(token ?? '').slice(0, 300);
      if (tk.length < 20) err('bad_token', 'Bad notification token');
      for (const x of users.values()) if (x.id !== userId && x.pushTokens?.some((p) => p.token === tk)) { users.touch(x.id); x.pushTokens = x.pushTokens.filter((p) => p.token !== tk); }
      u.pushTokens = [...(u.pushTokens ?? []).filter((p) => p.token !== tk), { token: tk, at: now() }].slice(-3);
      return { ok: true };
    });
  }
  /** A staff phone gets SOS / route alerts. */
  function registerStaffPush(token) {
    return mutate(() => {
      const tk = String(token ?? '').slice(0, 300);
      if (tk.length < 20) err('bad_token', 'Bad notification token');
      settings = { ...settings, staffTokens: [...new Set([...(settings.staffTokens ?? []), tk])].slice(-10) };
      mark('m:core');
      return { ok: true, staffPhones: settings.staffTokens.length };
    });
  }
  function takePush() { const q = pushQueue; pushQueue = []; return q; }
  function forgetPushTokens(tokens) {
    if (!tokens.length) return;
    const dead = new Set(tokens);
    for (const u of users.values()) if (u.pushTokens?.some((p) => dead.has(p.token))) { users.touch(u.id); u.pushTokens = u.pushTokens.filter((p) => !dead.has(p.token)); }
    if ((settings.staffTokens ?? []).some((t) => dead.has(t))) { settings = { ...settings, staffTokens: settings.staffTokens.filter((t) => !dead.has(t)) }; mark('m:core'); }
  }

  // ------------------------------------------------- deletion requests + app errors
  function requestDeletion({ phone, note }) {
    return mutate(() => {
      const p = normalizePhone(phone);
      const u = [...users.values()].find((x) => x.phone === p && !x.deleted);
      if (deletions.some((d) => d.phone === p && d.status === 'pending')) return { ok: true };
      deletions.push({ id: nextId('D'), phone: p, userId: u?.id ?? null, name: u?.name ?? null, note: String(note ?? '').slice(0, 300), at: now(), status: 'pending' });
      if (deletions.length > 1000) deletions.shift();
      mark('m:deletions');
      return { ok: true };
    });
  }
  function clientError({ message, where, userId }) {
    const msg = String(message ?? '').slice(0, 300);
    if (!msg) return { ok: true };
    const t = now();
    const same = errors.find((e) => e.message === msg && t - e.lastAt < 86_400_000);
    if (same) { same.count += 1; same.lastAt = t; if (userId && !same.users.includes(userId)) same.users = [...same.users, userId].slice(-10); }
    else { errors.push({ id: nextId('E'), message: msg, where: String(where ?? '').slice(0, 200), firstAt: t, lastAt: t, count: 1, users: userId ? [userId] : [] }); if (errors.length > 200) errors.shift(); }
    mark('m:errors');
    hint.any = true;
    return { ok: true };
  }

  // ------------------------------------------------- Google Play reviewer accounts
  const reviewerSpot = () => { const p = zone ? zone.places[0] : PLACES[0]; return { lat: p.lat, lng: p.lng }; };
  /** A ready-approved rider and Captain for Google's app review (they can't visit the desk or the campus). */
  function makeReviewers({ rider, captain }) {
    return mutate(() => {
      const t = now();
      const out = [];
      for (const [role, a] of [['rider', rider], ['driver', captain]]) {
        const p = normalizePhone(a.phone);
        let u = [...users.values()].find((x) => x.phone === p && !x.deleted);
        if (u && !u.reviewer) err('phone_taken', `${p} belongs to a real account`);
        if (!u) {
          const id = nextId('u');
          u = { id, role, phone: p, blocked: [], trustedContacts: [], savedPlaces: {}, settings: { autoShare: 'off' }, notifications: [], createdAt: t,
            stats: { completed: 0, cancelledAfterMatch: 0, riderCancels: 0 }, rating: null, ratingCount: 0, trips: 0 };
          users.set(id, u);
        } else users.touch(u.id);
        Object.assign(u, {
          name: role === 'driver' ? 'Review Captain' : 'Review Rider', reviewer: true, pin: { hash: a.hash, salt: a.salt, setAt: t }, pinFails: 0, pinLockedUntil: null,
          verification: { status: 'approved', eligible: true, provider: 'google-review', checkedAt: t, by: 'admin' },
        });
        if (role === 'driver') {
          u.driver = { ...(u.driver ?? {}), documentsStatus: 'approved', vehicleType: 'car', vehicle: 'Suzuki Alto', colour: 'White', plate: 'TEST-1', prefs: prefs(), wallet: u.driver?.wallet ?? { balance: 0, ledger: [] } };
          if (walletOf(u).balance < 1000) ledger(u, { kind: 'adjust', amount: 1000 - walletOf(u).balance, note: 'Review account credit' });
        }
        out.push({ role, phone: p, userId: u.id });
      }
      logAudit({ type: 'make_reviewers', note: out.map((x) => x.phone).join(', ') });
      return out;
    });
  }

  // ------------------------------------------------- live: phone + PIN sign-in
  // No paid SMS: the phone number is checked in person at the sign-up desk, together
  // with the CNIC. The PIN is stored only as a salted hash (made by the server layer).
  function pinStatus(phone) {
    const p = normalizePhone(phone);
    const u = [...users.values()].find((x) => x.phone === p && !x.deleted);
    return { phone: p, exists: Boolean(u), hasPin: Boolean(u?.pin), salt: u?.pin?.salt ?? null, lockedUntil: u?.pinLockedUntil > now() ? u.pinLockedUntil : null };
  }
  function newToken() {
    const b = new Uint8Array(24);
    globalThis.crypto.getRandomValues(b);
    return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  /** hash = hash of the PIN with salt (salt is the account's, or a new one for a new PIN). */
  function pinSignIn({ phone, hash, salt, role }) {
    return mutate(() => {
      const p = normalizePhone(phone);
      let u = [...users.values()].find((x) => x.phone === p && !x.deleted);
      if (u) users.touch(u.id);
      const t = now();
      if (u?.pinLockedUntil > t) err('locked', `Too many wrong PINs. Try again in ${Math.ceil((u.pinLockedUntil - t) / 60_000)} minutes, or ask at the sign-up desk.`);
      let isNew = false;
      if (u && u.pin) {
        if (u.pin.hash !== hash) {
          u.pinFails = (u.pinFails ?? 0) + 1;
          if (u.pinFails >= PIN_TRIES) { u.pinLockedUntil = t + PIN_LOCK_MS; u.pinFails = 0; }
          err('wrong_pin', 'That PIN is not right.');
        }
      } else {
        if (!u) {
          if (!['rider', 'driver'].includes(role)) err('bad_role', 'Choose rider or driver');
          const id = nextId('u');
          u = {
            id, role, phone: p, name: '', verification: { status: 'none' }, rating: null, ratingCount: 0, trips: 0, blocked: [],
            trustedContacts: [], savedPlaces: {}, settings: { autoShare: 'night' }, notifications: [], createdAt: t,
            stats: { completed: 0, cancelledAfterMatch: 0, riderCancels: 0 },
            ...(role === 'driver' ? { driver: { documentsStatus: 'none', prefs: prefs() } } : {}),
          };
          users.set(id, u);
          isNew = true;
        }
        u.pin = { hash, salt, setAt: t };
      }
      u.pinFails = 0;
      const token = newToken();
      sessions.set(token, { userId: u.id, at: t });
      return { userId: u.id, token, isNew };
    });
  }
  function whoIs(token) {
    const s = token && sessions.get(token);
    const u = s && users.get(s.userId);
    if (!u || u.deleted) err('signed_out', 'Please sign in again.');
    return u.id;
  }
  function signOut(token) { sessions.delete(token); return { ok: true }; }
  /** Safety console sign-ins. add: staffSession(token, expiry); check: staffSession(token) -> expiry or 0; end: staffSession(token, 0). */
  function staffSession(token, until) {
    if (until === undefined) return (token && staffSessions[token]) || 0;
    const t = Date.now(); // same clock as the expiry the API layer sets
    const next = {};
    for (const [k, v] of Object.entries(staffSessions)) if (v > t && k !== token) next[k] = v; // drop expired ones too
    if (until > t) next[token] = until;
    staffSessions = next;
    mark('m:core');
    return until;
  }
  function resetPin(userId) {
    return mutate(() => {
      const u = user(userId);
      u.pin = null; u.pinFails = 0; u.pinLockedUntil = null;
      for (const [k, v] of sessions) if (v.userId === userId) sessions.delete(k);
      return { ok: true };
    });
  }

  /** A Captain's phone reports where she is (live mode). Returns true if anything moved. */
  function reportLocation(driverId, loc) {
    const o = online.get(driverId);
    const p = cleanPlace(loc);
    if (!o || !p) return false;
    const t = now();
    o.seenAt = t;
    mark('m:online');
    if (peek(users, driverId)?.reviewer) return false; // stays at its spot in the zone
    if (haversineKm(o.location, p) < 0.02) return false; // GPS jitter
    o.location = { lat: p.lat, lng: p.lng };
    o.lastMovedAt = t;
    mark('m:online'); hint.moved.add(driverId);
    emit();
    return true;
  }
  /** Something needs the 5-second clock (offers expiring, trips running, Captains online). */
  const isBusy = () => online.size > 0 || [...requests.values()].some((r) => r.status === 'open') || [...trips.values()].some((x) => ACTIVE_TRIP.includes(x.status));

  // ---------------------------------------------------- housekeeping (every 10 min)
  // Closed requests leave after an hour; finished trips lose their map lines after a day
  // and leave memory (kept in the archive) after 8 days, so the server stays light.
  const ARCHIVE_AFTER = 8 * 86_400_000;
  function housekeeping() {
    const t = now();
    for (const [id, r] of requests) if (r.status !== 'open' && t - (r.closedAt ?? r.expiresAt ?? r.createdAt) > 3_600_000 && !activeTripOf(r.riderId)) requests.delete(id);
    for (const [id, x] of trips) {
      if (ACTIVE_TRIP.includes(x.status)) continue;
      const ended = x.completedAt ?? x.cancelledAt ?? x.createdAt;
      if (t - ended > 86_400_000 && (x.path || x.approach)) { delete x.path; delete x.approach; trips.touch(id, x); }
      const keep = x.promo && !x.promo.paidAt && x.status === 'completed';
      if (t - ended > ARCHIVE_AFTER && !keep && (x.ratings?.byRider || x.ratings?.byDriver || t - ended > 2 * ARCHIVE_AFTER)) {
        archiveOut.set(`x:${id}`, x);
        trips.delete(id);
      }
    }
    for (const [k, v] of sessions) if (t - v.at > 90 * 86_400_000) sessions.delete(k);
    for (const k of ['m:core', 'm:online', 'm:cases', 'm:alerts', 'm:outbox', 'm:waitlist', 'm:payouts', 'm:audit', 'm:topups', 'm:receipts', 'm:deletions', 'm:errors']) mark(k);
  }

  // ---------------------------------------------------- saving piece by piece
  function partValue(k) {
    const [pre, id] = [k.slice(0, 2), k.slice(2)];
    if (pre === 'u:') return peek(users, id);
    if (pre === 't:') return peek(trips, id);
    if (pre === 'r:') return peek(requests, id);
    if (pre === 's:') return peek(sessions, id);
    switch (k) {
      case 'm:core': return { seq, caseSeq, settings, relaySeenAt, zoneDeviceCheck, counters, staffSessions };
      case 'm:online': return [...online];
      case 'm:cases': return cases;
      case 'm:alerts': return alerts.slice(-1000);
      case 'm:outbox': return outbox.slice(-300);
      case 'm:waitlist': return waitlist;
      case 'm:payouts': return payouts;
      case 'm:audit': return audit;
      case 'm:topups': return topups;
      case 'm:receipts': return receipts;
      case 'm:deletions': return deletions;
      case 'm:errors': return errors;
      default: return undefined;
    }
  }
  /** What to write and delete since last time (and forget it). */
  function takeChanges() {
    const put = new Map();
    for (const k of changed) { const v = partValue(k); if (v !== undefined) put.set(k, v); else removed.add(k); }
    for (const [k, v] of archiveOut) put.set(k, v);
    const del = [...removed];
    changed.clear(); removed.clear(); archiveOut.clear();
    return { put, del };
  }
  /** Every key, for a first save or a move from the old format. */
  function markAll() {
    for (const id of users.keys()) mark(`u:${id}`);
    for (const id of trips.keys()) mark(`t:${id}`);
    for (const id of requests.keys()) mark(`r:${id}`);
    for (const id of sessions.keys()) mark(`s:${id}`);
    for (const k of ['m:core', 'm:online', 'm:cases', 'm:alerts', 'm:outbox', 'm:waitlist', 'm:payouts', 'm:audit', 'm:topups', 'm:receipts', 'm:deletions', 'm:errors']) mark(k);
  }
  /** Rebuild from saved pieces (key -> value). */
  function loadParts(parts) {
    ({ users, sessions, online, requests, trips } = newMaps());
    for (const [k, v] of parts) {
      const id = k.slice(2);
      if (k.startsWith('u:')) Map.prototype.set.call(users, id, v);
      else if (k.startsWith('t:')) { Map.prototype.set.call(trips, id, v); indexTrip(id, v); }
      else if (k.startsWith('r:')) Map.prototype.set.call(requests, id, v);
      else if (k.startsWith('s:')) Map.prototype.set.call(sessions, id, v);
    }
    const core = parts.get('m:core') ?? {};
    seq = core.seq ?? 0; caseSeq = core.caseSeq ?? 1000; relaySeenAt = core.relaySeenAt ?? null; zoneDeviceCheck = core.zoneDeviceCheck ?? true;
    settings = { commissionPercent: 0, collectNumber: null, minBalance: WALLET.defaultMinBalance, ...(core.settings ?? {}) };
    counters = { commissionTotal: 0, ...(core.counters ?? {}) };
    staffSessions = core.staffSessions ?? {};
    for (const [k, v] of parts.get('m:online') ?? []) Map.prototype.set.call(online, k, v);
    cases = parts.get('m:cases') ?? []; alerts = parts.get('m:alerts') ?? []; outbox = parts.get('m:outbox') ?? [];
    waitlist = parts.get('m:waitlist') ?? []; payouts = parts.get('m:payouts') ?? []; audit = parts.get('m:audit') ?? [];
    topups = parts.get('m:topups') ?? []; receipts = parts.get('m:receipts') ?? [];
    deletions = parts.get('m:deletions') ?? []; errors = parts.get('m:errors') ?? [];
    changed.clear(); removed.clear(); archiveOut.clear();
  }
  /** Who needs a fresh screen since last time (and forget it). */
  function takeHints() { const h = hint; hint = { users: new Set(), requests: false, moved: new Set(), any: false }; return h; }
  /** Riders on a trip with these Captains (their map shows the car). */
  const ridersWith = (driverIds) => [...driverIds].map((d) => activeTripOf(d)?.riderId).filter(Boolean);
  function searchUsers(q) {
    const n = String(q ?? '').trim().toLowerCase();
    if (n.length < 2) return [];
    return peopleList([...users.values()].filter((u) => !u.deleted && [u.name, u.phone, u.id, u.cnic?.last4].some((x) => String(x ?? '').toLowerCase().includes(n))).slice(0, 100));
  }

  // ---------------------------------------------------- saving (live mode)
  function exportState() {
    return {
      v: 1, users: [...users.values()], online: [...online], requests: [...requests.values()], trips: [...trips.values()],
      cases, alerts, outbox: outbox.slice(-200), seq, caseSeq, waitlist, payouts, sessions: [...sessions], zoneDeviceCheck, audit,
      settings, topups, receipts, relaySeenAt,
    };
  }
  function importState(x) {
    if (!x || x.v !== 1) return;
    ({ users, sessions, online, requests, trips } = newMaps());
    for (const u of x.users) users.set(u.id, u);
    for (const [k, v] of x.online) online.set(k, v);
    for (const r of x.requests) requests.set(r.id, r);
    for (const t of x.trips) trips.set(t.id, t);
    cases = x.cases; alerts = x.alerts; outbox = x.outbox; seq = x.seq; caseSeq = x.caseSeq;
    waitlist = x.waitlist; payouts = x.payouts;
    for (const [k, v] of x.sessions) sessions.set(k, v);
    zoneDeviceCheck = x.zoneDeviceCheck ?? true;
    audit = x.audit ?? [];
    settings = { commissionPercent: 0, collectNumber: null, minBalance: WALLET.defaultMinBalance, ...(x.settings ?? {}) };
    topups = x.topups ?? [];
    receipts = x.receipts ?? [];
    relaySeenAt = x.relaySeenAt ?? null;
  }

  reset();
  return {
    live, setApproach, makeReviewers, registerPush, registerStaffPush, takePush, forgetPushTokens, staffPhones: () => (settings.staffTokens ?? []).length, requestDeletion, clientError, takeChanges, markAll, loadParts, takeHints, ridersWith, searchUsers, onlineDrivers: () => [...online.keys()],
    setFeatures: (f) => { features = { ...features, ...f }; }, relayOutbox, relaySent, setPrecheck, needsPhoneCode, sendSignupCode, checkSignupCode, checkCnicFree, kycResult,
    pinStatus, pinSignIn, notePhoto, hasPhoto, requestTopup, smsReceipt, relayPing: () => mutate(() => { relaySeenAt = now(); mark('m:core'); return { ok: true }; }), whoIs, signOut, resetPin, staffSession, reportLocation, isBusy, exportState, importState,
    reset, tick, snapshot, trackView, adminState, adminAction,
    startPhone, verifyCode, setProfile, switchRole, startVerification, providerResult, applyDriver,
    updateSettings, addContact, removeContact, block, deleteAccount,
    requestRide, raise, cancel, choose, offerDriver, share, setOnline, offer, withdraw,
    tripAction, rate, sendMessage, answerSafetyCheck, sos, report,
    promoCheck, joinWaitlist, promoSummary, zone: zoneView,
    driverLocation: (id) => online.get(id)?.location ?? null,
    isBlocked: (a, b) => isBlockedPair(users.get(a), users.get(b)),
    outbox: () => [...outbox],
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
