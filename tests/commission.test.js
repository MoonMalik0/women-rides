// Captain wallet (inDrive-style): top up by EasyPaisa, founder confirms, commission taken
// per ride, no new rides below the minimum balance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../mock-server/store.js';
import { commissionOn, cleanPercent, cleanAmount, cleanTid } from '../core/commission.js';

test('helpers', () => {
  assert.equal(commissionOn(333, 7), 23);
  assert.equal(cleanPercent(25), null);
  assert.equal(cleanPercent('6.25'), 6.3);
  assert.equal(cleanAmount('1,000'), 1000);
  assert.equal(cleanAmount(50), null);
  assert.equal(cleanTid('TID: 390 1234 5678'), '39012345678');
  assert.equal(cleanTid('123'), null);
});

function setup() {
  let t = Date.parse('2026-12-02T10:00:00+05:00');
  const store = createStore({ now: () => t, schedule: () => {} });
  return { store, tick: (ms) => { t += ms; } };
}
function ride(store, fare = 300) {
  const r = store.requestRide('r1', { pickupId: 'modeltown', dropoffId: 'liberty', fare });
  const o = store.offer('d1', r.id, r.fare);
  const trip = store.choose('r1', r.id, o.id);
  store.adminAction({ type: 'demo_teleport', id: trip.id });
  store.tripAction('d1', trip.id, 'arrive');
  store.tripAction('d1', trip.id, 'start', { pin: trip.pin });
  store.adminAction({ type: 'demo_teleport', id: trip.id });
  store.tripAction('d1', trip.id, 'complete');
  store.rate('r1', trip.id, 5, []);
  store.rate('d1', trip.id, 5, []);
  return trip.id;
}

test('0% during the pilot: no balance needed, nothing taken', () => {
  const { store } = setup();
  ride(store);
  const w = store.snapshot('d1').me.wallet;
  assert.equal(w.balance, 0);
  assert.equal(w.blocked, null);
});

test('commission on: top up, confirm, rides take commission, low balance blocks new rides', () => {
  const { store } = setup();
  assert.throws(() => store.adminAction({ type: 'commission_settings', percent: 7 }), /EasyPaisa number/);
  store.adminAction({ type: 'commission_settings', percent: 10, minBalance: 50, collectNumber: '0300 7654321' });
  // No balance: can't take a ride.
  const r = store.requestRide('r1', { pickupId: 'modeltown', dropoffId: 'liberty', fare: 300 });
  assert.throws(() => store.offer('d1', r.id, r.fare), /Top up at least PKR 50/);
  store.cancel('r1', r.id);
  // Top up: waits for the founder.
  const tp = store.requestTopup('d1', { amount: 200, tid: '39012345678' });
  assert.equal(tp.status, 'pending');
  assert.throws(() => store.requestTopup('d4', { amount: 200, tid: '39012345678' }), /already used/);
  assert.equal(store.adminState().wallet.pending.length, 1);
  store.adminAction({ type: 'topup', id: tp.id, decision: 'confirm' });
  assert.equal(store.snapshot('d1').me.wallet.balance, 200);
  // Ride: 10% of 300 = 30 taken.
  ride(store, 300);
  let w = store.snapshot('d1').me.wallet;
  assert.equal(w.balance, 170);
  assert.equal(w.ledger[0].kind, 'commission');
  // Rate change applies to later rides only.
  store.adminAction({ type: 'commission_settings', percent: 20, minBalance: 150, collectNumber: '03007654321' });
  ride(store, 400); // 20% of 400 = 80 -> 90 left, below 150
  w = store.snapshot('d1').me.wallet;
  assert.equal(w.balance, 90);
  assert.match(w.blocked, /Top up at least PKR 60/);
  assert.ok(store.snapshot('d1').notifications.some((n) => /Top up to keep receiving rides/.test(n.text)));
  // Founder adds credit by hand; logged.
  store.adminAction({ type: 'wallet_adjust', id: 'd1', amount: 100, note: 'welcome credit' });
  assert.equal(store.snapshot('d1').me.wallet.blocked, null);
  assert.equal(store.adminState().audit[0].type, 'wallet_adjust');
});

