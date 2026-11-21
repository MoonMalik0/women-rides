import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAFETY, distanceToSegmentKm, routeCheck, isNight, shouldAutoShare, chatOpen, maskContactInfo,
  triageReport, cleanContact, maskPhone, REPORT_KINDS,
} from '../core/safety.js';
import { placeById } from '../core/places.js';

const a = placeById('liberty');
const b = placeById('modeltown');
const T0 = Date.UTC(2026, 10, 16, 10, 0); // 15:00 in Pakistan

test('distance to the route line', () => {
  assert.ok(distanceToSegmentKm(a, a, b) < 0.001);
  const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
  assert.ok(distanceToSegmentKm(mid, a, b) < 0.01);
  const off = { lat: mid.lat, lng: mid.lng + 0.03 }; // about 2.8 km east
  assert.ok(distanceToSegmentKm(off, a, b) > 2);
  assert.ok(distanceToSegmentKm(a, a, a) === 0);
});

test('route watch: off route, long stop, fine', () => {
  const trip = { status: 'in_progress', pickup: a, dropoff: b };
  const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
  assert.equal(routeCheck(trip, { location: mid, lastMovedAt: T0, now: T0 }), null);
  assert.equal(routeCheck(trip, { location: { lat: mid.lat, lng: mid.lng + 0.03 }, lastMovedAt: T0, now: T0 }).kind, 'off_route');
  assert.equal(routeCheck(trip, { location: mid, lastMovedAt: T0, now: T0 + SAFETY.longStopMs }).kind, 'long_stop');
  assert.equal(routeCheck(trip, { location: b, lastMovedAt: T0, now: T0 + SAFETY.longStopMs }), null, 'stopping at the drop-off is fine');
  assert.equal(routeCheck({ ...trip, status: 'driver_on_way' }, { location: { lat: 0, lng: 0 }, now: T0 }), null);
});

test('night in Pakistan time and auto-share', () => {
  assert.equal(isNight(T0), false); // 15:00 PKT
  assert.equal(isNight(Date.UTC(2026, 10, 16, 16, 0)), true); // 21:00 PKT
  assert.equal(isNight(Date.UTC(2026, 10, 16, 0, 30)), true); // 05:30 PKT
  assert.equal(isNight(Date.UTC(2026, 10, 16, 1, 0)), false); // 06:00 PKT
  const contacts = [{ name: 'Ammi', phone: '+923001234567' }];
  const night = Date.UTC(2026, 10, 16, 17, 0);
  assert.equal(shouldAutoShare({ autoShare: 'night' }, contacts, T0), false);
  assert.equal(shouldAutoShare({ autoShare: 'night' }, contacts, night), true);
  assert.equal(shouldAutoShare({ autoShare: 'always' }, contacts, T0), true);
  assert.equal(shouldAutoShare({ autoShare: 'off' }, contacts, night), false);
  assert.equal(shouldAutoShare({ autoShare: 'always' }, [], T0), false, 'nobody to share with');
});

test('chat closes 30 minutes after the trip', () => {
  assert.equal(chatOpen({ status: 'in_progress' }, T0), true);
  assert.equal(chatOpen({ status: 'completed', completedAt: T0 }, T0 + 29 * 60_000), true);
  assert.equal(chatOpen({ status: 'completed', completedAt: T0 }, T0 + 30 * 60_000), false);
  assert.equal(chatOpen({ status: 'cancelled', cancelledAt: T0 }, T0 + 31 * 60_000), false);
  assert.equal(chatOpen(null, T0), false);
});

test('phone numbers and handles are hidden in chat', () => {
  const cases = [
    'call me 0300 1234567',
    'my number is 03001234567',
    'whatsapp +92 300 1234567',
    '0092-321-7654321 ok',
    'email me at sana.k@gmail.com',
    'add me on insta @sana_rides',
    'WhatsApp: sana123',
    '3 0 0 1 2 3 4 5 6 7',
  ];
  for (const c of cases) {
    const r = maskContactInfo(c);
    assert.equal(r.masked, true, c);
    assert.match(r.text, /\[hidden\]/, c);
    assert.doesNotMatch(r.text, /\d{7}/, c);
  }
  const fine = maskContactInfo('I am at gate 2, wearing a blue dupatta. 5 minutes!');
  assert.equal(fine.masked, false);
  assert.equal(fine.text, 'I am at gate 2, wearing a blue dupatta. 5 minutes!');
  assert.equal(maskContactInfo('x'.repeat(900)).text.length, 500);
});

test('report triage: serious reports pause the other account', () => {
  assert.deepEqual(triageReport('harassment'), { severity: 'serious', autoBlock: true, autoSuspend: true, replyWithinHours: 1 });
  assert.equal(triageReport('contact_after_trip').autoSuspend, true);
  assert.equal(triageReport('asked_more_money').autoSuspend, false);
  assert.equal(triageReport('unsafe_driving').replyWithinHours, 4);
  assert.equal(triageReport('nonsense'), null);
  for (const k of Object.keys(REPORT_KINDS)) assert.ok(triageReport(k).autoBlock);
});

test('trusted contacts must be Pakistani mobiles', () => {
  assert.deepEqual(cleanContact({ name: ' Ammi ', phone: '0300-1234567' }), { name: 'Ammi', phone: '+923001234567' });
  assert.equal(cleanContact({ name: 'Sara', phone: '+92 321 7654321' }).phone, '+923217654321');
  assert.throws(() => cleanContact({ name: '', phone: '03001234567' }), /name/);
  assert.throws(() => cleanContact({ name: 'X', phone: '042-1234567' }), /mobile/);
  assert.equal(maskPhone('+923001234567'), '•••• •••567');
});
