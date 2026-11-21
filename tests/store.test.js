import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, DEMO_OTP } from '../mock-server/store.js';
import { RULES } from '../core/offers.js';
import { SAFETY } from '../core/safety.js';

const DAY = Date.UTC(2026, 10, 16, 10, 0); // 15:00 in Pakistan
const NIGHT = Date.UTC(2026, 10, 16, 17, 0); // 22:00 in Pakistan

function setup(start = DAY) {
  let t = start;
  const jobs = [];
  const clock = { now: () => t, tick: (ms) => { t += ms; } };
  const store = createStore({ now: clock.now, random: () => 0.5, schedule: (fn) => jobs.push(fn), simStepKm: 1 });
  const runJobs = () => { while (jobs.length) jobs.shift()(); };
  return { store, clock, runJobs };
}
const code = (c) => (e) => e.code === c;

/** Drive the simulation until the driver reaches the pickup. */
function driveToPickup(store, tripId, userId) {
  for (let i = 0; i < 30 && !store.snapshot(userId).trip.canArrive; i++) store.tick();
}

function matchedTrip(store, { vehicle = 'car', driver = 'd2' } = {}) {
  const req = store.requestRide('r1', { pickupId: 'liberty', dropoffId: 'modeltown', vehicle });
  const o = store.offer(driver, req.id, req.fare + 40);
  return { req, trip: store.choose('r1', req.id, o.id) };
}

test('full flow: request -> offers -> choose -> drive -> PIN -> complete -> rate', () => {
  const { store } = setup();
  const req = store.requestRide('r1', { pickupId: 'liberty', dropoffId: 'modeltown' });
  assert.equal(store.snapshot('d1').driver.requests.length, 1, 'nearby car driver sees it');
  assert.equal(store.snapshot('d4').driver.requests.length, 0, 'bike driver does not see a car request');
  assert.match(store.snapshot('d1').notifications.at(-1).text, /New car request/);

  store.offer('d1', req.id, req.fare);
  const counter = store.offer('d2', req.id, req.fare + 60);
  const snap = store.snapshot('r1');
  assert.deepEqual(snap.request.offers.map((o) => o.kind), ['accept', 'counter']);
  assert.match(snap.notifications.at(-1).text, /Fatima offered/);

  const trip = store.choose('r1', req.id, counter.id);
  assert.equal(store.snapshot('r1').trip.pin, '5500');
  assert.equal(store.snapshot('d2').trip.pin, undefined, 'driver never sees the PIN');
  assert.match(store.snapshot('d1').notifications.at(-1).text, /chose another driver/);

  assert.throws(() => store.tripAction('d2', trip.id, 'arrive'), code('not_at_pickup'), 'cannot fake "arrived"');
  driveToPickup(store, trip.id, 'd2');
  store.tripAction('d2', trip.id, 'arrive');
  assert.throws(() => store.tripAction('d2', trip.id, 'start', { pin: '1111' }), code('wrong_pin'));
  store.tripAction('d2', trip.id, 'start', { pin: '5500' });
  for (let i = 0; i < 10; i++) store.tick();
  store.tripAction('d2', trip.id, 'complete');
  const e = store.snapshot('d2').driver.earnings;
  assert.equal(e.todayCash, req.fare + 60);
  assert.equal(e.todayTrips, 1);

  store.rate('r1', trip.id, 5, ['Safe driving']);
  store.rate('d2', trip.id, 5, ['Polite']);
  assert.equal(store.snapshot('r1').trip, null, 'rated trip leaves the home screen');
  assert.equal(store.snapshot('r1').history[0].fare, req.fare + 60);
});

