import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RULES, RideError, suggestFare, minRiderFare, maxCounterFare, checkEligibility,
  createRequest, raiseFare, cancelRequest, expireStale, makeOffer, withdrawOffer,
  rankOffers, chooseOffer, advanceTrip, rateTrip, updateAverage, visibleRequests, makePin, reliability,
} from '../core/offers.js';
import { haversineKm, etaMinutes } from '../core/geo.js';
import { placeById } from '../core/places.js';

const T0 = 1_700_000_000_000;
const verified = { status: 'approved', eligible: true };
const rider = { id: 'r1', name: 'Ayesha', verification: verified, blocked: [] };
const driver = (id, extra = {}) => ({
  id, name: id, rating: 4.8, trips: 10, verification: verified,
  driver: { documentsStatus: 'approved', vehicleType: 'car', vehicle: 'Suzuki Alto' }, blocked: [], ...extra,
});
const liberty = placeById('liberty');
const modelTown = placeById('modeltown');
const nearLiberty = { lat: 31.512, lng: 74.345 };

const code = (c) => (err) => err instanceof RideError && err.code === c;
const newReq = (fare) => createRequest({ id: 'q1', rider, pickup: liberty, dropoff: modelTown, fare, now: T0 });

// ---- geo / fares
test('distance and eta are sensible', () => {
  const km = haversineKm(liberty, modelTown);
  assert.ok(km > 3 && km < 5, `got ${km}`);
  assert.equal(etaMinutes(0), 1);
  assert.equal(etaMinutes(22), 60);
});

test('fare suggestion is rounded and has a floor', () => {
  assert.equal(suggestFare(0), RULES.minimumFare);
  assert.equal(suggestFare(10) % 10, 0);
  assert.equal(suggestFare(10), 520);
  assert.ok(minRiderFare(520) < 520);
  assert.equal(maxCounterFare(520), 1040);
});

// ---- eligibility: only verification results count
test('self-declared gender is ignored; only provider verification counts', () => {
  assert.equal(checkEligibility({ id: 'x', gender: 'female' }, 'rider').reason, 'not_verified');
  assert.equal(checkEligibility({ id: 'x', verification: { status: 'approved', eligible: false } }, 'rider').reason, 'not_eligible');
  assert.equal(checkEligibility({ id: 'x', verification: { status: 'pending', eligible: true } }, 'rider').reason, 'verification_pending');
  assert.equal(checkEligibility({ id: 'x', verification: { status: 'rejected' } }, 'rider').reason, 'not_eligible');
  assert.ok(checkEligibility(rider, 'rider').ok);
  assert.equal(checkEligibility(rider, 'driver').reason, 'driver_not_applied');
  assert.ok(checkEligibility(driver('d1'), 'driver').ok);
  assert.equal(checkEligibility(driver('d1', { suspended: true }), 'driver').reason, 'suspended');
});

test('unverified rider cannot create a request', () => {
  assert.throws(() => createRequest({ id: 'q', rider: { id: 'u' }, pickup: liberty, dropoff: modelTown, now: T0 }), code('not_verified'));
});

// ---- requests
test('request uses suggested fare by default and rejects too-low offers', () => {
  const r = newReq();
  assert.equal(r.status, 'open');
  assert.equal(r.fare, r.suggestedFare);
  assert.equal(r.expiresAt, T0 + RULES.requestTtlMs);
  assert.throws(() => newReq(10), code('fare_too_low'));
  assert.throws(() => createRequest({ id: 'q', rider, pickup: liberty, dropoff: liberty, now: T0 }), code('too_short'));
});

test('rider can raise but not lower the fare; cheaper offers are superseded', () => {
  let r = newReq(300);
  ({ request: r } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, price: 300, now: T0 }));
  ({ request: r } = makeOffer(r, { id: 'o2', driver: driver('d2'), driverLocation: nearLiberty, price: 400, now: T0 }));
  assert.throws(() => raiseFare(r, { riderId: 'r1', fare: 290, now: T0 }), code('fare_not_higher'));
  assert.throws(() => raiseFare(r, { riderId: 'someone', fare: 350, now: T0 }), code('not_owner'));
  r = raiseFare(r, { riderId: 'r1', fare: 350, now: T0 + 1000 });
  assert.equal(r.fare, 350);
  assert.equal(r.offers.find((o) => o.id === 'o1').status, 'superseded');
  assert.equal(r.offers.find((o) => o.id === 'o2').status, 'pending');
});

