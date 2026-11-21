// Launch services in live mode: the automatic ID check (Didit), real SMS through the
// founder's helper phone, and the sign-up code that proves a number is hers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createStore } from '../mock-server/store.js';
import { createApi } from '../mock-server/routes.js';
import { createDidit, readDecision } from '../mock-server/kyc.js';

const SECRET = 'whsec-test';
const sign = (raw) => createHmac('sha256', SECRET).update(raw, 'utf8').digest('hex');

function setup({ didit = true, phoneCodes = false } = {}) {
  let t = Date.parse('2026-12-01T09:00:00Z');
  const clock = { now: () => t, add: (ms) => { t += ms; } };
  const store = createStore({ live: true, now: clock.now, schedule: () => {} });
  const maps = { route: async () => null, routeOrEstimate: async () => null, search: async () => [], reverse: async () => ({}) };
  const made = [];
  const fetchImpl = async (url, init) => {
    made.push({ url, body: JSON.parse(init.body), key: init.headers['x-api-key'] });
    return { ok: true, status: 201, json: async () => ({ session_id: `sess-${made.length}`, url: `https://verify.didit.me/session/abc${made.length}` }) };
  };
  const kyc = didit ? createDidit({ apiKey: 'key', workflowId: 'wf-1', webhookSecret: SECRET, fetchImpl, nowS: () => Math.floor(t / 1000) }) : null;
  const api = createApi({ store, maps, live: true, adminPassword: 'staff-pass', pinPepper: 'pep', relayKey: 'relay-1', kyc, phoneCodes, siteUrl: 'https://nisa.example' });
  const call = async (method, path, body = {}, token = null, extra = {}) => {
    const u = new URL(`http://x/api/${path}`);
    return api.handle({ method, pathname: u.pathname, query: u.searchParams, body, token, ...extra });
  };
  const hook = (payload, { ts = Math.floor(t / 1000), sig } = {}) => {
    const raw = JSON.stringify(payload);
    return call('POST', 'kyc/didit', {}, null, { raw, headers: { signature: sig ?? sign(raw), timestamp: String(ts) } });
  };
  return { store, call, clock, made, hook };
}

async function newRider(call, phone = '03001234567') {
  const a = (await call('POST', 'auth/pin', { phone, pin: '835201', role: 'rider' })).body;
  await call('POST', 'profile', { name: 'Ayesha' }, a.token);
  return a;
}
const decision = (userId, sessionId, status, gender = 'F', personal = '35202-1234567-8') => ({
  session_id: sessionId, status, vendor_data: userId, webhook_type: 'status.updated',
  decision: { id_verifications: [{ gender, personal_number: personal, document_type: 'Identity Card', issuing_state: 'PAK' }] },
});