test('sign-up: phone, code, name, verification by the provider', () => {
  const { store, runJobs } = setup();
  assert.throws(() => store.startPhone('12345'), code('bad_phone'));
  assert.equal(store.startPhone('0333 1234567').phone, '+923331234567');
  assert.throws(() => store.verifyCode('03331234567', '000000', 'rider'), code('wrong_code'));
  const { userId, isNew } = store.verifyCode('03331234567', DEMO_OTP, 'rider');
  assert.equal(isNew, true);
  assert.equal(store.verifyCode('+923331234567', DEMO_OTP, 'rider').userId, userId, 'same phone signs back in');
  store.setProfile(userId, { name: 'Rabia' });
  assert.equal(store.snapshot(userId).eligibility.rider.reason, 'not_verified');
  assert.throws(() => store.requestRide(userId, { pickupId: 'liberty', dropoffId: 'modeltown' }), code('not_verified'));
  store.startVerification(userId);
  assert.equal(store.snapshot(userId).eligibility.rider.reason, 'verification_pending');
  runJobs(); // the provider answers
  assert.equal(store.snapshot(userId).eligibility.rider.ok, true);
});

test('provider "not eligible" result blocks the account', () => {
  const { store } = setup();
  const { userId } = store.verifyCode('03339999999', DEMO_OTP, 'rider');
  store.startVerification(userId);
  store.providerResult(userId, { eligible: false });
  assert.equal(store.snapshot(userId).eligibility.rider.reason, 'not_eligible');
});

test('driver application -> admin approval -> online', () => {
  const { store, runJobs } = setup();
  const { userId } = store.verifyCode('03451234567', DEMO_OTP, 'driver');
  store.setProfile(userId, { name: 'Nida' });
  store.startVerification(userId); runJobs();
  assert.equal(store.snapshot(userId).eligibility.driver.reason, 'driver_not_applied');
  assert.throws(() => store.applyDriver(userId, { vehicleType: 'car', vehicle: 'Alto', colour: 'Blue', plate: 'LEX-1', docs: {}, conductAccepted: true }), code('missing_docs'));
  assert.throws(() => store.applyDriver(userId, { vehicleType: 'car', vehicle: 'Alto', colour: 'Blue', plate: 'LEX-1', docs: { licence: 1, registration: 1, vehiclePhoto: 1 } }), code('conduct_required'));
  store.applyDriver(userId, { vehicleType: 'car', vehicle: 'Alto', colour: 'Blue', plate: 'lex-77', docs: { licence: 1, registration: 1, vehiclePhoto: 1 }, conductAccepted: true });
  assert.throws(() => store.setOnline(userId, true), code('driver_documents_pending'));
  assert.equal(store.adminState().pendingDrivers.some((d) => d.id === userId), true);
  store.adminAction({ type: 'driver', id: userId, decision: 'approve' });
  store.setOnline(userId, true);
  assert.equal(store.snapshot(userId).driver.online, true);
  assert.equal(store.snapshot(userId).me.driver.plate, 'LEX-77');
});

test('bike requests go to bike drivers only', () => {
  const { store } = setup();
  const req = store.requestRide('r1', { pickupId: 'liberty', dropoffId: 'modeltown', vehicle: 'bike' });
  assert.ok(req.fare < store.snapshot('r1').request.suggestedFare + 1 && req.vehicle === 'bike');
  assert.equal(store.snapshot('d4').driver.requests.length, 1);
  assert.equal(store.snapshot('d1').driver.requests.length, 0);
  assert.throws(() => store.offer('d1', req.id), code('wrong_vehicle'));
});

test('one open request per rider; driver on a trip cannot offer or go offline', () => {
  const { store } = setup();
  const { trip } = matchedTrip(store);
  assert.throws(() => store.requestRide('r1', { pickupId: 'liberty', dropoffId: 'dha5' }), code('on_trip'));
  assert.throws(() => store.setOnline('d2', false), code('on_trip'));
  assert.ok(trip);
});

test('offers expire after their time limit', () => {
  const { store, clock } = setup();
  const req = store.requestRide('r1', { pickupId: 'liberty', dropoffId: 'modeltown' });
  const o = store.offer('d1', req.id);
  clock.tick(RULES.offerTtlMs + 1);
  assert.equal(store.snapshot('r1').request.offers[0].status, 'expired');
  assert.throws(() => store.choose('r1', req.id, o.id), code('offer_closed'));
});