test('requests and offers expire', () => {
  let r = newReq();
  ({ request: r } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, now: T0 }));
  const later = expireStale(r, T0 + RULES.offerTtlMs);
  assert.equal(later.offers[0].status, 'expired');
  assert.equal(later.status, 'open');
  const muchLater = expireStale(r, T0 + RULES.requestTtlMs);
  assert.equal(muchLater.status, 'expired');
  assert.equal(expireStale(r, T0 + 1), r, 'unchanged object when nothing expired');
  assert.throws(() => makeOffer(r, { id: 'o9', driver: driver('d9'), driverLocation: nearLiberty, now: T0 + RULES.requestTtlMs }), code('request_expired'));
});

test('cancel closes pending offers', () => {
  let r = newReq();
  ({ request: r } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, now: T0 }));
  r = cancelRequest(r, { riderId: 'r1', now: T0 });
  assert.equal(r.status, 'cancelled');
  assert.equal(r.offers[0].status, 'closed');
  assert.throws(() => cancelRequest(r, { riderId: 'r1', now: T0 }), code('request_closed'));
});

// ---- offers
test('accept vs counter offers, with limits', () => {
  const r = newReq();
  const { offer: a } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, now: T0 });
  assert.equal(a.kind, 'accept');
  assert.equal(a.price, r.fare);
  const { offer: c } = makeOffer(r, { id: 'o2', driver: driver('d2'), driverLocation: nearLiberty, price: r.fare + 50, now: T0 });
  assert.equal(c.kind, 'counter');
  assert.throws(() => makeOffer(r, { id: 'o3', driver: driver('d3'), driverLocation: nearLiberty, price: r.fare - 10, now: T0 }), code('below_rider_fare'));
  assert.throws(() => makeOffer(r, { id: 'o4', driver: driver('d4'), driverLocation: nearLiberty, price: r.suggestedFare * 3, now: T0 }), code('counter_too_high'));
});

test('only verified drivers with approved documents may offer', () => {
  const r = newReq();
  const noDocs = { ...driver('d1'), driver: { documentsStatus: 'pending' } };
  assert.throws(() => makeOffer(r, { id: 'o', driver: noDocs, driverLocation: nearLiberty, now: T0 }), code('driver_documents_pending'));
  assert.throws(() => makeOffer(r, { id: 'o', driver: { ...driver('d2'), verification: { status: 'approved', eligible: false } }, driverLocation: nearLiberty, now: T0 }), code('not_eligible'));
});

test('far-away drivers, blocked pairs and own requests are refused', () => {
  const r = newReq();
  assert.throws(() => makeOffer(r, { id: 'o', driver: driver('d1'), driverLocation: placeById('airport'), now: T0 }), code('too_far'));
  const blockingRider = { ...rider, blocked: ['d1'] };
  assert.throws(() => makeOffer(r, { id: 'o', driver: driver('d1'), rider: blockingRider, driverLocation: nearLiberty, now: T0 }), code('blocked'));
  assert.throws(() => makeOffer(r, { id: 'o', driver: driver('d2', { blocked: ['r1'] }), rider, driverLocation: nearLiberty, now: T0 }), code('blocked'));
  const selfDriver = driver('r1');
  assert.throws(() => makeOffer(r, { id: 'o', driver: selfDriver, driverLocation: nearLiberty, now: T0 }), code('own_request'));
});

test('a new offer from the same driver replaces her old one', () => {
  let r = newReq();
  ({ request: r } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, price: r.fare + 100, now: T0 }));
  ({ request: r } = makeOffer(r, { id: 'o2', driver: driver('d1'), driverLocation: nearLiberty, price: r.fare + 50, now: T0 + 5 }));
  assert.deepEqual(r.offers.map((o) => o.status), ['replaced', 'pending']);
  r = withdrawOffer(r, { driverId: 'd1', offerId: 'o2' });
  assert.equal(r.offers[1].status, 'withdrawn');
  assert.throws(() => withdrawOffer(r, { driverId: 'd2', offerId: 'o1' }), code('offer_not_found'));
});

