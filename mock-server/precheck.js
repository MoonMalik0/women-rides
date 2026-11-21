// Free automatic pre-check of the CNIC photos, before a staff member looks.
// Uses Cloudflare Workers AI (free daily allowance, about 150+ checks a day) with Meta's
// Llama 4 Scout vision model. Cloudflare runs it with zero data retention.
//
// It only HELPS staff: it reads the card and flags problems (male card, number different
// from what she typed, name different, under 18, expired, photo of a screen, no clear face).
// A person still compares the selfie with the card photo and presses Approve.
// We keep only the flags, never the number, name or date of birth it read.

export const PRECHECK_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';

const CARD_PROMPT = `This should be the FRONT of a Pakistani CNIC (computerised national identity card).
Read it and answer with JSON only, no other text:
{"is_cnic": true/false, "identity_number": "the 13-digit Identity Number as printed, e.g. 35202-1234567-8, or empty", "gender": "F" or "M" or "" (the Gender field), "name": "the Name field, or empty", "date_of_birth": "DD.MM.YYYY or empty", "date_of_expiry": "DD.MM.YYYY or empty", "photo_of_screen_or_copy": true/false (true if this looks like a picture of a screen, a printout or a photocopy instead of the real card)}`;

const SELFIE_PROMPT = `This should be a selfie taken just now with a phone camera.
Answer with JSON only, no other text:
{"faces": number of human faces clearly visible, "real_photo": true/false (false if it looks like a photo of a screen, of a printed photo, of an ID card, or a drawing)}`;

function parseJson(out) {
  if (out && typeof out === 'object' && !Array.isArray(out)) {
    if (typeof out.response === 'object' && out.response) return out.response;
    out = out.response ?? out.result ?? '';
  }
  const m = String(out ?? '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

/** ai: the Workers AI binding (env.AI). Returns null when there is none (PC prototype). */
export function createPrecheck(ai, { model = PRECHECK_MODEL, timeoutMs = 25_000 } = {}) {
  if (!ai?.run) return null;
  async function ask(prompt, photo) {
    let timer;
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), timeoutMs); });
    try {
      const out = await Promise.race([ai.run(model, {
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${photo.type};base64,${photo.b64}` } }] }],
        max_tokens: 220, temperature: 0,
      }), timeout]);
      return parseJson(out);
    } finally { clearTimeout(timer); }
  }
  return {
    card: (photo) => ask(CARD_PROMPT, photo),
    selfie: (photo) => ask(SELFIE_PROMPT, photo),
  };
}

function parseDate(s) {
  const m = String(s ?? '').match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (!m) return null;
  const t = Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return Number.isFinite(t) ? t : null;
}
const words = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);

/**
 * What the AI read -> flags for staff.
 * verdict: 'pass' (nothing found), 'warn' (look closely), 'fail' (the card says male),
 * 'unreadable' (could not read the card).
 */
export function judge({ card, selfie, typedDigits, firstName, now = Date.now() }) {
  const flags = [];
  const add = (level, text) => flags.push({ level, text });
  if (!card) return { verdict: 'unreadable', flags: [{ level: 'warn', text: 'Could not read the CNIC photo. Check it by eye.' }] };

  const digits = String(card.identity_number ?? '').replace(/\D/g, '');
  const readNumber = digits.length === 13;
  const numberMatch = readNumber && typedDigits ? digits === typedDigits : null;
  const gender = String(card.gender ?? '').trim().toUpperCase().slice(0, 1) || null;
  const cardDigitFemale = readNumber ? Number(digits[12]) % 2 === 0 : null;

  if (card.is_cnic === false) add('warn', 'This does not look like the front of a CNIC.');
  if (gender === 'M') add('fail', 'The card says Gender: M.');
  else if (gender !== 'F') add('warn', 'Could not read the Gender field.');
  if (cardDigitFemale === false) add('fail', 'The number on the card ends in an odd digit (male).');
  if (!readNumber) add('warn', 'Could not read the identity number.');
  else if (numberMatch === false) add('warn', 'The number on the card is different from the number she typed.');

  const nameWords = words(card.name);
  const first = words(firstName)[0];
  const nameMatch = first && nameWords.length ? nameWords.includes(first) : null;
  if (nameMatch === false) add('warn', `The name on the card does not include "${firstName}".`);

  const dob = parseDate(card.date_of_birth);
  if (dob) {
    const age = (now - dob) / (365.25 * 86_400_000);
    if (age < 18) add('fail', 'The date of birth shows she is under 18.');
  }
  const exp = parseDate(card.date_of_expiry);
  if (exp && exp < now) add('warn', 'The card has expired.');
  if (card.photo_of_screen_or_copy === true) add('warn', 'The card photo may be of a screen, printout or photocopy.');

  if (!selfie) add('warn', 'Could not check the selfie.');
  else {
    if (Number(selfie.faces) !== 1) add('warn', `The selfie shows ${Number(selfie.faces) || 'no'} face${Number(selfie.faces) === 1 ? '' : 's'}.`);
    if (selfie.real_photo === false) add('warn', 'The selfie may be a photo of a screen, a printed photo or a card.');
  }

  const verdict = flags.some((f) => f.level === 'fail') ? 'fail' : flags.length ? 'warn' : 'pass';
  return {
    verdict, flags,
    gender, numberMatch, nameMatch,
    cardLast4: readNumber ? digits.slice(-4) : null,
  };
}
