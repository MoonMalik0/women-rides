// Fare offer / counter-offer / match / trip rules.
// Pure functions: they never change their inputs, they return new objects
// and throw RideError (with a `code`) when an action isn't allowed.
// The same file is used by the local mock server, the app screens,
// and later by the Cloudflare Worker, so the rules live in one place.

import { roadKm, etaMinutes, haversineKm } from './geo.js';

// Listed cheapest first (the order riders see them in).
// licence: what the driver's licence must cover (null = none needed).
// docs: photos a driver sends with her application. plate: needs a number plate.
const vehicle = (v) => Object.freeze({ plate: true, docs: Object.freeze(['licence', 'registration', 'vehiclePhoto']), ...v });
export const VEHICLES = Object.freeze({
  bicycle: vehicle({ id: 'bicycle', label: 'Bicycle', blurb: 'Short trips on campus', seats: 1, baseFare: 30, perKm: 12, minimumFare: 50, speedKmh: 14,
    licence: null, plate: false, docs: Object.freeze(['vehiclePhoto']) }),
  scooty: vehicle({ id: 'scooty', label: 'Scooty', blurb: 'Easy, light scooter', seats: 1, baseFare: 50, perKm: 18, minimumFare: 70, speedKmh: 22, licence: 'motorcycle' }),
  bike: vehicle({ id: 'bike', label: 'Bike', blurb: 'Motorbike', seats: 1, baseFare: 60, perKm: 22, minimumFare: 80, speedKmh: 25, licence: 'motorcycle' }),
  car: vehicle({ id: 'car', label: 'Car', blurb: 'Everyday car', seats: 3, baseFare: 120, perKm: 40, minimumFare: 150, speedKmh: 22, licence: 'car' }),
  premium: vehicle({ id: 'premium', label: 'Premium car', blurb: 'Newer car with AC', seats: 3, baseFare: 200, perKm: 60, minimumFare: 250, speedKmh: 22, licence: 'car' }),
});

export const RULES = Object.freeze({
  currency: 'PKR',
  minimumFare: VEHICLES.car.minimumFare, // kept for callers that don't pass a vehicle
  fareStep: 10, // prices are rounded to the nearest 10
  riderMinFactor: 0.7, // rider can't offer below 70% of the suggested fare
  counterMaxFactor: 2.0, // a driver counter can't exceed 2x the suggested fare
  requestTtlMs: 5 * 60_000, // an unanswered request closes after 5 min
  offerTtlMs: 60_000, // a driver's offer is valid for 60 s
  searchRadiusKm: 5, // max distance a driver can be from the pickup
  arriveRadiusKm: 0.2, // "I've arrived" only works this close to the pickup
  freeWaitMs: 5 * 60_000, // after arriving, the driver waits 5 min before a no-show cancel
});

export const CANCEL_REASONS = Object.freeze({
  rider: [
    { id: 'driver_asked_cancel', label: 'Driver asked me to cancel', blamesDriver: true },
    { id: 'asked_more_money', label: 'Driver asked for more money', blamesDriver: true, suggestReport: true },
    { id: 'driver_not_moving', label: 'Driver is not coming / too slow', blamesDriver: true },
    { id: 'felt_unsafe', label: 'I felt unsafe', blamesDriver: false, suggestReport: true },
    { id: 'changed_plans', label: 'My plans changed', blamesDriver: false },
  ],
  driver: [
    { id: 'rider_no_show', label: 'Rider is not at the pickup', blamesDriver: false, needsWait: true },
    { id: 'rider_asked_cancel', label: 'Rider asked me to cancel', blamesDriver: false },
    { id: 'felt_unsafe', label: 'I felt unsafe', blamesDriver: false, suggestReport: true },
    { id: 'car_problem', label: 'Vehicle problem', blamesDriver: true },
    { id: 'other', label: 'Other reason', blamesDriver: true },
  ],
});

export class RideError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RideError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new RideError(code, message);
};

const roundTo = (n, step) => Math.round(n / step) * step;
const vehicleOf = (id) => VEHICLES[id] ?? fail('bad_vehicle', `Unknown vehicle type: ${id}`);

// ---------------------------------------------------------------- fares