test('ranking by price, eta, rating and best; expired offers hidden', () => {
  const offers = [
    { id: 'cheap-far', price: 300, etaMin: 12, rating: 4.9, status: 'pending', expiresAt: T0 + 60_000 },
    { id: 'pricey-near', price: 420, etaMin: 2, rating: 4.7, status: 'pending', expiresAt: T0 + 60_000 },
    { id: 'mid', price: 320, etaMin: 4, rating: 4.95, status: 'pending', expiresAt: T0 + 60_000 },
    { id: 'gone', price: 100, etaMin: 1, rating: 5, status: 'pending', expiresAt: T0 - 1 },
    { id: 'old', price: 100, etaMin: 1, rating: 5, status: 'replaced', expiresAt: T0 + 60_000 },
  ];
  const ids = (s) => rankOffers(offers, s, T0).map((o) => o.id);
  assert.deepEqual(ids('price'), ['cheap-far', 'mid', 'pricey-near']);
  assert.deepEqual(ids('eta'), ['pricey-near', 'mid', 'cheap-far']);
  assert.deepEqual(ids('rating'), ['mid', 'cheap-far', 'pricey-near']);
  assert.equal(ids('best')[0], 'mid');
  assert.deepEqual(rankOffers([], 'best', T0), []);
  assert.throws(() => rankOffers(offers, 'nope', T0), code('bad_sort'));
});

// ---- matching
test('choosing an offer matches the request and declines the others', () => {
  let r = newReq();
  ({ request: r } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, now: T0 }));
  ({ request: r } = makeOffer(r, { id: 'o2', driver: driver('d2'), driverLocation: nearLiberty, price: r.fare + 40, now: T0 }));
  const { request, trip } = chooseOffer(r, { riderId: 'r1', offerId: 'o2', now: T0 + 10, tripId: 't1', pin: '4821' });
  assert.equal(request.status, 'matched');
  assert.equal(request.chosenOfferId, 'o2');
  assert.deepEqual(request.offers.map((o) => o.status), ['declined', 'accepted']);
  assert.equal(trip.fare, r.fare + 40);
  assert.equal(trip.driverId, 'd2');
  assert.equal(trip.payment, 'cash');
  assert.throws(() => chooseOffer(request, { riderId: 'r1', offerId: 'o1', now: T0 + 20 }), code('request_closed'));
});

test('cannot choose an expired offer, a busy driver, or someone else’s request', () => {
  let r = newReq();
  ({ request: r } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, now: T0 }));
  assert.throws(() => chooseOffer(r, { riderId: 'r1', offerId: 'o1', now: T0 + RULES.offerTtlMs }), code('offer_closed'));
  assert.throws(() => chooseOffer(r, { riderId: 'r1', offerId: 'o1', now: T0, driverBusy: true }), code('driver_busy'));
  assert.throws(() => chooseOffer(r, { riderId: 'x', offerId: 'o1', now: T0 }), code('not_owner'));
  assert.throws(() => chooseOffer(r, { riderId: 'r1', offerId: 'nope', now: T0 }), code('offer_not_found'));
});

