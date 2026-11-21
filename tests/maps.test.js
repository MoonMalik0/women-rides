import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathKm, pointAlongPath, haversineKm } from '../core/geo.js';
import { cleanPlace, inServiceArea, placeById } from '../core/places.js';
import { distanceToPathKm, routeCheck } from '../core/safety.js';
import { createRequest } from '../core/offers.js';
import { createStore, DEMO_OTP } from '../mock-server/store.js';

// A small L-shaped "road": east along a street, then north.
const PATH = [[74.3256, 31.4831], [74.3356, 31.4831], [74.3356, 31.4931], [74.3436, 31.5106]];
const T0 = Date.UTC(2026, 10, 16, 10, 0);
const rider = { id: 'r1', verification: { status: 'approved', eligible: true } };
const code = (c) => (e) => e.code === c;

test('path length and points along it', () => {
  const km = pathKm(PATH);
  assert.ok(km > 3 && km < 4.5, `got ${km}`);
  assert.deepEqual(pointAlongPath(PATH, 0), { lat: 31.4831, lng: 74.3256 });
  assert.deepEqual(pointAlongPath(PATH, 999), { lat: 31.5106, lng: 74.3436 });
  const mid = pointAlongPath(PATH, 0.5);
  assert.ok(Math.abs(mid.lat - 31.4831) < 1e-9 && mid.lng > 74.3256 && mid.lng < 74.3356);
  assert.equal(pointAlongPath([], 1), null);
  assert.equal(pathKm(null), 0);
});

test('places: demo ids, searched addresses, bad input, service area', () => {
  assert.equal(cleanPlace('liberty').name, 'Liberty Market');
  const p = cleanPlace({ name: '  House 12,\n Street 5  ', area: 'Johar Town', lat: '31.4691234567', lng: 74.2722 });
  assert.equal(p.name, 'House 12, Street 5');
  assert.equal(p.lat, 31.469123);
  assert.equal(cleanPlace({ lat: 31.5, lng: 74.3 }).name, 'Pinned location');
  assert.equal(cleanPlace({ lat: 'x', lng: 74 }), null);
  assert.equal(cleanPlace(null), null);
  assert.equal(cleanPlace('nowhere'), null);
  assert.equal(inServiceArea(placeById('dha5')), true);
  assert.equal(inServiceArea({ lat: 24.86, lng: 67.0 }), false); // Karachi
});

test('requests use the real road distance and time when known', () => {
  const r = createRequest({ id: 'q', rider, pickup: placeById('modeltown'), dropoff: placeById('liberty'), route: { km: 6.64, min: 17.6, coords: PATH }, now: T0 });
  assert.equal(r.distanceKm, 6.6);
  assert.equal(r.tripMin, 18);
  assert.equal(r.path, PATH);
  const est = createRequest({ id: 'q2', rider, pickup: placeById('modeltown'), dropoff: placeById('liberty'), now: T0 });
  assert.equal(est.path, null);
  assert.ok(est.distanceKm > 4);
});

test('route watch uses the real road when known (tighter margin)', () => {
  const trip = { status: 'in_progress', pickup: placeById('modeltown'), dropoff: placeById('liberty'), path: PATH };
  const onRoad = pointAlongPath(PATH, 1.5);
  assert.ok(distanceToPathKm(onRoad, PATH) < 0.01);
  assert.equal(routeCheck(trip, { location: onRoad, lastMovedAt: T0, now: T0 }), null);
  // A straight east-west road; a car 0.8 km north of it.
  const a = { lat: 31.48, lng: 74.30 }, b = { lat: 31.48, lng: 74.36 };
  const straight = { status: 'in_progress', pickup: a, dropoff: b, path: [[a.lng, a.lat], [b.lng, b.lat]] };
  const off = { lat: 31.48 + 0.8 / 110.57, lng: 74.33 };
  assert.equal(routeCheck(straight, { location: off, lastMovedAt: T0, now: T0 }).kind, 'off_route', '0.8 km off a known road is too far');
  assert.equal(routeCheck({ ...straight, path: null }, { location: off, lastMovedAt: T0, now: T0 }), null, 'without a road we allow 1 km');
});

test('store: any Lahore address, outside the city refused, cars follow the road', () => {
  let t = T0;
  const store = createStore({ now: () => t, random: () => 0.5, schedule: () => {}, simStepKm: 0.5 });
  assert.throws(() => store.requestRide('r1', { pickup: { name: 'Clifton', lat: 24.81, lng: 67.03 }, dropoff: 'liberty' }), code('outside_area'));
  assert.throws(() => store.requestRide('r1', { pickup: { lat: 'x' }, dropoff: 'liberty' }), code('missing_places'));
  const home = { name: 'House 12', area: 'Model Town', lat: 31.4831, lng: 74.3256 };
  const req = store.requestRide('r1', { pickup: home, dropoff: 'liberty', route: { km: 4.1, min: 12, coords: PATH } });
  assert.equal(req.pickup.name, 'House 12');
  const o = store.offer('d2', req.id);
  const od = store.offerDriver(req.id, o.id);
  assert.equal(od.driverId, 'd2');
  const approach = [[od.location.lng, od.location.lat], [74.32, 31.488], [74.3256, 31.4831]];
  const trip = store.choose('r1', req.id, o.id, { approach });
  // Driving to the pickup follows the approach path (passes its middle corner).
  for (let i = 0; i < 12; i++) {
    store.tick();
    assert.ok(distanceToPathKm(store.driverLocation('d2'), approach) < 0.01, `tick ${i}: driver stays on the road`);
  }
  assert.ok(haversineKm(store.driverLocation('d2'), home) < 0.01, 'driver reached the pickup');
  store.tripAction('d2', trip.id, 'arrive');
  store.tripAction('d2', trip.id, 'start', { pin: '5500' });
  for (let i = 0; i < 4; i++) store.tick();
  assert.ok(distanceToPathKm(store.driverLocation('d2'), PATH) < 0.01, 'trip follows the road');
  assert.equal(store.snapshot('r1').trip.safetyCheck ?? null, null, 'no false alarm while on the road');
  t += 1;
});

test('store: saved places are real addresses inside the city', () => {
  const store = createStore({ schedule: () => {} });
  store.updateSettings('r1', { savedPlaces: { work: { name: 'Office', lat: 31.5204, lng: 74.3587 } } });
  assert.equal(store.snapshot('r1').me.savedPlaces.work.name, 'Office');
  assert.throws(() => store.updateSettings('r1', { savedPlaces: { home: { name: 'Far', lat: 33.6, lng: 73.0 } } }), code('outside_area'));
  store.updateSettings('r1', { savedPlaces: { home: null } });
  assert.equal(store.snapshot('r1').me.savedPlaces.home, undefined);
  const { userId } = store.verifyCode('03007654321', DEMO_OTP, 'rider');
  assert.deepEqual(store.snapshot(userId).me.savedPlaces, {});
});

test('own map servers can be set without code changes, public ones stay as backup', async () => {
  const maps = await import('../mock-server/maps.js');
  maps.configure({ router: 'https://osrm.nisa.example/route/v1/driving/', geocoder: 'https://photon.nisa.example' });
  assert.deepEqual(maps.mapServers().routers.slice(0, 2), ['https://osrm.nisa.example/route/v1/driving', 'https://routing.openstreetmap.de/routed-car/route/v1/driving']);
  assert.equal(maps.mapServers().geocoder, 'https://photon.nisa.example');
  maps.configure({ router: 'not a url' });
  assert.equal(maps.mapServers().routers.length, 2);
  assert.equal(maps.mapServers().geocoder, 'https://photon.komoot.io');
});
