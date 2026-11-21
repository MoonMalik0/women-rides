// Promo codes. The server checks every code (the app only shows the result), so a
// changed app can't give itself a discount.
//
// SAFE-LAUNCH: the rider pays nothing (100% off, up to PKR 400 per ride). The Captain
// still earns her full fare: she collects the rest in cash (usually PKR 0), and the
// founder pays her the covered part from the launch budget at the end of the day.
export const PROMOS = Object.freeze({
  'SAFE-LAUNCH': Object.freeze({
    code: 'SAFE-LAUNCH',
    title: 'Launch ride on us',
    percentOff: 100,
    capPkr: 400, // most we cover on one ride
    maxRides: 30, // first 30 rides in total
    perRider: 1, // one free ride per rider
    budgetPkr: 15_000, // whole launch budget (cards + rides), for the console's tracker
  }),
});

/** "safe launch", " Safe-Launch " -> "SAFE-LAUNCH" */
export const normalizeCode = (c) => String(c ?? '').trim().toUpperCase().replace(/[\s_]+/g, '-').replace(/[^A-Z0-9-]/g, '').slice(0, 24);

/** How much of `fare` the promo covers (rounded down to whole rupees). */
export function promoCover(fare, promo) {
  const f = Math.max(0, Number(fare) || 0);
  return Math.min(f, Math.floor((f * promo.percentOff) / 100), promo.capPkr);
}

/**
 * Can this rider use this code now?
 * usage = { total: rides already using it (active or done), mine: this rider's }
 * Returns { ok:true, promo } or { ok:false, code, message }.
 */
export function checkPromo(rawCode, usage) {
  const code = normalizeCode(rawCode);
  const promo = PROMOS[code];
  if (!promo) return { ok: false, code: 'promo_unknown', message: "That code isn't valid. Check the spelling on your card." };
  if (usage.mine >= promo.perRider) return { ok: false, code: 'promo_used', message: `You've already used ${code}. It's one free ride per person.` };
  if (usage.total >= promo.maxRides) return { ok: false, code: 'promo_full', message: `All ${promo.maxRides} free launch rides have been taken. Thank you for coming early!` };
  return { ok: true, promo };
}

/** What the rider pays and what's covered, for a fare. */
export function promoSplit(fare, promo) {
  const covered = promo ? promoCover(fare, promo) : 0;
  return { fare, covered, riderPays: fare - covered };
}
