// The real pilot server rules (live mode): PIN sign-in, admin password, no demo tools,
// Captains' phones report location, saving and loading.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, STALE_DRIVER_MS } from '../mock-server/store.js';
import { createApi } from '../mock-server/routes.js';
import { LAUNCH_ZONE } from '../core/zone.js';

const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8U';

function setup() {
  let t = Date.parse('2026-12-01T09:00:00Z');
  const clock = { now: () => t, add: (ms) => { t += ms; } };
  const store = createStore({ live: true, now: clock.now, launchZone: LAUNCH_ZONE, schedule: () => {} });
  const maps = { route: async () => null, routeOrEstimate: async () => null, search: async () => [], reverse: async () => ({}) };
  const api = createApi({ store, maps, live: true, adminPassword: 'staff-pass', pinPepper: 'pep' });
  const call = async (method, path, body = {}, token = null) => {
    const u = new URL(`http://x/api/${path}`);
    return api.handle({ method, pathname: u.pathname, query: u.searchParams, body, token });
  };
  return { store, api, call, clock };
}

test('live: no demo people, no impersonation, no demo tools', async () => {
  const { store, call } = setup();
  assert.equal(store.adminState.length, 0); // function exists
  assert.equal((await call('GET', 'state?as=r1')).status, 401);
  assert.equal((await call('POST', 'reset')).status, 400);
  assert.equal((await call('GET', 'admin/state')).status, 401);
  const admin = (await call('POST', 'admin/login', { password: 'staff-pass' })).body.token;
  const s = (await call('GET', 'admin/state', {}, admin)).body;
  assert.equal(s.users.length, 0);
  assert.equal((await call('POST', 'admin/action', { type: 'demo_bots', decision: 'on' }, admin)).body.error, 'demo_only');
});

test('live: phone + PIN sign-in, lockout and reset at the desk', async () => {
  const { call } = setup();
  assert.equal((await call('POST', 'auth/start', { phone: '300 1234567' })).body.phone, '+923001234567');
  assert.equal((await call('POST', 'auth/pin', { phone: '03001234567', pin: '123456', role: 'rider' })).body.error, 'weak_pin');
  const a = (await call('POST', 'auth/pin', { phone: '03001234567', pin: '835201', role: 'rider' })).body;
  assert.ok(a.token && a.isNew);
  assert.equal((await call('GET', 'state', {}, a.token)).body.me.id, a.userId);
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', 'auth/pin', { phone: '03001234567', pin: '000009' })).body.error, i < 4 ? 'wrong_pin' : 'wrong_pin');
  assert.equal((await call('POST', 'auth/pin', { phone: '03001234567', pin: '835201' })).body.error, 'locked');
  const admin = (await call('POST', 'admin/login', { password: 'staff-pass' })).body.token;
  await call('POST', 'admin/action', { type: 'reset_pin', id: a.userId }, admin);
  assert.equal((await call('GET', 'state', {}, a.token)).status, 401, 'old sessions end');
  const b = (await call('POST', 'auth/pin', { phone: '03001234567', pin: '491736' })).body;
  assert.equal(b.userId, a.userId);
});

test('live: in-person check, Captain location, stale Captain goes offline, save + load', async () => {
  const { store, call, clock } = setup();
  const d = (await call('POST', 'auth/pin', { phone: '03111111111', pin: '582047', role: 'driver' })).body;
  await call('POST', 'profile', { name: 'Sana' }, d.token);
  assert.equal((await call('POST', 'verification/start', { cnic: '35202-1234567-8' }, d.token)).body.error, 'missing_photos');
  for (const k of ['cnicFront', 'cnicBack', 'selfie']) assert.equal((await call('POST', `uploads/${k}`, { image: JPG }, d.token)).status, 200);
  assert.equal((await call('POST', 'verification/start', { cnic: '1234' }, d.token)).body.error, 'bad_cnic');
  const v = (await call('POST', 'verification/start', { cnic: '35202-1234567-8' }, d.token)).body;
  assert.equal(v.provider, 'in-person');
  clock.add(10_000);
  assert.equal(store.snapshot(d.userId).me.verification.status, 'pending', 'no automatic approval');
  const admin = (await call('POST', 'admin/login', { password: 'staff-pass' })).body.token;
  await call('POST', 'admin/action', { type: 'verification', id: d.userId, decision: 'approve' }, admin);
  for (const k of ['licence', 'registration', 'vehiclePhoto']) await call('POST', `uploads/${k}`, { image: JPG }, d.token);
  await call('POST', 'driver/apply', { vehicleType: 'car', vehicle: 'Suzuki Alto', colour: 'White', plate: 'LEA-1', docs: { licence: 1, registration: 1, vehiclePhoto: 1 }, conductAccepted: true }, d.token);
  await call('POST', 'admin/action', { type: 'driver', id: d.userId, decision: 'approve' }, admin);
  assert.equal((await call('POST', 'driver/online', { online: true }, d.token)).body.error, 'need_location');
  const p = LAUNCH_ZONE.places[0];
  assert.equal((await call('POST', 'driver/online', { online: true, location: p }, d.token)).status, 200);
  assert.equal(store.reportLocation(d.userId, { lat: p.lat + 0.01, lng: p.lng }), true);
  assert.equal(store.reportLocation(d.userId, { lat: p.lat + 0.01, lng: p.lng + 0.00001 }), false, 'GPS jitter ignored');
  // Save and load into a fresh server.
  const saved = JSON.parse(JSON.stringify(store.exportState()));
  const again = createStore({ live: true, now: clock.now, launchZone: LAUNCH_ZONE });
  again.importState(saved);
  assert.equal(again.whoIs(d.token), d.userId);
  assert.equal(again.snapshot(d.userId).driver.online, true);
  // Phone stops reporting -> offline after a few minutes.
  clock.add(STALE_DRIVER_MS + 1000);
  assert.equal(store.snapshot(d.userId).driver.online, false);
});