export function suggestFare(distanceKm, vehicle = 'car', rules = RULES) {
  const v = vehicleOf(vehicle);
  const raw = v.baseFare + v.perKm * distanceKm;
  return Math.max(v.minimumFare, roundTo(raw, rules.fareStep));
}

export function minRiderFare(suggested, vehicle = 'car', rules = RULES) {
  return Math.max(vehicleOf(vehicle).minimumFare, roundTo(suggested * rules.riderMinFactor, rules.fareStep));
}

export function maxCounterFare(suggested, rules = RULES) {
  return roundTo(suggested * rules.counterMaxFactor, rules.fareStep);
}

// ---------------------------------------------------------- eligibility

/**
 * Can this user act as `role` ('rider' | 'driver')?
 * Eligibility comes ONLY from the server-side verification result
 * (ID + liveness provider). A self-declared gender field is ignored on purpose.
 */
export function checkEligibility(user, role) {
  if (!user || user.deleted) return { ok: false, reason: 'unknown_user' };
  if (user.suspended) return { ok: false, reason: 'suspended' };
  const v = user.verification || {};
  if (v.status !== 'approved') return { ok: false, reason: v.status === 'pending' ? 'verification_pending' : v.status === 'rejected' ? 'not_eligible' : 'not_verified' };
  if (v.eligible !== true) return { ok: false, reason: 'not_eligible' };
  if (role === 'driver') {
    const s = user.driver?.documentsStatus;
    if (s !== 'approved') return { ok: false, reason: s === 'pending' ? 'driver_documents_pending' : s === 'rejected' ? 'driver_documents_rejected' : 'driver_not_applied' };
  }
  return { ok: true };
}

function requireEligible(user, role) {
  const r = checkEligibility(user, role);
  if (!r.ok) fail(r.reason, `User can't act as ${role}: ${r.reason}`);
}

export const isBlockedPair = (a, b) =>
  Boolean(a && b) && ((a.blocked || []).includes(b.id) || (b.blocked || []).includes(a.id));

// ------------------------------------------------------------- requests

/**
 * Rider creates a ride request with her own fare offer.
 * `route` ({ km, min, coords }) comes from the routing service; without it we
 * estimate from the straight line.
 */
export function createRequest({ id, rider, pickup, dropoff, fare, vehicle = 'car', note = '', route = null, now }, rules = RULES) {
  requireEligible(rider, 'rider');
  vehicleOf(vehicle);
  if (!pickup || !dropoff) fail('missing_places', 'Pickup and drop-off are required');
  const straight = haversineKm(pickup, dropoff);
  if (straight < 0.25) fail('too_short', 'Pickup and drop-off are too close');
  const distanceKm = route?.km > 0 ? Math.round(route.km * 10) / 10 : roadKm(pickup, dropoff);
  const suggestedFare = suggestFare(distanceKm, vehicle, rules);
  const offered = Number(fare ?? suggestedFare);
  if (!Number.isFinite(offered)) fail('bad_fare', 'Fare must be a number');
  const min = minRiderFare(suggestedFare, vehicle, rules);
  if (offered < min) fail('fare_too_low', `Lowest allowed offer is ${min} ${rules.currency}`);
  return {
    id,
    riderId: rider.id,
    vehicle,
    pickup,
    dropoff,
    note: String(note).slice(0, 140),
    distanceKm,
    tripMin: route?.min > 0 ? Math.max(1, Math.round(route.min)) : etaMinutes(distanceKm, VEHICLES[vehicle].speedKmh),
    path: Array.isArray(route?.coords) && route.coords.length > 1 ? route.coords : null,
    suggestedFare,
    fare: roundTo(offered, rules.fareStep),
    status: 'open',
    createdAt: now,
    expiresAt: now + rules.requestTtlMs,
    offers: [],
    chosenOfferId: null,
  };
}

/** Close a request whose time ran out, and mark old offers expired. */
export function expireStale(request, now) {
  let changed = false;
  const offers = request.offers.map((o) => {
    if (o.status === 'pending' && now >= o.expiresAt) {
      changed = true;
      return { ...o, status: 'expired' };
    }
    return o;
  });
  let status = request.status;
  if (status === 'open' && now >= request.expiresAt) {
    status = 'expired';
    changed = true;
  }
  return changed ? { ...request, status, offers } : request;
}

