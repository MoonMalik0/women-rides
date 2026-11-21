import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../mock-server/store.js';

const T0 = Date.UTC(2026, 10, 17, 9, 0); // daytime in Lahore
const settle = () => new Promise((r) => setImmediate(r));

function runFor(store, clock, seconds, keepSeen = []) {
  for (let i = 0; i < seconds; i++) {
    clock.t += 1000;
    for (const id of keepSeen) store.snapshot(id); // a person is looking at the app
    store.tick();
  }
}

test('robots: demo drivers answer a real rider and drive the whole trip', async () => {
  const clock = { t: T0 };
  const store = createStore({ now: () => clock.t, random: () => 0.3, schedule: () => {}, bots: true });
  store.snapshot('r1');
  const req = store.requestRide('r1', { pickup: 'modeltown', dropoff: 'liberty', vehicle: 'car' });
  runFor(store, clock, 12, ['r1']);
  const offers = store.snapshot('r1').request.offers.filter((o) => o.status === 'pending');
  assert.ok(offers.length >= 1, 'a robot driver made an offer');
  const trip = store.choose('r1', req.id, offers[0].id);
  runFor(store, clock, 120, ['r1']);
  const seen = store.snapshot('r1').trip;
  assert.ok(['in_progress', 'completed'].includes(seen.status), `trip moved on (got ${seen.status})`);
  store.sendMessage('r1', trip.id, 'Hello');
  runFor(store, clock, 5, ['r1']);
  assert.ok(store.snapshot('r1').trip.chat.messages.length >= 2, 'robot replied in chat');
  runFor(store, clock, 200, ['r1']);
  assert.equal(store.snapshot('r1').trip.status, 'completed');
});

test('robots: a robot rider asks a real driver, chooses her, and shares the PIN', async () => {
  const clock = { t: T0 };
  const store = createStore({ now: () => clock.t, random: () => 0.3, schedule: () => {}, bots: true });
  store.snapshot('d1'); // Sana is used by a real person
  runFor(store, clock, 12, ['d1']);
  await settle();
  const req = store.snapshot('d1').driver.requests[0] ?? null;
  assert.ok(req, 'a robot rider sent a request near the driver');
  store.offer('d1', req.id);
  runFor(store, clock, 6, ['d1']);
  await settle();
  const trip = store.snapshot('d1').trip;
  assert.equal(trip?.status, 'driver_on_way', 'robot rider chose the real driver');
  store.adminAction({ type: 'demo_teleport', id: trip.id });
  store.tripAction('d1', trip.id, 'arrive');
  runFor(store, clock, 5, ['d1']);
  const msgs = store.snapshot('d1').trip.chat.messages;
  const pin = msgs.map((m) => m.text.match(/PIN is (\d{4})/)?.[1]).find(Boolean);
  assert.ok(pin, 'robot rider sent her PIN in chat');
  store.tripAction('d1', trip.id, 'start', { pin });
  assert.equal(store.snapshot('d1').trip.status, 'in_progress');
});

test('robots leave people alone and can be switched off', () => {
  const clock = { t: T0 };
  const store = createStore({ now: () => clock.t, random: () => 0.3, schedule: () => {}, bots: true });
  store.adminAction({ type: 'demo_bots', decision: 'off' });
  assert.equal(store.adminState().demoBots, false);
  store.requestRide('r1', { pickup: 'modeltown', dropoff: 'liberty' });
  runFor(store, clock, 20, ['r1']);
  assert.equal(store.snapshot('r1').request.offers.length, 0);
});