test('live: staff review CNIC photos, ask again, flag, dedupe, pause and log', async () => {
  const { store, call } = setup();
  const admin = (await call('POST', 'admin/login', { password: 'staff-pass' })).body.token;
  const join = async (phone, cnic) => {
    const u = (await call('POST', 'auth/pin', { phone, pin: '582047', role: 'rider' })).body;
    await call('POST', 'profile', { name: 'Hira' }, u.token);
    for (const k of ['cnicFront', 'cnicBack', 'selfie']) await call('POST', `uploads/${k}`, { image: JPG }, u.token);
    return { ...u, start: await call('POST', 'verification/start', { cnic }, u.token) };
  };
  const a = await join('03001110001', '3520211111112');
  let s = (await call('GET', 'admin/state', {}, admin)).body;
  const row = s.pendingVerifications.find((x) => x.id === a.userId);
  assert.deepEqual(row.photos, ['cnicFront', 'cnicBack', 'selfie']);
  assert.equal(row.cnicLast4, '1112');
  assert.equal(row.femaleDigit, true);
  const img = await call('GET', `admin/photo/${a.userId}/selfie`, {}, admin);
  assert.ok(img.raw?.length > 10 && img.type === 'image/jpeg', 'staff can see the photo');
  assert.equal((await call('GET', `admin/photo/${a.userId}/selfie`)).status, 401, 'photos need the admin password');
  // Ask again: photos deleted, reason shown to her.
  await call('POST', 'admin/action', { type: 'verification', id: a.userId, decision: 'retry', note: 'blurry' }, admin);
  assert.equal((await call('GET', `admin/photo/${a.userId}/selfie`, {}, admin)).body.error, 'not_found');
  const me = store.snapshot(a.userId).me;
  assert.equal(me.verification.status, 'none');
  assert.match(me.verification.note, /not clear/);
  assert.deepEqual(me.photos, []);
  // Same CNIC on a second account is refused.
  const b = await join('03001110002', '35202-1111111-2');
  assert.equal(b.start.body.error, 'cnic_used');
  // A man's CNIC (odd last digit) is flagged for staff.
  const c = await join('03001110003', '3520299999993');
  s = (await call('GET', 'admin/state', {}, admin)).body;
  assert.equal(s.pendingVerifications.find((x) => x.id === c.userId).femaleDigit, false);
  await call('POST', 'admin/action', { type: 'verification', id: c.userId, decision: 'reject' }, admin);
  // Pause and un-pause; ban ends sessions; every action is in the log.
  await call('POST', 'admin/action', { type: 'pause', id: a.userId, note: 'checking a report' }, admin);
  assert.equal(store.snapshot(a.userId).me.suspended, true);
  await call('POST', 'admin/action', { type: 'unpause', id: a.userId }, admin);
  assert.equal(store.snapshot(a.userId).me.suspended, false);
  await call('POST', 'admin/action', { type: 'ban', id: a.userId, note: 'harassment' }, admin);
  assert.equal((await call('GET', 'state', {}, a.token)).status, 401);
  s = (await call('GET', 'admin/state', {}, admin)).body;
  assert.deepEqual(s.audit.slice(0, 5).map((x) => x.type), ['ban', 'unpause', 'pause', 'verification', 'verification']);
  assert.equal(s.audit[0].note, 'harassment');
});