// ---- trip
test('trip flow needs the right PIN and the right person', () => {
  let r = newReq();
  ({ request: r } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, now: T0 }));
  let { trip } = chooseOffer(r, { riderId: 'r1', offerId: 'o1', now: T0, tripId: 't1', pin: '1234' });
  assert.throws(() => advanceTrip(trip, { action: 'arrive', userId: 'r1', driverLocation: liberty, now: T0 }), code('not_allowed'));
  assert.throws(() => advanceTrip(trip, { action: 'start', userId: 'd1', pin: '1234', now: T0 }), code('bad_state'));
  assert.throws(() => advanceTrip(trip, { action: 'arrive', userId: 'd1', driverLocation: nearLiberty, now: T0 }), code('not_at_pickup'));
  trip = advanceTrip(trip, { action: 'arrive', userId: 'd1', driverLocation: liberty, now: T0 });
  assert.throws(() => advanceTrip(trip, { action: 'start', userId: 'd1', pin: '0000', now: T0 }), code('wrong_pin'));
  trip = advanceTrip(trip, { action: 'start', userId: 'd1', pin: '1234', now: T0 });
  assert.equal(trip.status, 'in_progress');
  assert.throws(() => advanceTrip(trip, { action: 'cancel', userId: 'r1', reason: 'changed_plans', now: T0 }), code('bad_state'));
  trip = advanceTrip(trip, { action: 'complete', userId: 'd1', now: T0 + 1 });
  assert.equal(trip.status, 'completed');
  trip = rateTrip(trip, { userId: 'r1', stars: 5 });
  trip = rateTrip(trip, { userId: 'd1', stars: 4 });
  assert.deepEqual(trip.ratings, { byRider: 5, byDriver: 4 });
  assert.throws(() => rateTrip(trip, { userId: 'r1', stars: 3 }), code('already_rated'));
  assert.throws(() => rateTrip({ ...trip, ratings: {} }, { userId: 'r1', stars: 6 }), code('bad_rating'));
});

test('rider can cancel before pickup', () => {
  let r = newReq();
  ({ request: r } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, now: T0 }));
  const { trip } = chooseOffer(r, { riderId: 'r1', offerId: 'o1', now: T0, tripId: 't1' });
  assert.throws(() => advanceTrip(trip, { action: 'cancel', userId: 'r1', now: T0 }), code('reason_required'));
  const c = advanceTrip(trip, { action: 'cancel', userId: 'r1', reason: 'asked_more_money', now: T0 });
  assert.equal(c.status, 'cancelled');
  assert.equal(c.cancelledBy, 'rider');
  assert.equal(c.blamesDriver, true);
  assert.throws(() => advanceTrip(trip, { action: 'cancel', userId: 'stranger', reason: 'other', now: T0 }), code('not_allowed'));
});

test('pin is 4 digits and averages update', () => {
  assert.equal(makePin(() => 0), '1000');
  assert.equal(makePin(() => 0.99999), '9999');
  assert.deepEqual(updateAverage(null, 0, 4), { rating: 4, ratingCount: 1 });
  assert.deepEqual(updateAverage(4, 1, 5), { rating: 4.5, ratingCount: 2 });
});

test('drivers only see open, nearby, unblocked requests', () => {
  const r1 = newReq();
  const far = createRequest({ id: 'q2', rider: { ...rider, id: 'r2' }, pickup: placeById('airport'), dropoff: placeById('dha5'), now: T0 });
  const blockedRiderReq = createRequest({ id: 'q3', rider: { ...rider, id: 'r3' }, pickup: liberty, dropoff: modelTown, now: T0 });
  const ridersById = { r1: rider, r3: { ...rider, id: 'r3', blocked: ['d1'] } };
  const seen = visibleRequests([r1, far, blockedRiderReq], { driver: driver('d1'), location: nearLiberty, ridersById, now: T0 });
  assert.deepEqual(seen.map((r) => r.id), ['q1']);
  assert.ok(seen[0].etaMin >= 1);
  assert.deepEqual(visibleRequests([r1], { driver: { id: 'x' }, location: nearLiberty, now: T0 }), []);
  assert.deepEqual(visibleRequests([r1], { driver: driver('d1'), location: nearLiberty, now: T0 + RULES.requestTtlMs }), []);
});

test('inputs are never mutated', () => {
  const r = Object.freeze({ ...newReq(), offers: Object.freeze([]) });
  const { request } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, now: T0 });
  assert.equal(r.offers.length, 0);
  assert.equal(request.offers.length, 1);
});