function requireOpen(request, now) {
  if (request.status !== 'open') fail('request_closed', 'This request is no longer open');
  if (now >= request.expiresAt) fail('request_expired', 'This request has expired');
}

/** Rider raises her offer (e.g. nobody answered). Lower is not allowed once open. */
export function raiseFare(request, { riderId, fare, now }, rules = RULES) {
  if (request.riderId !== riderId) fail('not_owner', 'Only the rider can change the fare');
  requireOpen(request, now);
  const newFare = roundTo(Number(fare), rules.fareStep);
  if (!(newFare > request.fare)) fail('fare_not_higher', 'New fare must be higher');
  const offers = request.offers.map((o) =>
    o.status === 'pending' && o.price < newFare ? { ...o, status: 'superseded' } : o,
  );
  return { ...request, fare: newFare, offers, expiresAt: now + rules.requestTtlMs };
}

export function cancelRequest(request, { riderId, now }) {
  if (request.riderId !== riderId) fail('not_owner', 'Only the rider can cancel');
  if (request.status !== 'open') fail('request_closed', 'This request is no longer open');
  return {
    ...request,
    status: 'cancelled',
    cancelledAt: now,
    offers: request.offers.map((o) => (o.status === 'pending' ? { ...o, status: 'closed' } : o)),
  };
}

// --------------------------------------------------------------- offers

/**
 * Driver answers a request. price === request.fare means "accept";
 * a higher price is a counter-offer. A new offer from the same driver
 * replaces her previous pending one.
 */
export function makeOffer(request, { id, driver, rider, driverLocation, price, now }, rules = RULES) {
  requireEligible(driver, 'driver');
  requireOpen(request, now);
  if (driver.id === request.riderId) fail('own_request', "Can't offer on your own request");
  if (isBlockedPair(rider, driver)) fail('blocked', 'These users have blocked each other');
  if (!driverLocation) fail('no_location', 'Driver location is required');
  const vType = driver.driver?.vehicleType ?? 'car';
  if (vType !== (request.vehicle ?? 'car')) fail('wrong_vehicle', `This request needs a ${request.vehicle}`);

  const pickupKm = roadKm(driverLocation, request.pickup);
  if (pickupKm > rules.searchRadiusKm * 1.3) fail('too_far', 'Driver is too far from the pickup');

  const p = roundTo(Number(price ?? request.fare), rules.fareStep);
  if (!Number.isFinite(p)) fail('bad_fare', 'Price must be a number');
  if (p < request.fare) fail('below_rider_fare', 'An offer cannot be lower than the rider’s fare');
  const max = Math.max(request.fare, maxCounterFare(request.suggestedFare, rules)); // accepting the rider's own fare is always allowed
  if (p > max) fail('counter_too_high', `Highest allowed counter is ${max} ${rules.currency}`);

  const offer = {
    id,
    requestId: request.id,
    driverId: driver.id,
    driverName: driver.name,
    vehicle: driver.driver?.vehicle ?? null,
    colour: driver.driver?.colour ?? null,
    rating: driver.rating ?? null,
    trips: driver.trips ?? 0,
    reliability: reliability(driver.stats),
    price: p,
    kind: p === request.fare ? 'accept' : 'counter',
    pickupKm,
    etaMin: etaMinutes(pickupKm, VEHICLES[vType].speedKmh),
    status: 'pending',
    createdAt: now,
    expiresAt: now + rules.offerTtlMs,
  };
  const offers = request.offers.map((o) =>
    o.driverId === driver.id && o.status === 'pending' ? { ...o, status: 'replaced' } : o,
  );
  return { request: { ...request, offers: [...offers, offer] }, offer };
}

export function withdrawOffer(request, { driverId, offerId }) {
  const target = request.offers.find((o) => o.id === offerId);
  if (!target || target.driverId !== driverId) fail('offer_not_found', 'Offer not found');
  if (target.status !== 'pending') fail('offer_closed', 'Offer is no longer pending');
  return {
    ...request,
    offers: request.offers.map((o) => (o.id === offerId ? { ...o, status: 'withdrawn' } : o)),
  };
}