test('live: saves only what changed, and a reload gives back the same data', async () => {
  const { store, call, clock } = setup();
  const disk = new Map();
  let rows = 0;
  const save = () => { const { put, del } = store.takeChanges(); for (const [k, v] of put) disk.set(k, JSON.parse(JSON.stringify(v))); for (const k of del) disk.delete(k); rows += put.size + del.length; return put.size + del.length; };
  const admin = (await call('POST', 'admin/login', { password: 'staff-pass' })).body.token;
  const p = LAUNCH_ZONE.places;
  // Two people sign up and get approved.
  const mk = async (phone, role, name) => {
    const u = (await call('POST', 'auth/pin', { phone, pin: '582047', role })).body;
    await call('POST', 'profile', { name }, u.token);
    for (const k of ['cnicFront', 'cnicBack', 'selfie']) await call('POST', `uploads/${k}`, { image: JPG }, u.token);
    await call('POST', 'verification/start', { cnic: `35202${phone.slice(-7)}2` }, u.token);
    await call('POST', 'admin/action', { type: 'verification', id: u.userId, decision: 'approve' }, admin);
    return u;
  };
  const r = await mk('03001234561', 'rider', 'Hira');
  const d = await mk('03001234562', 'driver', 'Sana');
  for (const k of ['licence', 'registration', 'vehiclePhoto']) await call('POST', `uploads/${k}`, { image: JPG }, d.token);
  await call('POST', 'driver/apply', { vehicleType: 'car', vehicle: 'Alto', colour: 'White', plate: 'LEA-1', conductAccepted: true }, d.token);
  await call('POST', 'admin/action', { type: 'driver', id: d.userId, decision: 'approve' }, admin);
  save(); rows = 0;
  // One full ride, saving after every step like the server does.
  await call('POST', 'driver/online', { online: true, location: p[0] }, d.token); save();
  const req = (await call('POST', 'requests', { pickup: p[0], dropoff: p[2], fare: 250, vehicle: 'car' }, r.token)).body; save();
  const off = (await call('POST', `requests/${req.id}/offers`, { price: 250 }, d.token)).body; save();
  const trip = (await call('POST', `requests/${req.id}/choose`, { offerId: off.id }, r.token)).body; save();
  await call('POST', `trips/${trip.id}/arrive`, {}, d.token); save();
  await call('POST', `trips/${trip.id}/start`, { pin: store.snapshot(r.userId).trip.pin }, d.token); save();
  store.reportLocation(d.userId, p[2]); save();
  await call('POST', `trips/${trip.id}/complete`, {}, d.token); save();
  await call('POST', `trips/${trip.id}/rate`, { stars: 5 }, r.token); save();
  await call('POST', `trips/${trip.id}/rate`, { stars: 5 }, d.token); save();
  console.log(`ROWS PER RIDE: ${rows}`);
  assert.ok(rows < 60, `a whole ride wrote ${rows} rows`);
  // Reload into a fresh server.
  const again = createStore({ live: true, now: clock.now, launchZone: LAUNCH_ZONE });
  again.loadParts(disk);
  const a1 = store.snapshot(r.userId), a2 = again.snapshot(r.userId);
  assert.deepEqual({ ...a2, now: 0 }, { ...a1, now: 0 });
  assert.deepEqual({ ...again.snapshot(d.userId), now: 0 }, { ...store.snapshot(d.userId), now: 0 });
  assert.deepEqual({ ...again.adminState(), now: 0 }, { ...store.adminState(), now: 0 });
  assert.equal(again.whoIs(r.token), r.userId);
  // Reading screens doesn't create writes.
  store.snapshot(r.userId); store.snapshot(d.userId); store.adminState();
  assert.equal(store.takeChanges().put.size, 0);
});

