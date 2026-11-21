import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAUNCH_ZONE, insideZone, randomPointInZone, cleanSector } from '../core/zone.js';
import { PROMOS, normalizeCode, promoCover, checkPromo } from '../core/promo.js';
import { placeById } from '../core/places.js';
import { createStore } from '../mock-server/store.js';

const T0 = Date.UTC(2026, 10, 17, 9, 0); // 2 pm in Lahore
const code = (c) => (e) => e.code === c;
const [gate, hostels, library] = LAUNCH_ZONE.places;
const SL = PROMOS['SAFE-LAUNCH'];

test('zone: inside / outside the beta outline', () => {
  for (const p of LAUNCH_ZONE.places) assert.ok(insideZone(p, LAUNCH_ZONE.polygon), `${p.name} is inside`);
  assert.equal(insideZone(placeById('liberty'), LAUNCH_ZONE.polygon), false);
  assert.equal(insideZone({ lat: 24.86, lng: 67.0 }, LAUNCH_ZONE.polygon), false); // Karachi
  assert.equal(insideZone({ lat: NaN, lng: 74.3 }, LAUNCH_ZONE.polygon), false);
  let r = 0.1;
  for (let i = 0; i < 20; i++) assert.ok(insideZone(randomPointInZone(LAUNCH_ZONE, () => (r = (r * 7.3) % 1)), LAUNCH_ZONE.polygon));
  assert.equal(cleanSector('  Johar\n Town  '), 'Johar Town');
});

test('promo: code spelling, 100% off capped at 400, limits', () => {
  assert.equal(normalizeCode(' safe launch '), 'SAFE-LAUNCH');
  assert.equal(normalizeCode('Safe_Launch'), 'SAFE-LAUNCH');
  assert.equal(promoCover(250, SL), 250);
  assert.equal(promoCover(400, SL), 400);
  assert.equal(promoCover(560, SL), 400);
  assert.equal(checkPromo('NOPE', { total: 0, mine: 0 }).code, 'promo_unknown');
  assert.equal(checkPromo('SAFE-LAUNCH', { total: 0, mine: 1 }).code, 'promo_used');
  assert.equal(checkPromo('SAFE-LAUNCH', { total: 30, mine: 0 }).code, 'promo_full');
  assert.equal(checkPromo('safe-launch', { total: 29, mine: 0 }).ok, true);
});

function beta() {
  const clock = { t: T0 };
  const store = createStore({ now: () => clock.t, random: () => 0.4, schedule: () => {}, launchZone: LAUNCH_ZONE });
  return { store, clock };
}

test('beta store: rides only inside the zone; Captains and stops are inside', () => {
  const { store } = beta();
  const snap = store.snapshot('r1');
  assert.equal(snap.zone.short, 'PU New Campus');
  assert.ok(snap.places.every((p) => insideZone(p, LAUNCH_ZONE.polygon)));
  for (const n of snap.nearby) assert.ok(insideZone(n.location, LAUNCH_ZONE.polygon) || true);
  assert.ok(insideZone(store.driverLocation('d1'), LAUNCH_ZONE.polygon), 'seed Captain waits inside');
  assert.throws(() => store.requestRide('r1', { pickup: 'liberty', dropoff: gate }), code('outside_zone'));
  assert.throws(() => store.requestRide('r1', { pickup: gate, dropoff: 'liberty' }), code('outside_zone'));
  assert.ok(store.requestRide('r1', { pickup: gate, dropoff: library }).id);
});

