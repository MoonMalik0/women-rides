// Phone notifications through Google Firebase Cloud Messaging (free).
// Needs the secret FCM_SERVICE_ACCOUNT (the service-account JSON from the Firebase project,
// set with `wrangler secret put`). Without it, nothing is sent and nothing breaks.

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
let cached = null; // { token, until }

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = (s) => b64url(new TextEncoder().encode(s));

async function accessToken(sa) {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64urlText(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64urlText(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${head}.${body}.${b64url(sig)}`,
  });
  const j = await r.json();
  if (!j.access_token) throw new Error(`FCM auth failed: ${j.error ?? r.status}`);
  cached = { token: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return cached.token;
}

/**
 * Send notifications. items: [{ token, title, body, urgent, data }]
 * Returns the tokens Google says are no longer valid (to forget them).
 */
export async function sendPush(serviceAccountJson, items) {
  if (!serviceAccountJson || !items.length) return [];
  const sa = JSON.parse(serviceAccountJson);
  const auth = await accessToken(sa);
  const dead = [];
  await Promise.all(items.slice(0, 40).map(async (m) => {
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        message: {
          token: m.token,
          notification: { title: m.title, body: m.body },
          data: Object.fromEntries(Object.entries(m.data ?? {}).map(([k, v]) => [k, String(v)])),
          android: { priority: 'HIGH', notification: { channel_id: m.urgent ? 'alerts' : 'rides', sound: 'default', ...(m.urgent ? { default_vibrate_timings: true } : {}) } },
        },
      }),
    }).catch(() => null);
    if (r && (r.status === 404 || r.status === 400)) {
      const j = await r.json().catch(() => ({}));
      if (/UNREGISTERED|INVALID_ARGUMENT/.test(JSON.stringify(j))) dead.push(m.token);
    }
  }));
  return dead;
}