test('a top-up that never arrived is rejected; its TID can be retried', () => {
  const { store } = setup();
  store.adminAction({ type: 'commission_settings', percent: 5, collectNumber: '03007654321' });
  const tp = store.requestTopup('d1', { amount: 500, tid: '11112222333' });
  store.adminAction({ type: 'topup', id: tp.id, decision: 'reject', note: 'No payment with this TID' });
  assert.equal(store.snapshot('d1').me.wallet.balance, 0);
  assert.ok(store.snapshot('d1').notifications.some((n) => /was not found/.test(n.text)));
  assert.equal(store.requestTopup('d1', { amount: 500, tid: '11112222333' }).status, 'pending');
});

import { parseEasypaisaSms } from '../core/commission.js';
import { createApi } from '../mock-server/routes.js';

test('reads EasyPaisa "money received" SMS in different wordings', () => {
  const samples = [
    ['You have received Rs. 500.00 from SANA BIBI 03011112222 in your Easypaisa account. Trx ID 39012345678. Balance Rs. 1,240.50', 500, '39012345678'],
    ['Dear Customer, Rs 1,000 received from 0301-1112222. TID: 41234567890. easypaisa', 1000, '41234567890'],
    ['easypaisa: PKR 200.00 credited to your account from Fatima. Transaction ID 39011112222', 200, '39011112222'],
  ];
  for (const [text, amount, tid] of samples) assert.deepEqual(parseEasypaisaSms(text), { amount, tid }, text);
  // Money going out, other banks, or no ID: ignored.
  assert.equal(parseEasypaisaSms('You have sent Rs 500 to 03001234567 via Easypaisa. Trx ID 39012345678'), null);
  assert.equal(parseEasypaisaSms('JazzCash: Rs 500 received. TID 39012345678'), null);
  assert.equal(parseEasypaisaSms('Easypaisa: you received Rs 500'), null);
});

test('SMS matches a top-up automatically (either order); wrong amount waits for the founder', async () => {
  const { store } = setup();
  store.adminAction({ type: 'commission_settings', percent: 5, collectNumber: '03007654321' });
  // Captain first, then SMS.
  store.requestTopup('d1', { amount: 500, tid: '39012345678' });
  const r1 = store.smsReceipt({ text: 'You have received Rs. 500.00 from SANA 03011112222 in your Easypaisa account. Trx ID 39012345678.', from: 'easypaisa' });
  assert.equal(r1.status, 'matched');
  assert.equal(store.snapshot('d1').me.wallet.balance, 500);
  assert.equal(store.adminState().wallet.receipts[0].status, 'matched');
  // SMS first, then Captain.
  store.smsReceipt({ text: 'Rs 1,000 received from 0301-4445555. TID: 41234567890. easypaisa' });
  const tp = store.requestTopup('d2', { amount: 1000, tid: '41234567890' });
  assert.equal(tp.status, 'confirmed');
  assert.equal(store.snapshot('d2').me.wallet.balance, 1000);
  // Amount doesn't match: stays pending with a note for the founder.
  store.smsReceipt({ text: 'Rs 100 received. Trx ID 55555555555 easypaisa' });
  const bad = store.requestTopup('d4', { amount: 1000, tid: '55555555555' });
  assert.equal(bad.status, 'pending');
  assert.equal(store.adminState().wallet.pending[0].smsAmount, 100);
  // Same SMS twice is ignored; unreadable SMS kept for checking.
  assert.equal(store.smsReceipt({ text: 'Rs 1,000 received from 0301-4445555. TID: 41234567890. easypaisa' }).duplicate, true);
  assert.equal(store.smsReceipt({ text: 'Easypaisa offer: get 10% cashback!' }).status, 'unreadable');
  // The relay needs its key.
  const api = createApi({ store, maps: {}, relayKey: 'k-123' });
  const call = (key) => api.handle({ method: 'POST', pathname: '/api/payments/ping', query: new URLSearchParams(), body: {}, relayKey: key });
  assert.equal((await call('wrong')).status, 401);
  assert.equal((await call('k-123')).status, 200);
});