test('didit: approved woman with the matching CNIC is verified, without our own photos', async () => {
  const { call, made, hook } = setup();
  const a = await newRider(call);
  assert.equal((await call('GET', 'state', {}, a.token)).body.features.autoId, true);
  const v = (await call('POST', 'verification/start', { cnic: '35202-1234567-8', method: 'auto' }, a.token)).body;
  assert.equal(v.provider, 'didit');
  assert.match(v.url, /^https:\/\/verify\.didit\.me\//);
  assert.equal(made[0].body.workflow_id, 'wf-1');
  assert.equal(made[0].body.vendor_data, a.userId);
  assert.equal(made[0].body.callback, 'https://nisa.example/verified.html');
  assert.equal(made[0].key, 'key');
  assert.equal((await hook(decision(a.userId, 'sess-1', 'Approved'))).body.status, 'approved');
  const me = (await call('GET', 'state', {}, a.token)).body.me;
  assert.equal(me.verification.status, 'approved');
  assert.equal(me.verification.url, null);
});

test('didit: bad signature, old timestamp and wrong session are ignored', async () => {
  const { call, hook, clock } = setup();
  const a = await newRider(call);
  await call('POST', 'verification/start', { cnic: '35202-1234567-8', method: 'auto' }, a.token);
  assert.equal((await hook(decision(a.userId, 'sess-1', 'Approved'), { sig: '00'.repeat(32) })).status, 401);
  assert.equal((await hook(decision(a.userId, 'sess-1', 'Approved'), { ts: Math.floor(clock.now() / 1000) - 600 })).status, 401);
  assert.equal((await hook(decision(a.userId, 'sess-other', 'Approved'))).body.ignored, true);
  assert.equal((await call('GET', 'state', {}, a.token)).body.me.verification.status, 'pending');
});

test('didit: a man is rejected, a different CNIC goes to the desk, declined can try again', async () => {
  const { call, hook } = setup();
  const m = await newRider(call, '03001111111');
  await call('POST', 'verification/start', { cnic: '35202-1234567-8', method: 'auto' }, m.token);
  await hook(decision(m.userId, 'sess-1', 'Approved', 'M'));
  assert.equal((await call('GET', 'state', {}, m.token)).body.me.verification.status, 'rejected');

  const w = await newRider(call, '03002222222');
  await call('POST', 'verification/start', { cnic: '35202-7654321-2', method: 'auto' }, w.token);
  await hook(decision(w.userId, 'sess-2', 'Approved', 'F', '35202-9999999-2'));
  const v = (await call('GET', 'state', {}, w.token)).body.me.verification;
  assert.equal(v.status, 'pending');
  assert.equal(v.provider, 'in-person');

  const d = await newRider(call, '03003333333');
  await call('POST', 'verification/start', { cnic: '35202-1111111-4', method: 'auto' }, d.token);
  await hook(decision(d.userId, 'sess-3', 'Declined'));
  const dv = (await call('GET', 'state', {}, d.token)).body.me.verification;
  assert.equal(dv.status, 'none');
  assert.match(dv.note, /did not pass/);
});

test('didit: signed with the V2 canonical form, and decision fields read', async () => {
  const body = { b: 1, a: { z: 'x', c: [2, { y: 1, x: 2 }] } };
  const kyc = createDidit({ apiKey: 'k', workflowId: 'w', webhookSecret: SECRET, nowS: () => 1000 });
  const canonical = '{"a":{"c":[2,{"x":2,"y":1}],"z":"x"},"b":1}';
  const raw = JSON.stringify(body);
  assert.deepEqual(await kyc.readWebhook(raw, { signatureV2: sign(canonical), timestamp: '1000' }), body);
  assert.equal(await kyc.readWebhook(raw, { timestamp: '1000' }), null);
  assert.deepEqual(readDecision(decision('u1', 's1', 'In Review')), { userId: 'u1', sessionId: 's1', status: 'in review', gender: 'F', idDigits: '3520212345678' });
  assert.equal(createDidit({ apiKey: 'k' }), null, 'off without all three secrets');
});

test('without Didit the app keeps the in-person check', async () => {
  const { call } = setup({ didit: false });
  const a = await newRider(call);
  assert.equal((await call('GET', 'state', {}, a.token)).body.features.autoId, false);
  assert.equal((await call('POST', 'verification/start', { cnic: '35202-1234567-8', method: 'auto' }, a.token)).body.error, 'missing_photos');
});

test('helper phone sends the real SMS; staff see masked numbers and no codes', async () => {
  const { store, call } = setup();
  const a = await newRider(call);
  await call('POST', 'contacts', { name: 'Ammi', phone: '03214567890' }, a.token);
  store.sendSignupCode('03019998888');
  assert.equal((await call('POST', 'relay/outbox', {}, null, { relayKey: 'wrong' })).status, 401);
  const out = (await call('POST', 'relay/outbox', {}, null, { relayKey: 'relay-1' })).body.messages;
  assert.deepEqual(out.map((m) => m.phone), ['+923214567890', '+923019998888'], 'the contact is told, then the code');
  assert.match(out[1].text, /Your Nisa code is \d{6}/);
  const staff = store.adminState().outbox;
  assert.equal(staff[0].text, 'Sign-up code (hidden)');
  assert.ok(staff.every((m) => m.raw === undefined && m.rawText === undefined && !m.phone.includes('9998888')));
  assert.equal((await call('POST', 'relay/sent', { ids: out.map((m) => m.id) }, null, { relayKey: 'relay-1' })).body.marked, 2);
  assert.equal((await call('POST', 'relay/outbox', {}, null, { relayKey: 'relay-1' })).body.messages.length, 0);
});

test('track links in SMS get the full site address', async () => {
  const { store, call } = setup();
  // A message with a relative trip link, as the store writes it.
  const s = store.sendSignupCode; // keep the helper phone "on"
  s('03010000000');
  await call('POST', 'relay/outbox', {}, null, { relayKey: 'relay-1' });
  const outbox = store.outbox();
  outbox.at(-1).rawText = 'Ayesha is on a car ride to Liberty. Follow live: /track/abc123';
  const m = (await call('POST', 'relay/outbox', {}, null, { relayKey: 'relay-1' })).body.messages[0];
  assert.match(m.text, /Follow live: https:\/\/nisa\.example\/track\/abc123$/);
});

test('sign-up code: needed only while the helper phone is on, checked once, limited', async () => {
  const { call, clock } = setup({ phoneCodes: true });
  // Helper phone off: no code, the desk checks the number.
  assert.equal((await call('POST', 'auth/start', { phone: '03001234567' })).body.code, false);
  await call('POST', 'relay/outbox', {}, null, { relayKey: 'relay-1' }); // helper phone checks in
  const st = (await call('POST', 'auth/start', { phone: '03001234567' })).body;
  assert.equal(st.code, true);
  const sms = (await call('POST', 'relay/outbox', {}, null, { relayKey: 'relay-1' })).body.messages[0];
  const code = sms.text.match(/\d{6}/)[0];
  assert.equal((await call('POST', 'auth/pin', { phone: '03001234567', pin: '835201', role: 'rider', code: '000000' === code ? '111111' : '000000' })).body.error, 'wrong_code');
  const ok = (await call('POST', 'auth/pin', { phone: '03001234567', pin: '835201', role: 'rider', code })).body;
  assert.ok(ok.token);
  // Signing in later with the PIN needs no code.
  assert.equal((await call('POST', 'auth/start', { phone: '03001234567' })).body.code, false);
  // Codes expire after 10 minutes.
  await call('POST', 'auth/start', { phone: '03007654321' });
  const late = (await call('POST', 'relay/outbox', {}, null, { relayKey: 'relay-1' })).body.messages.at(-1).text.match(/\d{6}/)[0];
  clock.add(11 * 60_000);
  await call('POST', 'relay/outbox', {}, null, { relayKey: 'relay-1' });
  assert.equal((await call('POST', 'auth/pin', { phone: '03007654321', pin: '835201', role: 'rider', code: late })).body.error, 'code_expired');
});
