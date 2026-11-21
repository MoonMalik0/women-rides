// Free AI pre-check of CNIC photos: reads the card, flags problems for staff, never decides.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../mock-server/store.js';
import { createApi } from '../mock-server/routes.js';
import { createPrecheck, judge } from '../mock-server/precheck.js';

const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8U';
const NOW = Date.parse('2026-12-01T09:00:00Z');
const goodCard = { is_cnic: true, identity_number: '35202-1234567-8', gender: 'F', name: 'Ayesha Khan', date_of_birth: '04.03.1999', date_of_expiry: '04.03.2031', photo_of_screen_or_copy: false };
const goodSelfie = { faces: 1, real_photo: true };

test('judge: a clear female card that matches passes', () => {
  const r = judge({ card: goodCard, selfie: goodSelfie, typedDigits: '3520212345678', firstName: 'Ayesha', now: NOW });
  assert.equal(r.verdict, 'pass');
  assert.deepEqual(r.flags, []);
  assert.equal(r.numberMatch, true);
  assert.equal(r.nameMatch, true);
  assert.equal(r.cardLast4, '5678');
  assert.equal('identity_number' in r, false, 'the full number is not kept');
});

test('judge: male card fails; mismatches, under 18, expired and screen photos warn', () => {
  assert.equal(judge({ card: { ...goodCard, gender: 'M' }, selfie: goodSelfie, typedDigits: '3520212345678', firstName: 'Ayesha', now: NOW }).verdict, 'fail');
  assert.equal(judge({ card: { ...goodCard, identity_number: '35202-1234567-7' }, selfie: goodSelfie, typedDigits: '3520212345677', firstName: 'Ayesha', now: NOW }).verdict, 'fail');
  assert.equal(judge({ card: { ...goodCard, date_of_birth: '01.01.2012' }, selfie: goodSelfie, typedDigits: '3520212345678', firstName: 'Ayesha', now: NOW }).verdict, 'fail');
  const w = judge({ card: { ...goodCard, identity_number: '35202-9999999-8', name: 'Sana Ali', date_of_expiry: '01.01.2020', photo_of_screen_or_copy: true }, selfie: { faces: 2, real_photo: false }, typedDigits: '3520212345678', firstName: 'Ayesha', now: NOW });
  assert.equal(w.verdict, 'warn');
  assert.equal(w.flags.length, 6); // number, name, expired, screen, two faces, not a real selfie
  assert.equal(judge({ card: null, selfie: goodSelfie, typedDigits: '1', firstName: 'A' }).verdict, 'unreadable');
});

test('createPrecheck: sends the photo to the vision model and reads JSON from its answer', async () => {
  const calls = [];
  const ai = { run: async (model, input) => { calls.push({ model, input }); return { response: `Here you go:\n${JSON.stringify(goodCard)}` }; } };
  const p = createPrecheck(ai);
  assert.deepEqual(await p.card({ type: 'image/jpeg', b64: 'AAAA' }), goodCard);
  assert.equal(calls[0].model, '@cf/meta/llama-4-scout-17b-16e-instruct');
  assert.equal(calls[0].input.messages[0].content[1].image_url.url, 'data:image/jpeg;base64,AAAA');
  const objectAnswer = createPrecheck({ run: async () => ({ response: goodSelfie }) });
  assert.deepEqual(await objectAnswer.selfie({ type: 'image/jpeg', b64: 'A' }), goodSelfie);
  assert.equal(createPrecheck(undefined), null);
  const slow = createPrecheck({ run: () => new Promise(() => {}) }, { timeoutMs: 20 });
  await assert.rejects(slow.card({ type: 'image/jpeg', b64: 'A' }), /timeout/);
});

async function setup(ai) {
  const store = createStore({ live: true, now: () => NOW, schedule: () => {} });
  const maps = { route: async () => null, routeOrEstimate: async () => null, search: async () => [], reverse: async () => ({}) };
  const api = createApi({ store, maps, live: true, adminPassword: 'staff-pass', pinPepper: 'pep', precheck: createPrecheck(ai) });
  const call = async (method, path, body = {}, token = null) => {
    const u = new URL(`http://x/api/${path}`);
    return api.handle({ method, pathname: u.pathname, query: u.searchParams, body, token });
  };
  const a = (await call('POST', 'auth/pin', { phone: '03001234567', pin: '835201', role: 'rider' })).body;
  await call('POST', 'profile', { name: 'Ayesha' }, a.token);
  for (const k of ['cnicFront', 'cnicBack', 'selfie']) await call('POST', `uploads/${k}`, { image: JPG }, a.token);
  return { store, call, a };
}

test('live: staff see the pre-check flags; she stays pending until a person decides', async () => {
  const ai = { run: async (m, input) => ({ response: JSON.stringify(input.messages[0].content[0].text.includes('CNIC') ? goodCard : goodSelfie) }) };
  const { store, call, a } = await setup(ai);
  const v = (await call('POST', 'verification/start', { cnic: '35202-1234567-8' }, a.token)).body;
  assert.equal(v.status, 'pending');
  const pending = store.adminState().pendingVerifications[0];
  assert.equal(pending.precheck.verdict, 'pass');
  assert.equal((await call('GET', 'state', {}, a.token)).body.me.verification.status, 'pending');
});

test('live: when the AI fails, sign-up still works and staff check by eye', async () => {
  const { store, call, a } = await setup({ run: async () => { throw new Error('3036 daily limit'); } });
  const v = (await call('POST', 'verification/start', { cnic: '35202-1234567-8' }, a.token)).body;
  assert.equal(v.status, 'pending');
  assert.equal(store.adminState().pendingVerifications[0].precheck.verdict, 'unreadable');
});
