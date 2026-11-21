// Automatic ID + liveness check through Didit (https://docs.didit.me), used by the pilot
// server only when these secrets are set on Cloudflare:
//   DIDIT_API_KEY, DIDIT_WORKFLOW_ID, DIDIT_WEBHOOK_SECRET
// Without them the pilot keeps the in-person check by staff.
//
// Flow: the app asks us for a session -> we ask Didit -> she opens Didit's secure page
// (CNIC + live selfie) -> Didit calls POST /api/kyc/didit with the result, signed with
// the webhook secret -> we approve only if Didit approved AND the card says "F" AND
// the card's number matches the CNIC number she typed. Didit keeps the photos; we keep
// only the result and the session number.

const API = 'https://verification.didit.me/v3';
const MAX_SKEW_S = 300;

async function hmacHex(secret, text) {
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(text));
  return [...new Uint8Array(sig)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
function same(a, b) {
  a = String(a ?? ''); b = String(b ?? '');
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0 && a.length > 0;
}
// Didit's "V2" signature: keys sorted at every level, compact JSON, whole floats as integers.
function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])]));
  return v;
}

/** Returns null when Didit is not set up. */
export function createDidit({ apiKey, workflowId, webhookSecret, fetchImpl = (...a) => globalThis.fetch(...a), nowS = () => Math.floor(Date.now() / 1000) } = {}) {
  if (!apiKey || !workflowId || !webhookSecret) return null;
  return {
    /** -> { sessionId, url } */
    async createSession({ userId, callback }) {
      const r = await fetchImpl(`${API}/session/`, {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ workflow_id: workflowId, vendor_data: userId, ...(callback ? { callback } : {}), language: 'en' }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.session_id || !j?.url) throw Object.assign(new Error(`didit ${r.status}`), { code: 'kyc_unavailable' });
      return { sessionId: j.session_id, url: j.url };
    },
    /** Checks the signature and age of a webhook call. Returns the parsed body or null. */
    async readWebhook(raw, headers) {
      const ts = Number(headers.timestamp);
      if (!Number.isFinite(ts) || Math.abs(nowS() - ts) > MAX_SKEW_S) return null;
      let body;
      try { body = JSON.parse(raw); } catch { return null; }
      const sigs = [headers.signature, headers.signatureV2].filter(Boolean);
      if (!sigs.length) return null;
      const rawSig = await hmacHex(webhookSecret, raw);
      const v2Sig = await hmacHex(webhookSecret, JSON.stringify(canonical(body)));
      return sigs.some((s) => same(s.toLowerCase(), rawSig) || same(s.toLowerCase(), v2Sig)) ? body : null;
    },
  };
}

/** Webhook body -> { userId, sessionId, status, gender, idDigits } (status lower-case). */
export function readDecision(body) {
  const idv = body?.decision?.id_verifications?.[0] ?? body?.decision?.id_verification ?? null;
  const nfc = body?.decision?.nfc_verifications?.[0]?.chip_data ?? null;
  const digits = [idv?.personal_number, idv?.document_number, nfc?.document_number].map((x) => String(x ?? '').replace(/\D/g, '')).find((d) => d.length === 13) ?? null;
  return {
    userId: String(body?.vendor_data ?? ''),
    sessionId: String(body?.session_id ?? ''),
    status: String(body?.status ?? '').toLowerCase(),
    gender: String(idv?.gender ?? nfc?.sex ?? '').toUpperCase() || null,
    idDigits: digits,
  };
}