test('chat hides phone numbers and closes 30 min after the trip', () => {
  const { store, clock } = setup();
  const { trip } = matchedTrip(store);
  const m = store.sendMessage('d2', trip.id, 'My number is 0300 1234567, call me');
  assert.equal(m.masked, true);
  assert.doesNotMatch(m.text, /1234567/);
  store.sendMessage('r1', trip.id, 'I am at the pickup point');
  assert.equal(store.snapshot('r1').trip.chat.messages.length, 2);
  store.tripAction('r1', trip.id, 'cancel', { reason: 'changed_plans' });
  store.sendMessage('r1', trip.id, 'sorry!');
  clock.tick(SAFETY.chatAfterTripMs);
  assert.throws(() => store.sendMessage('d2', trip.id, 'why did you cancel?'), code('chat_closed'));
});

test('cancel reasons count against the right person', () => {
  const { store } = setup();
  const before = store.snapshot('d2').me.reliability;
  const { trip } = matchedTrip(store);
  assert.throws(() => store.tripAction('r1', trip.id, 'cancel'), code('reason_required'));
  store.tripAction('r1', trip.id, 'cancel', { reason: 'asked_more_money' });
  assert.ok(store.snapshot('d2').me.reliability < before, 'driver reliability drops');
  assert.match(store.snapshot('d2').notifications.at(-1).text, /asked for more money/);
  assert.equal(store.snapshot('r1').me.stats.riderCancels, 2);
});

test('no-show: driver can cancel without penalty only after waiting 5 min', () => {
  const { store, clock } = setup();
  const { trip } = matchedTrip(store);
  driveToPickup(store, trip.id, 'd2');
  store.tripAction('d2', trip.id, 'arrive');
  const rel = store.snapshot('d2').me.reliability;
  assert.throws(() => store.tripAction('d2', trip.id, 'cancel', { reason: 'rider_no_show' }), code('wait_more'));
  clock.tick(RULES.freeWaitMs);
  store.tripAction('d2', trip.id, 'cancel', { reason: 'rider_no_show' });
  assert.equal(store.snapshot('d2').me.reliability, rel);
});

test('night trips are shared automatically with trusted contacts', () => {
  const { store } = setup(NIGHT);
  const { trip } = matchedTrip(store);
  const snap = store.snapshot('r1');
  assert.deepEqual(snap.trip.sharedWith, ['Ammi']);
  assert.ok(store.outbox().some((m) => m.to === 'Ammi' && /Follow live/.test(m.text)));
  assert.equal(store.trackView(snap.trip.shareLink.split('/').pop()).driver.name, 'Fatima');
  assert.equal(store.trackView(snap.trip.shareLink.split('/').pop()).pin, undefined);
  assert.ok(trip);
});

test('daytime trips are not auto-shared, but can be shared by hand', () => {
  const { store } = setup(DAY);
  const { trip } = matchedTrip(store);
  assert.deepEqual(store.snapshot('r1').trip.sharedWith, []);
  store.share('r1', trip.id);
  assert.deepEqual(store.snapshot('r1').trip.sharedWith, ['Ammi']);
  assert.throws(() => store.share('d2', trip.id), code('not_allowed'));
});

test('route watch: detour -> "Are you OK?" -> no answer -> alert to contacts and safety team', () => {
  const { store, clock } = setup();
  const { trip } = matchedTrip(store);
  driveToPickup(store, trip.id, 'd2');
  store.tripAction('d2', trip.id, 'arrive');
  store.tripAction('d2', trip.id, 'start', { pin: '5500' });
  store.adminAction({ type: 'demo_detour', id: trip.id });
  for (let i = 0; i < 6; i++) store.tick();
  const check = store.snapshot('r1').trip.safetyCheck;
  assert.equal(check.kind, 'off_route');
  assert.equal(check.status, 'waiting');
  assert.equal(store.snapshot('d2').trip.safetyCheck, null, 'driver does not see the check');
  clock.tick(SAFETY.checkAnswerMs);
  store.tick();
  assert.equal(store.snapshot('r1').trip.safetyCheck.status, 'escalated');
  assert.ok(store.adminState().alerts.some((a) => a.kind === 'no_answer'));
  assert.ok(store.outbox().some((m) => /did not answer a safety check/.test(m.text)));
});