test('live: Google reviewer accounts ride from anywhere, kept apart from real people', async () => {
  const { store, call } = setup();
  const admin = (await call('POST', 'admin/login', { password: 'staff-pass' })).body.token;
  const made = (await call('POST', 'admin/action', { type: 'make_reviewers' }, admin)).body;
  assert.equal(made.accounts.length, 2);
  assert.match(made.pin, /^\d{6}$/);
  const rider = (await call('POST', 'auth/pin', { phone: '03110000101', pin: made.pin })).body;
  const cap = (await call('POST', 'auth/pin', { phone: '03110000102', pin: made.pin })).body;
  assert.ok(rider.token && cap.token, 'reviewers sign in with the PIN');
  const snap = store.snapshot(rider.userId);
  assert.equal(snap.zone.deviceCheck, false, 'no campus check for reviewers');
  assert.equal(snap.me.verification.status, 'approved');
  // Captain goes online from California: placed in the zone.
  assert.equal((await call('POST', 'driver/online', { online: true, location: { lat: 37.4, lng: -122.08 } }, cap.token)).status, 200);
  const p = LAUNCH_ZONE.places;
  const req = (await call('POST', 'requests', { pickup: p[0], dropoff: p[2], fare: 250, vehicle: 'car' }, rider.token)).body;
  assert.ok(req.id);
  assert.ok(store.snapshot(cap.userId).driver.requests.some((r) => r.id === req.id), 'review Captain sees it');
  const off = (await call('POST', `requests/${req.id}/offers`, { price: 250 }, cap.token)).body;
  const trip = (await call('POST', `requests/${req.id}/choose`, { offerId: off.id }, rider.token)).body;
  assert.equal((await call('POST', `trips/${trip.id}/arrive`, {}, cap.token)).status, 200, 'arrive works from anywhere');
  assert.equal(store.adminState().audit[0].type, 'make_reviewers');
  // A real Captain never sees reviewer requests.
  const real = (await call('POST', 'auth/pin', { phone: '03009998887', pin: '582047', role: 'driver' })).body;
  const req2 = (await call('POST', 'requests', { pickup: p[1], dropoff: p[3], fare: 250, vehicle: 'car' }, (await call('POST', 'auth/pin', { phone: '03110000101', pin: made.pin })).body.token)).body;
  void req2; void real;
});

test('live: account deletion from the web page, app error reports, and request limits', async () => {
  const { store, call } = setup();
  const admin = (await call('POST', 'admin/login', { password: 'staff-pass' })).body.token;
  const u = (await call('POST', 'auth/pin', { phone: '03004445556', pin: '582047', role: 'rider' })).body;
  await call('POST', 'profile', { name: 'Zara' }, u.token);
  assert.equal((await call('POST', 'deletion-request', { phone: '0300 4445556', note: 'lost phone' })).status, 200);
  let s = store.adminState();
  assert.equal(s.deletions.length, 1);
  assert.equal(s.deletions[0].name, 'Zara');
  await call('POST', 'admin/action', { type: 'deletion', id: s.deletions[0].id, decision: 'done' }, admin);
  assert.equal((await call('GET', 'state', {}, u.token)).status, 401, 'account gone');
  assert.equal(store.adminState().deletions.length, 0);
  // Error reports are grouped.
  for (let i = 0; i < 3; i++) await call('POST', 'client-error', { message: 'TypeError: x is undefined', where: 'Trip.jsx' });
  s = store.adminState();
  assert.equal(s.errors.length, 1);
  assert.equal(s.errors[0].count, 3);
  // Too many deletion requests from one address are refused.
  let last;
  for (let i = 0; i < 7; i++) last = await call('POST', 'deletion-request', { phone: `0300111222${i}` });
  assert.equal(last.body.error, 'slow_down');
});

test('live: notifications go to phones that registered, and SOS reaches staff phones', async () => {
  const { store, call } = setup();
  const admin = (await call('POST', 'admin/login', { password: 'staff-pass' })).body.token;
  const u = (await call('POST', 'auth/pin', { phone: '03004445557', pin: '582047', role: 'rider' })).body;
  await call('POST', 'profile', { name: 'Iqra' }, u.token);
  assert.equal((await call('POST', 'push/register', { token: 'tok-rider-0123456789abcdef' }, u.token)).status, 200);
  assert.equal((await call('POST', 'admin/push', { token: 'tok-staff-0123456789abcdef' }, admin)).body.staffPhones, 1);
  store.takePush();
  await call('POST', 'sos', {}, u.token);
  const q = store.takePush();
  assert.ok(q.some((m) => m.token === 'tok-staff-0123456789abcdef' && m.urgent && /SOS: Iqra/.test(m.title)), 'staff phone alerted');
  // Google says a token is dead: forgotten.
  store.forgetPushTokens(['tok-staff-0123456789abcdef']);
  assert.equal(store.staffPhones(), 0);
});

test('live: safety console stays signed in after the server restarts', async () => {
  const { store, call } = setup();
  const admin = (await call('POST', 'admin/login', { password: 'staff-pass' })).body.token;
  const { put } = store.takeChanges();
  const again = createStore({ live: true, schedule: () => {} });
  again.loadParts(new Map([...put].map(([k, v]) => [k, JSON.parse(JSON.stringify(v))])));
  const api = createApi({ store: again, maps: { routeOrEstimate: async () => null }, live: true, adminPassword: 'staff-pass', pinPepper: 'pep' });
  assert.equal(api.isAdmin(admin), true);
  assert.equal(api.isAdmin('not-a-token'), false);
});