// ---- added with the full-flow version
test('bike fares are cheaper than car fares and need a bike driver', () => {
  assert.ok(suggestFare(5, 'bike') < suggestFare(5, 'car'));
  assert.equal(suggestFare(0, 'bike'), 80);
  assert.throws(() => suggestFare(5, 'plane'), code('bad_vehicle'));
  const r = createRequest({ id: 'qb', rider, pickup: liberty, dropoff: modelTown, vehicle: 'bike', now: T0 });
  assert.equal(r.vehicle, 'bike');
  assert.throws(() => makeOffer(r, { id: 'o', driver: driver('d1'), driverLocation: nearLiberty, now: T0 }), code('wrong_vehicle'));
  const biker = driver('d9', { driver: { documentsStatus: 'approved', vehicleType: 'bike' } });
  assert.equal(makeOffer(r, { id: 'o', driver: biker, driverLocation: nearLiberty, now: T0 }).offer.kind, 'accept');
  assert.deepEqual(visibleRequests([r], { driver: driver('d1'), location: nearLiberty, now: T0 }), []);
  assert.equal(visibleRequests([r], { driver: biker, location: nearLiberty, now: T0 }).length, 1);
});

test('driver pickup-distance preference limits what she sees', () => {
  const r = newReq();
  const picky = driver('d1', { driver: { documentsStatus: 'approved', vehicleType: 'car', prefs: { maxPickupKm: 2 } } });
  const threeKmAway = { lat: liberty.lat + 0.022, lng: liberty.lng };
  assert.equal(visibleRequests([r], { driver: picky, location: threeKmAway, now: T0 }).length, 0);
  assert.equal(visibleRequests([r], { driver: driver('d2'), location: threeKmAway, now: T0 }).length, 1);
});

test('no-show cancel only after the free wait; fare stays locked', () => {
  let r = newReq();
  ({ request: r } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, price: r.fare + 30, now: T0 }));
  let { trip } = chooseOffer(r, { riderId: 'r1', offerId: 'o1', now: T0, tripId: 't1', pin: '1234' });
  assert.equal(trip.fare, r.fare + 30);
  assert.equal(trip.fareLocked, true);
  assert.throws(() => advanceTrip(trip, { action: 'cancel', userId: 'd1', reason: 'rider_no_show', now: T0 }), code('bad_state'));
  trip = advanceTrip(trip, { action: 'arrive', userId: 'd1', driverLocation: liberty, now: T0 });
  assert.throws(() => advanceTrip(trip, { action: 'cancel', userId: 'd1', reason: 'rider_no_show', now: T0 + 60_000 }), code('wait_more'));
  const c = advanceTrip(trip, { action: 'cancel', userId: 'd1', reason: 'rider_no_show', now: T0 + RULES.freeWaitMs });
  assert.equal(c.blamesDriver, false);
  assert.throws(() => advanceTrip(trip, { action: 'cancel', userId: 'd1', reason: 'made_up', now: T0 }), code('reason_required'));
});

test('rating tags are filtered to the known list', () => {
  let r = newReq();
  ({ request: r } = makeOffer(r, { id: 'o1', driver: driver('d1'), driverLocation: nearLiberty, now: T0 }));
  let { trip } = chooseOffer(r, { riderId: 'r1', offerId: 'o1', now: T0, tripId: 't1', pin: '1234' });
  trip = { ...trip, status: 'completed' };
  trip = rateTrip(trip, { userId: 'r1', stars: 5, tags: ['Safe driving', 'Safe driving', '<script>'] });
  assert.deepEqual(trip.tags.byRider, ['Safe driving']);
});

test('reliability and ranking prefer drivers who keep their rides', () => {
  assert.equal(reliability(undefined), 100);
  assert.equal(reliability({ completed: 9, cancelledAfterMatch: 1 }), 90);
  const offers = [
    { id: 'flaky', price: 300, etaMin: 3, rating: 4.8, reliability: 60, status: 'pending', expiresAt: T0 + 1000 },
    { id: 'steady', price: 300, etaMin: 3, rating: 4.8, reliability: 99, status: 'pending', expiresAt: T0 + 1000 },
  ];
  assert.equal(rankOffers(offers, 'best', T0)[0].id, 'steady');
});

test('five vehicle types: bicycle is cheapest, premium dearest', () => {
  const order = ['bicycle', 'scooty', 'bike', 'car', 'premium'].map((v) => suggestFare(5, v));
  for (let i = 1; i < order.length; i++) assert.ok(order[i - 1] < order[i], `fare order at ${i}`);
  assert.equal(suggestFare(0, 'bicycle'), 50);
  assert.equal(suggestFare(0, 'premium'), 250);
});