test('answering "I\'m OK" clears the check', () => {
  const { store } = setup();
  const { trip } = matchedTrip(store);
  driveToPickup(store, trip.id, 'd2');
  store.tripAction('d2', trip.id, 'arrive');
  store.tripAction('d2', trip.id, 'start', { pin: '5500' });
  store.adminAction({ type: 'demo_stop', id: trip.id });
  store.tick();
  assert.equal(store.snapshot('r1').trip.safetyCheck.kind, 'long_stop');
  store.answerSafetyCheck('r1', trip.id, 'ok');
  assert.equal(store.snapshot('r1').trip.safetyCheck.status, 'ok');
});

test('serious report: pair blocked, other account paused, reporter sees case status', () => {
  const { store } = setup();
  const { trip } = matchedTrip(store);
  store.tripAction('r1', trip.id, 'cancel', { reason: 'felt_unsafe' });
  const c = store.report('r1', { tripId: trip.id, kind: 'harassment', text: 'He asked for my number 03001234567' });
  assert.equal(c.severity, 'serious');
  assert.doesNotMatch(c.text, /1234567/);
  assert.equal(store.snapshot('d2').eligibility.driver.reason, 'suspended');
  assert.equal(store.snapshot('d2').driver.online, false);
  assert.equal(store.isBlocked('r1', 'd2'), true);
  assert.equal(store.snapshot('r1').cases[0].status, 'received');
  assert.equal(store.snapshot('d2').cases.length, 0, 'the reported person does not see the case');
  store.adminAction({ type: 'case', id: c.id, decision: 'reviewing' });
  store.adminAction({ type: 'case', id: c.id, decision: 'ban' });
  assert.equal(store.snapshot('r1').cases[0].status, 'resolved');
  assert.match(store.snapshot('r1').notifications.at(-1).text, /removed/);
});

test('blocked drivers never see that rider again', () => {
  const { store } = setup();
  store.block('r1', 'd1');
  store.requestRide('r1', { pickupId: 'liberty', dropoffId: 'modeltown' });
  assert.equal(store.snapshot('d1').driver.requests.length, 0);
  assert.equal(store.snapshot('d2').driver.requests.length, 1);
});

test('SOS alerts the safety team and trusted contacts', () => {
  const { store } = setup();
  const { trip } = matchedTrip(store);
  store.sos('r1', trip.id);
  assert.equal(store.adminState().alerts[0].kind, 'sos');
  assert.ok(store.outbox().some((m) => /SOS from Ayesha/.test(m.text)));
  assert.equal(store.snapshot('r1').trip.alertActive, true);
  store.adminAction({ type: 'alert', id: store.adminState().alerts[0].id, decision: 'ack' });
  assert.match(store.snapshot('r1').notifications.at(-1).text, /safety team/);
});

test('trusted contacts: up to 5, valid numbers, masked in the app', () => {
  const { store } = setup();
  assert.throws(() => store.addContact('r1', { name: 'X', phone: '123' }), code('bad_contact'));
  store.addContact('r1', { name: 'Sara', phone: '03211234567' });
  assert.throws(() => store.addContact('r1', { name: 'Sara again', phone: '+923211234567' }), code('duplicate'));
  for (const n of [2, 3, 4]) store.addContact('r1', { name: `C${n}`, phone: `0300000000${n}` });
  assert.throws(() => store.addContact('r1', { name: 'C6', phone: '03000000006' }), code('too_many'));
  assert.equal(store.snapshot('r1').me.trustedContacts[1].phone, '•••• •••567');
  store.removeContact('r1', 1);
  assert.equal(store.snapshot('r1').me.trustedContacts.length, 4);
});

