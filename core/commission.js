// Nisa commission, inDrive-style: Captains keep a prepaid balance (topped up by
// sending money to the founder's EasyPaisa), the commission is taken from it when each
// ride ends, and below the minimum balance she can't take new rides until she tops up.
// The rate is locked on each ride when it ends, so changing it never changes old rides.

export const WALLET = {
  maxPercent: 20,
  defaultMinBalance: 50, // PKR needed to take rides (only while commission > 0)
  minTopup: 100,
  maxTopup: 10000,
};

export function cleanPercent(p) {
  const n = Number(p);
  if (!Number.isFinite(n) || n < 0 || n > WALLET.maxPercent) return null;
  return Math.round(n * 10) / 10;
}

/** Commission on one ride (whole rupees). */
export const commissionOn = (fare, percent) => Math.round((Number(fare) * Number(percent)) / 100);

export function cleanAmount(a) {
  const n = Math.round(Number(String(a ?? '').replace(/[, ]/g, '')));
  return Number.isFinite(n) && n >= WALLET.minTopup && n <= WALLET.maxTopup ? n : null;
}

/** EasyPaisa Transaction ID: digits only, 8 to 14 long. */
export function cleanTid(t) {
  const d = String(t ?? '').replace(/\D/g, '');
  return d.length >= 8 && d.length <= 14 ? d : null;
}

/**
 * Read an EasyPaisa "money received" SMS: { amount, tid } or null.
 * Lenient on wording (EasyPaisa changes it now and then); it needs the word EasyPaisa,
 * a "received" word, an amount (Rs / PKR) and a transaction ID of 8-14 digits.
 * Messages about money SENT are ignored.
 */
export function parseEasypaisaSms(text) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!/easy\s?paisa/i.test(t)) return null;
  if (!/receiv|credited|deposited/i.test(t)) return null;
  if (/\b(sent|paid|transferred) (to|for)\b/i.test(t) && !/received from/i.test(t)) return null;
  const amt = t.match(/(?:Rs\.?|PKR)\s*([\d,]+(?:\.\d{1,2})?)/i);
  const tid = t.match(/(?:Trx|Txn|Transaction|Trans|TID|Tran)\.?\s*(?:ID|No|Number|#)?\.?\s*[:#-]?\s*(\d{8,14})/i);
  if (!amt || !tid) return null;
  const amount = Math.round(Number(amt[1].replace(/,/g, '')));
  return amount > 0 ? { amount, tid: tid[1] } : null;
}