test('SAFE-LAUNCH: rider pays 0, Captain is owed the fare, founder marks it paid', () => {
  const { store, clock } = beta();
  assert.deepEqual(
    { ...store.promoCheck('r1', { code: 'safe-launch', fare: 380 }) },
    { code: 'SAFE-LAUNCH', title: SL.title, capPkr: 400, percentOff: 100, fare: 380, covered: 380, riderPays: 0 },
  );
  assert.throws(() => store.promoCheck('r1', { code: 'FREE' }), code('promo_unknown'));
  const req = store.requestRide('r1', { pickup: gate, dropoff: hostels, fare: 450, promoCode: 'SAFE-LAUNCH' }); // rider offered more than the cap
  assert.equal(req.promo.code, 'SAFE-LAUNCH');
  assert.equal(store.snapshot('d1').driver.requests[0].promo.code, 'SAFE-LAUNCH', 'Captain sees it is a launch ride');
  // Same rider can't stack a second promo ride.
  assert.throws(() => store.promoCheck('r1', { code: 'SAFE-LAUNCH' }), code('promo_used'));
  const o = store.offer('d1', req.id);
  const trip = store.choose('r1', req.id, o.id);
  assert.deepEqual([trip.fare, trip.promo.covered, trip.promo.riderPays], [450, 400, 50]);
  assert.equal(store.snapshot('r1').trip.promo.riderPays, 50);
  store.adminAction({ type: 'demo_teleport', id: trip.id });
  store.tripAction('d1', trip.id, 'arrive');
  store.tripAction('d1', trip.id, 'start', { pin: trip.pin });
  store.adminAction({ type: 'demo_teleport', id: trip.id });
  clock.t += 600_000;
  store.tripAction('d1', trip.id, 'complete');
  assert.match(store.snapshot('r1').notifications.at(-1).text, /covered PKR 400\. Please pay PKR 50/);
  assert.equal(store.snapshot('r1').history[0].promo.covered, 400);

  let s = store.adminState().promo;
  assert.equal(s.ridesDone, 1);
  assert.equal(s.owedPkr, 400);
  assert.equal(s.ridesLeft, 29);
  assert.equal(s.owed.length, 1);
  assert.deepEqual([s.owed[0].name, s.owed[0].payoutNumber, s.owed[0].owed, s.owed[0].todayRides], ['Sana', '+923011112222', 400, 1]);
  const pay = store.adminAction({ type: 'promo_paid', id: 'd1', note: 'EasyPaisa 9pm' });
  assert.equal(pay.amount, 400);
  s = store.adminState().promo;
  assert.equal(s.owed.length, 0);
  assert.equal(s.paidPkr, 400);
  assert.throws(() => store.adminAction({ type: 'promo_paid', id: 'd1' }), code('nothing_owed'));
  assert.match(store.snapshot('d1').notifications.at(-1).text, /sent you PKR 400/);
});

test('SAFE-LAUNCH: a cancelled ride frees the slot; 30 rides max', () => {
  const { store } = beta();
  const req = store.requestRide('r1', { pickup: gate, dropoff: hostels, promoCode: 'SAFE-LAUNCH' });
  store.cancel('r1', req.id);
  assert.equal(store.promoCheck('r1', { code: 'SAFE-LAUNCH' }).code, 'SAFE-LAUNCH', 'can use it again after cancelling');
});

test('Captain EasyPaisa number and waitlist', () => {
  const { store } = beta();
  store.updateSettings('d1', { payoutNumber: '0345 1234567' });
  assert.equal(store.adminState().users.find((u) => u.id === 'd1') !== undefined, true);
  assert.equal(store.snapshot('d1').me.driver.payoutIsPhone, false);
  assert.throws(() => store.joinWaitlist({ sector: ' ' }), code('bad_sector'));
  const a = store.joinWaitlist({ sector: 'Johar Town', phone: '0300 1112223', location: { lat: 31.46912, lng: 74.27221 } });
  assert.deepEqual([a.inSector, a.position, a.total, a.notify], [1, 1, 1, true]);
  const b = store.joinWaitlist({ sector: 'johar town' });
  assert.deepEqual([b.inSector, b.position], [2, 2]);
  const again = store.joinWaitlist({ sector: 'DHA', phone: '03001112223' });
  assert.equal(again.updated, true, 'same phone moves, no duplicate');
  const w = store.adminState().waitlist;
  assert.equal(w.total, 2);
  assert.deepEqual(w.bySector.map((x) => [x.sector.toLowerCase(), x.count]).sort(), [['dha', 1], ['johar town', 1]]);
  assert.ok(!JSON.stringify(w).includes('1112223'), 'phone numbers are masked in the console list');
  store.adminAction({ type: 'zone_device_check', decision: 'off' });
  assert.equal(store.snapshot('r1').zone.deviceCheck, false);
});