test('driver "online until" takes her offline automatically', () => {
  const { store, clock } = setup();
  store.updateSettings('d1', { driverPrefs: { onlineUntil: DAY + 60_000, maxPickupKm: 3 } });
  assert.throws(() => store.updateSettings('d1', { driverPrefs: { maxPickupKm: 9 } }), code('bad_setting'));
  clock.tick(60_000);
  assert.equal(store.snapshot('d1').driver.online, false);
  assert.match(store.snapshot('d1').notifications.at(-1).text, /offline/);
});

test('account deletion removes personal data but keeps safety records', () => {
  const { store } = setup();
  const { trip } = matchedTrip(store);
  assert.throws(() => store.deleteAccount('r1'), code('on_trip'));
  store.tripAction('r1', trip.id, 'cancel', { reason: 'changed_plans' });
  store.report('r1', { tripId: trip.id, kind: 'rude' });
  store.deleteAccount('r1');
  assert.throws(() => store.snapshot('r1'), code('unknown_user'));
  assert.equal(store.adminState().cases.length, 1, 'case log kept');
  assert.equal(store.adminState().users.some((u) => u.id === 'r1'), false);
});

test('a bicycle driver applies without a plate, licence or registration', () => {
  const { store, runJobs } = setup();
  const { userId } = store.verifyCode('03451234999', DEMO_OTP, 'driver');
  store.setProfile(userId, { name: 'Saba' });
  store.startVerification(userId); runJobs();
  store.applyDriver(userId, { vehicleType: 'bicycle', vehicle: 'Sohrab', colour: 'Green', plate: '', docs: { vehiclePhoto: 1 }, conductAccepted: true });
  const d = store.snapshot(userId).me.driver;
  assert.equal(d.vehicleType, 'bicycle');
  assert.equal(d.plate, '');
  assert.throws(() => store.applyDriver(userId, { vehicleType: 'scooty', vehicle: 'Scooty', colour: 'Pink', plate: '', docs: { vehiclePhoto: 1 }, conductAccepted: true }));
  assert.throws(() => store.applyDriver(userId, { vehicleType: 'plane', vehicle: 'x', colour: 'x', plate: 'LEX-1', docs: {}, conductAccepted: true }));
});

test('scooty and premium requests reach only drivers with that vehicle', () => {
  for (const [vehicle, driver] of [['scooty', 'd5'], ['premium', 'd7']]) {
    const { trip } = matchedTrip(createStore(), { vehicle, driver });
    assert.equal(trip.vehicle, vehicle);
  }
});

test('one account can switch between riding and driving', () => {
  const { store } = setup();
  // A rider switches to driving: she has to apply first, then can switch back.
  store.switchRole('r1', 'driver');
  assert.equal(store.snapshot('r1').me.role, 'driver');
  assert.equal(store.snapshot('r1').me.driver.documentsStatus, 'none');
  store.switchRole('r1', 'rider');
  assert.equal(store.snapshot('r1').me.role, 'rider');
  // An approved driver can ride, then drive again with her approval kept.
  store.setOnline('d6', false); // demo drivers start online
  store.switchRole('d6', 'rider');
  store.switchRole('d6', 'driver');
  assert.equal(store.snapshot('d6').me.driver.documentsStatus, 'approved');
  assert.throws(() => store.switchRole('r1', 'pilot'), code('bad_role'));
  // Not while a ride request is open.
  store.requestRide('r1', { pickupId: 'liberty', dropoffId: 'modeltown' });
  assert.throws(() => store.switchRole('r1', 'driver'), code('already_requesting'));
});

test('an online driver must go offline before switching to riding', () => {
  const { store } = setup();
  store.setOnline('d1', true);
  assert.throws(() => store.switchRole('d1', 'rider'), code('online'));
  store.setOnline('d1', false);
  store.switchRole('d1', 'rider');
  assert.equal(store.snapshot('d1').me.role, 'rider');
});