/** Share of matched trips a driver completed (100 for new drivers). */
export function reliability(stats) {
  const done = stats?.completed ?? 0;
  const dropped = stats?.cancelledAfterMatch ?? 0;
  if (done + dropped === 0) return 100;
  return Math.round((done / (done + dropped)) * 100);
}

/** Pending, unexpired offers, sorted for the rider. */
export function rankOffers(offers, sortBy = 'best', now = Date.now()) {
  const live = offers.filter((o) => o.status === 'pending' && now < o.expiresAt);
  const minPrice = Math.min(...live.map((o) => o.price));
  const minEta = Math.min(...live.map((o) => o.etaMin));
  const score = (o) => {
    // Lower is better: price and ETA relative to the best, rating (new = 4.5), reliability.
    const rating = o.rating ?? 4.5;
    const rel = o.reliability ?? 100;
    return (o.price / minPrice - 1) + (o.etaMin - minEta) * 0.08 + (5 - rating) * 0.25 + (100 - rel) * 0.01;
  };
  const cmp = {
    price: (a, b) => a.price - b.price || a.etaMin - b.etaMin,
    eta: (a, b) => a.etaMin - b.etaMin || a.price - b.price,
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || a.price - b.price,
    best: (a, b) => score(a) - score(b) || a.price - b.price,
  }[sortBy];
  if (!cmp) fail('bad_sort', `Unknown sort: ${sortBy}`);
  return [...live].sort(cmp);
}

/** Make a random 4-digit trip PIN (1000–9999). */
export function makePin(random = Math.random) {
  return String(1000 + Math.floor(random() * 9000));
}

/**
 * Rider picks an offer -> the request is matched and a trip is created.
 * The fare is LOCKED from here on: no function changes trip.fare.
 */
export function chooseOffer(request, { riderId, offerId, now, tripId, pin, driverBusy = false }) {
  if (request.riderId !== riderId) fail('not_owner', 'Only the rider can choose');
  requireOpen(request, now);
  const chosen = request.offers.find((o) => o.id === offerId);
  if (!chosen) fail('offer_not_found', 'Offer not found');
  if (chosen.status !== 'pending' || now >= chosen.expiresAt) fail('offer_closed', 'This offer is no longer available');
  if (driverBusy) fail('driver_busy', 'This driver just took another ride');

  const offers = request.offers.map((o) => {
    if (o.id === offerId) return { ...o, status: 'accepted' };
    if (o.status === 'pending') return { ...o, status: 'declined' };
    return o;
  });
  const trip = {
    id: tripId,
    requestId: request.id,
    riderId,
    driverId: chosen.driverId,
    vehicle: request.vehicle ?? 'car',
    pickup: request.pickup,
    dropoff: request.dropoff,
    note: request.note ?? '',
    path: request.path ?? null,
    distanceKm: request.distanceKm,
    fare: chosen.price,
    fareLocked: true,
    pin: pin ?? makePin(),
    status: 'driver_on_way',
    payment: 'cash',
    createdAt: now,
    ratings: {},
    tags: {},
  };
  return {
    request: { ...request, status: 'matched', chosenOfferId: offerId, offers },
    trip,
  };
}

// ----------------------------------------------------------------- trips

const TRIP_FLOW = {
  arrive: { from: ['driver_on_way'], to: 'driver_arrived', by: 'driver' },
  start: { from: ['driver_arrived'], to: 'in_progress', by: 'driver' },
  complete: { from: ['in_progress'], to: 'completed', by: 'driver' },
  cancel: { from: ['driver_on_way', 'driver_arrived'], to: 'cancelled', by: 'either' },
};

export const ACTIVE_TRIP = ['driver_on_way', 'driver_arrived', 'in_progress'];

/**
 * Move a trip forward.
 * - arrive: needs the driver's location within RULES.arriveRadiusKm of the pickup
 * - start: needs the rider's PIN
 * - cancel: needs a reason from CANCEL_REASONS; "rider_no_show" only after the free wait
 */
export function advanceTrip(trip, { action, userId, pin, now, driverLocation, reason }, rules = RULES) {
  const step = TRIP_FLOW[action];
  if (!step) fail('bad_action', `Unknown trip action: ${action}`);
  const isDriver = userId === trip.driverId;
  const isRider = userId === trip.riderId;
  if (step.by === 'driver' && !isDriver) fail('not_allowed', 'Only the driver can do this');
  if (step.by === 'either' && !isDriver && !isRider) fail('not_allowed', 'Not part of this trip');
  if (!step.from.includes(trip.status)) fail('bad_state', `Can't ${action} when trip is ${trip.status}`);

  const extra = {};
  if (action === 'arrive') {
    if (!driverLocation) fail('no_location', 'Driver location is required');
    const km = haversineKm(driverLocation, trip.pickup);
    if (km > rules.arriveRadiusKm) fail('not_at_pickup', `You are ${km.toFixed(1)} km from the pickup`);
  }
  if (action === 'start' && String(pin) !== trip.pin) fail('wrong_pin', 'Wrong trip PIN');
  if (action === 'cancel') {
    const list = CANCEL_REASONS[isDriver ? 'driver' : 'rider'];
    const r = list.find((x) => x.id === reason);
    if (!r) fail('reason_required', 'Please choose a reason');
    if (r.needsWait) {
      if (trip.status !== 'driver_arrived') fail('bad_state', 'You must arrive at the pickup first');
      if (now - trip.driver_arrivedAt < rules.freeWaitMs) fail('wait_more', 'Please wait 5 minutes for the rider');
    }
    Object.assign(extra, { cancelledBy: isDriver ? 'driver' : 'rider', cancelReason: r.id, blamesDriver: r.blamesDriver });
  }
  return { ...trip, status: step.to, [`${step.to}At`]: now, ...extra };
}

export const RATING_TAGS = Object.freeze({
  good: ['Safe driving', 'On time', 'Clean vehicle', 'Friendly', 'Knew the way', 'Respectful'],
  bad: ['Unsafe driving', 'Late', 'Rude', 'Dirty vehicle', 'Longer route', 'Asked for more money'],
  riderGood: ['On time', 'Polite', 'Clear pickup point'],
  riderBad: ['Kept me waiting', 'Rude', 'Wrong pickup point'],
});

/** Rate the other person after a completed trip (1–5, once each, optional tags). */
export function rateTrip(trip, { userId, stars, tags = [] }) {
  if (trip.status !== 'completed') fail('bad_state', 'Can only rate a completed trip');
  const role = userId === trip.riderId ? 'byRider' : userId === trip.driverId ? 'byDriver' : null;
  if (!role) fail('not_allowed', 'Not part of this trip');
  const s = Number(stars);
  if (!Number.isInteger(s) || s < 1 || s > 5) fail('bad_rating', 'Rating must be 1 to 5');
  if (trip.ratings[role]) fail('already_rated', 'Already rated');
  const allowed = new Set(Object.values(RATING_TAGS).flat());
  const clean = [...new Set(tags)].filter((t) => allowed.has(t)).slice(0, 6);
  return { ...trip, ratings: { ...trip.ratings, [role]: s }, tags: { ...(trip.tags || {}), [role]: clean } };
}

/** New running average after adding one rating. */
export function updateAverage(currentAvg, count, stars) {
  if (!count || currentAvg == null) return { rating: stars, ratingCount: 1 };
  const total = currentAvg * count + stars;
  return { rating: Math.round((total / (count + 1)) * 100) / 100, ratingCount: count + 1 };
}

/** Requests a driver at `location` should see right now (her vehicle type, within her pickup limit). */
export function visibleRequests(requests, { driver, location, ridersById = {}, now }, rules = RULES) {
  if (!checkEligibility(driver, 'driver').ok || !location) return [];
  const vType = driver.driver?.vehicleType ?? 'car';
  const limit = Math.min(rules.searchRadiusKm, driver.driver?.prefs?.maxPickupKm ?? rules.searchRadiusKm);
  return requests
    .filter((r) => r.status === 'open' && now < r.expiresAt && r.riderId !== driver.id)
    .filter((r) => (r.vehicle ?? 'car') === vType)
    .filter((r) => !isBlockedPair(ridersById[r.riderId], driver))
    .map((r) => {
      const pickupKm = roadKm(location, r.pickup);
      return { ...r, pickupKm, etaMin: etaMinutes(pickupKm, VEHICLES[vType].speedKmh) };
    })
    .filter((r) => r.pickupKm <= limit * 1.3)
    .sort((a, b) => a.pickupKm - b.pickupKm);
}
