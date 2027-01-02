/* Numbat household: the long-term model, ported from the household "Loan or Living" page (05-scenario-model.md).
   Monthly, today's dollars, no inflation. Every figure comes from the settings saved in the database
   (setting "longterm"); this file holds only Australian tax rules, which are public. */
(function (root) {
"use strict";
// Resident rates from 1 Jul 2026, Medicare 2% with the low-income phase-in, 2026-27 HECS schedule (ATO, read 30 Dec 2026).
const BRACKETS = [[18200, 0], [45000, 0.15], [135000, 0.30], [190000, 0.37], [Infinity, 0.45]];
function incomeTax(x){ let t = 0, lo = 0; for (const [hi, r] of BRACKETS){ if (x > lo) t += (Math.min(x, hi) - lo) * r; lo = hi; } return t; }
function medicare(x){ return x <= 27222 ? 0 : Math.min(0.02 * x, 0.10 * (x - 27222)); }
function taxM(x){ return x > 0 ? incomeTax(x) + medicare(x) : 0; }
function hecsDue(x){ if (x <= 69528) return 0; if (x <= 129717) return 0.15 * (x - 69528); if (x <= 186050) return 9028 + 0.17 * (x - 129717); return 0.10 * x; }
// From 1 July 2028 a discretionary trust pays at least 30% on its income; the person gets a credit for it, but no refund of what they can't use.
const TRUST_MIN = 0.30, TRUST_FROM = 2029;   // whole calendar years here, so from 2029
function trustTop(total, trust, y){ return y >= TRUST_FROM && trust > 0 ? Math.max(0, TRUST_MIN * trust - incomeTax(total)) : 0; }
function grossFromNet(net){ let lo = net, hi = net * 2.4; for (let i = 0; i < 60; i++){ const mid = (lo + hi) / 2; if (mid - taxM(mid) < net) lo = mid; else hi = mid; } return (lo + hi) / 2; }

/* An extra child: `kid` = {born: year}. Public figures only, read 30 Dec 2026; any of them can be set on `kid` instead.
   The second person takes the year of the birth off, so every later training step (or the first job, if still studying) comes a year later.
   Leave: 14 weeks on full pay (WA public hospital doctors) and 22 weeks of the government's Parental Leave Pay, both only once working before that year.
   Child care: five days a week for ages 1 to 4 at the WA average of $14.90 an hour, ten hours a day, less the 2026-27 subsidy for the family's income.
   Everyday costs: ANU's estimate for each child after the first. School: the same fees at the same ages as the first child. */
const KID = {paidWeeks: 14, govPay: 22 * 1004.70, living: 13000, setup: 10000, carePerDay: 149, careDays: 250};
const kidOf = p => p.kid && p.kid.born ? Object.assign({}, KID, p.kid) : null;
function careSubsidy(income){ return income >= 538520 ? 0 : Math.max(0, 90 - Math.max(0, Math.ceil((income - 88520) / 5000))) / 100; }
function firstWork(p){ const k = kidOf(p); return p.bStart && k && k.born < p.bStart ? p.bStart + 1 : p.bStart; }
function stepOf(year, p){ const k = kidOf(p), n = year - firstWork(p); return k && k.born >= p.bStart && year > k.born ? n - 1 : n; }   // years into the job; -1 or less = not working yet
function onLeave(year, p){ const k = kidOf(p); return !!(k && p.bStart && year === k.born && k.born >= p.bStart); }
function kidCost(year, p, income){
  const k = kidOf(p); if (!k || year < k.born) return 0; const age = year - k.born; if (age === 0) return k.living + k.setup;
  if (age <= 4) return k.living + (firstWork(p) && year >= firstWork(p) ? k.carePerDay * k.careDays * (1 - careSubsidy(income)) : 0);
  if (age > 17) return 0; const s = p.school || {}, y0 = k.born + 5;
  return k.living + schoolOurs(year, Object.assign({}, p, {school: Object.assign({}, s, {year0: y0, switchYear: y0 + (s.switchYear - s.year0), end: y0 + 12})}));
}
function bGross(year, p){ if (!p.bStart || year < firstWork(p)) return 0; const g = p.bGross || [0], i = Math.min(Math.max(stepOf(year, p), 0), g.length - 1), full = g[i] * (i < g.length - 1 ? 1 + (p.bLoad || 0) / 100 : 1);
  if (onLeave(year, p)){ const k = kidOf(p); return year > p.bStart ? g[i] * k.paidWeeks / 52 + k.govPay : 0; } return full; }
function schoolCost(year, p){ const s = p.school || {}; if (year > s.end) return 0; if (year < s.switchYear) return s.now; return (year - s.year0) <= 6 ? s.primary : s.secondary; }
/* The business may pay the school's fees (not after school care) from `bizSchool` to `bizSchoolTo`, and its pay may stop: `bizEnd` is the first year without it.
   `aLater` = [first year, take-home a month] when the first person's pay changes. */
function schoolOurs(year, p){ const c = schoolCost(year, p), s = p.school || {}; return p.bizSchool && year >= p.bizSchool && year <= (p.bizSchoolTo || 9999) && !(p.bizEnd && year >= p.bizEnd) ? Math.min(c, s.care || 0) : c; }
function bizPay(year, p){ return p.bizEnd && year >= p.bizEnd ? 0 : p.biz; }
function living(p){ return p.expenses - p.wbMortgage - p.wbSchool; }
function minRepay(p, mort){ const i = p.rate / 1200; return mort.limit * i / (1 - Math.pow(1 + i, -mort.term)); }
function studying(y, p){ return y >= p.hecsFrom && y <= (p.bStart ? p.bStart - 1 : p.hecsFrom + 1); }
function evalSplit(s, jg, kg, pet, cap, y){ const jt = jg + s * pet, kt = kg + (1 - s) * pet, tj = taxM(jt) + trustTop(jt, s * pet, y), tk = taxM(kt) + trustTop(kt, (1 - s) * pet, y), h = Math.min(cap, hecsDue(jt)); return {s, jt, kt, tj, tk, h}; }
function yearPlan(y, p, kg, cap, mode){
  mode = mode || p.split; const jg = bGross(y, p), pet = bizPay(y, p) * 12; let best = null;
  if (mode === "b") best = evalSplit(1, jg, kg, pet, cap, y);
  else if (mode === "a") best = evalSplit(0, jg, kg, pet, cap, y);
  else if (mode === "custom") best = evalSplit(p.bShare / 100, jg, kg, pet, cap, y);
  else { let bs = Infinity; for (let i = 100; i >= 0; i--){ const e = evalSplit(i / 100, jg, kg, pet, cap, y), sc = e.tj + e.tk + 0.1 * e.h; if (sc < bs - 0.5){ bs = sc; best = e; } } }
  best.jg = jg; best.aNet = kg - taxM(kg); best.bNet = jg - taxM(jg);
  best.holdYear = best.tj + best.tk + best.h - taxM(jg) - taxM(kg);
  return best;
}
/* p = longterm settings (with rate from the mortgage setting), start = "YYYY-MM" first month, bal = loan balance today.
   mode: scenario (sliders), min (minimum only), pace (today's repayment, nothing changes). */
function simulate(p, mort, start, bal0, mode = "scenario"){
  const i = p.rate / 1200, minP0 = minRepay(p, mort), mv = p.move && p.move.year ? p.move : null; let bal = bal0, minP = minP0;
  let y = +start.slice(0, 4), m = +start.slice(5, 7) - 1;
  const [hy, hm] = (p.holdUntil || "0000-01").split("-").map(Number);
  const all = []; let totalInt = 0, n = 0, payoff = -1, pot = 0, hecs = p.hecs, plan = null, planYear = null; const plans = {};
  const kg0 = grossFromNet(p.aTakeHome * 12), kg1 = p.aLater ? grossFromNet(p.aLater[1] * 12) : kg0;
  while (n < 480 && !(payoff >= 0 && y > Math.max((p.school || {}).end || 0, mv ? mv.year : 0))){
    const cap = hecs + (studying(y, p) ? p.hecsNew : 0);
    if (planYear !== y){ plan = yearPlan(y, p, p.aLater && y >= p.aLater[0] ? kg1 : kg0, cap); plan.kg = p.aLater && y >= p.aLater[0] ? kg1 : kg0; plan.cap = cap; plan.kid = kidCost(y, p, plan.jt + plan.kt); planYear = y; plans[y] = plan; }
    if (studying(y, p)) hecs += p.hecsNew / 12;
    const hp = Math.min(hecs, plan.h / 12); hecs -= hp;
    // a dearer home: sell this one, buy the next, and borrow the gap over 30 years; savings go in first
    let moved = 0, movedOwn = 0; if (mv && mode === "scenario" && y === mv.year && m === 0){ moved = mv.price + mv.costs - mv.worth; const own = Math.max(0, Math.min(pot, moved)); pot -= own; movedOwn = own; bal = Math.max(0, bal) + moved - own; payoff = -1;
      minP = bal * i / (1 - Math.pow(1 + i, -360)); }
    const income = (plan.jt + plan.kt - plan.tj - plan.tk) / 12 - hp;
    const moneyIn = plan.aNet / 12 + plan.bNet / 12 + bizPay(y, p);
    const costs = living(p) + schoolOurs(y, p) / 12 + plan.kid / 12 + p.oneoff / 12 + 2 * p.personal;
    const free = income - costs - minP;
    const held = y < hy || (y === hy && m < hm - 1);
    const extra = held ? Math.max(p.fixedJoint - minP, 0) : (free > 0 ? free * p.share / 100 : 0);
    const rem = free - extra;
    const lump = (m === 6 && !held) ? p.lump : 0;
    const paid = payoff >= 0; let interest = 0, pay = 0, car = 0;
    const carHit = m === 0 && y === p.carYear && p.carCost > 0;
    if (carHit && mode !== "pace"){ const fromPot = mode === "scenario" ? Math.min(pot, p.carCost) : 0; pot -= fromPot; car = p.carCost - fromPot; if (!paid) bal += car; }
    if (!paid){
      const want = mode === "min" ? minP : mode === "pace" ? (mort.paceMonthly || p.fixedJoint + p.top) : minP + extra + p.top + lump;
      interest = bal * i; pay = Math.min(bal + interest, want); bal = bal + interest - pay; totalInt += interest;
    }
    // a month that runs short comes out of savings first, then redraw
    const gap = mode === "scenario" ? Math.max(0, -(paid ? free + minP : rem)) : 0, fromSav = Math.min(pot, gap), drawn = gap - fromSav; pot -= fromSav; if (drawn){ bal += drawn; if (paid) payoff = -1; }
    all.push({minP, moved, movedOwn, drawn, pot, y, m, t: y + (m + 1) / 12, bal: Math.max(bal, 0), interest, pay, free, extra, left: rem > 0 ? rem : 0, short: rem < 0 ? -rem : 0,
              held, paid, hp, car, carHit, moneyIn, hold: moneyIn - income, hecs, s: plan.s, jg: plan.jg, school: schoolOurs(y, p) / 12, kid: plan.kid / 12,
              living: living(p), oneoff: p.oneoff / 12, personal: 2 * p.personal, top: p.top});
    if (mode === "scenario") pot += paid ? Math.max(free + minP, 0) : (rem > 0 ? rem : 0);
    if (payoff < 0 && bal <= 0.5) payoff = all.length - 1;
    m++; if (m > 11){ m = 0; y++; } n++;
  }
  if (!(payoff >= 0) && all.length && bal <= 0.5) payoff = all.length - 1;
  return {rows: payoff >= 0 ? all.slice(0, payoff + 1) : all, all, interest: totalInt, minP: minP0, done: payoff >= 0, plans, kg: kg0,
          end: payoff >= 0 ? all[payoff] : null};
}
/* Income by year for the two people and the household, from the scenario's yearly plans. */
function incomeByYear(sc, p, from, to){
  const out = [];
  for (let y = from; y <= to; y++){
    const pl = sc.plans[y]; if (!pl) continue;
    const bNet = pl.jt - pl.tj - pl.h, aNet = pl.kt - pl.tk;
    const stage = !p.bStart || y < firstWork(p) ? "Studying" : onLeave(y, p) ? "Parental leave" : (p.stages || [])[Math.min(stepOf(y, p), (p.stages || [""]).length - 1)];
    const endRow = sc.all.filter(r => r.y === y).pop();
    out.push({y, stage, bSalary: pl.jg, bShare: pl.s, bBiz: pl.s * bizPay(y, p) * 12, bTotal: pl.jt, bTax: pl.tj, bHecs: pl.h, bNet,
              aSalary: pl.kg, aBiz: (1 - pl.s) * bizPay(y, p) * 12, aTotal: pl.kt, aTax: pl.tk, aNet,
              hNet: aNet + bNet, hTax: pl.tj + pl.tk, hecsLeft: endRow ? endRow.hecs : null});
  }
  return out;
}
function childYear(year, p){ const s = p.school || {}; const n = year - s.year0; const c = p.child || "Child";
  if (year > s.end) return `after ${c} finishes school`; if (n < 1) return year === s.year0 ? `${c} in pre-primary` : `${c} in kindy`; return `${c} in Year ${n}`; }

/* What each choice does (KK 28 Dec 2026). A choice is either part of the plan (on unless switched off) or something to try (off until
   switched on). `state` holds only what was switched by hand: {id: true/false}. */
function choices(p){
  const s = p.school || {}, c = p.child || "Child", b = (p.people || {}).b || "Person B", $ = n => "$" + Math.round(n).toLocaleString("en-AU"), L = [];
  if (p.carCost > 0) L.push({id: "car", plan: true, name: `Replacing the car in ${p.carYear}, ${$(p.carCost)}`, off: q => Object.assign({}, q, {carCost: 0})});
  if (s.end && s.switchYear <= s.end) L.push({id: "school", plan: true, name: `${c} moving to the dearer school in ${s.switchYear}`, off: q => Object.assign({}, q, {school: Object.assign({}, q.school, {switchYear: s.end + 1})})});
  if (kidOf(p)) L.push({id: "kid", plan: true, name: `An extra child in ${p.kid.born}`, off: q => Object.assign({}, q, {kid: null})});
  if (p.oneoff > 0) L.push({id: "oneoff", plan: true, name: `Extraordinary spending, ${$(p.oneoff)} a year`, off: q => Object.assign({}, q, {oneoff: q.oneoff - p.oneoff})});
  if (p.share > 0) L.push({id: "share", plan: true, name: `Putting ${p.share}% of spare cash into the loan`, off: q => Object.assign({}, q, {share: 0})});
  if (p.lump > 0) L.push({id: "lump", plan: true, name: `Lump sum of ${$(p.lump)} each July`, off: q => Object.assign({}, q, {lump: 0})});
  L.push({id: "trip", name: "A $10,000 holiday every year", on: q => Object.assign({}, q, {oneoff: (q.oneoff || 0) + 10000})},
    {id: "personal", name: "$250 a month less personal money, each", on: q => Object.assign({}, q, {personal: q.personal - 250})},
    {id: "joint", name: "$500 a month less joint spending", on: q => Object.assign({}, q, {expenses: q.expenses - 500})},
    {id: "rate", name: "Interest rate 1% higher", on: q => Object.assign({}, q, {rate: q.rate + 1})});
  if (p.bStart) L.push({id: "later", name: `${b} starting work a year later`, on: q => Object.assign({}, q, {bStart: q.bStart + 1})});
  return L;
}
const isOn = (c, state) => c.id in (state || {}) ? !!state[c.id] : !!c.plan;
function applyChoices(p, state, list){ return (list || choices(p)).reduce((q, c) => isOn(c, state) ? (c.on ? c.on(q) : q) : (c.off ? c.off(q) : q), p); }
/* Cash put aside, less the loan and HECS still owing, at the end of year y. Every dollar in or out counts, so choices compare fairly even when
   one is paid from savings and never touches the loan. Savings earn nothing here. */
function position(sim, p, y){
  let cash = 0, last = null;
  for (const r of sim.all){ if (r.y > y) break; last = r;
    cash += r.free + r.minP + r.drawn - r.movedOwn - (r.pay - Math.min(r.top || 0, r.pay)) - (r.carHit ? p.carCost - (r.paid ? 0 : r.car) : 0); }
  return last ? cash - last.bal - last.hecs : 0;
}
/* Each choice against the same plan without it, everything else as switched now. Biggest first.
   months: later (+) or sooner (-) the loan is gone; null when one side never clears it. worth: better (+) or worse (-) off by the end of year y. */
function choiceEffects(p, mort, start, bal, state, y){
  const list = choices(p), run = st => { const q = applyChoices(p, st, list), sim = simulate(q, mort, start, bal); return {n: sim.done ? sim.rows.length : null, int: sim.interest, pos: position(sim, q, y)}; };
  return list.map(c => { const a = run(Object.assign({}, state, {[c.id]: true})), z = run(Object.assign({}, state, {[c.id]: false}));
    return {id: c.id, name: c.name, plan: !!c.plan, on: isOn(c, state), months: a.n != null && z.n != null ? a.n - z.n : null, interest: a.n != null && z.n != null ? a.int - z.int : null, worth: a.pos - z.pos};
  }).sort((a, b) => Math.abs(b.worth) - Math.abs(a.worth));
}
/* The strategy page (30 Dec 2026): one plan in numbers. `phases` = [{from, to}] in whole years. Spare is what's left each month after costs, tax and the
   bank's minimum repayment, while there is a loan. Worth is cash put aside plus the home, less the loan and HECS, at the end of year y. Super is left out. */
function outline(p, mort, start, bal, phases, y){
  const sim = simulate(p, mort, start, bal), avg = (a, b) => { const r = sim.all.filter(x => x.y >= a && x.y <= b); return r.length ? r.reduce((t, x) => t + x.free + (x.paid ? x.minP : 0), 0) / r.length : null; };
  const endOf = yr => { const r = sim.all.filter(x => x.y <= yr).pop(); return r ? r.bal : null; }, home = p.move && p.move.year && p.move.year <= y ? p.move.price : p.homeWorth || 0;
  return {sim, end: sim.end, phases: (phases || []).map(f => ({spare: avg(f.from, f.to), loan: endOf(f.to)})), drawn: sim.all.filter(x => x.y <= y).reduce((t, x) => t + x.drawn, 0), worth: position(sim, p, y) + home};
}
/* The dates that matter, in order: [{y, m (0-11, or null for the year only), text, main}] */
function keyDates(sim, p){
  const s = p.school || {}, c = p.child || "Child", b = (p.people || {}).b || "Person B", out = [], a0 = sim.all[0], add = (y, m, text, main) => { if (a0 && (y > a0.y || y === a0.y && (m == null || m >= a0.m))) out.push({y, m, text, main: !!main}); };
  if (p.holdUntil && p.share > 0){ const [y, m] = p.holdUntil.split("-").map(Number); add(y, m - 1, "Spare cash starts going into the loan"); }
  if (p.bStart) add(firstWork(p), null, `${b} starts work`);
  if (kidOf(p)){ add(p.kid.born, null, "Extra child born"); add(p.kid.born + 5, null, "Extra child starts school"); }
  if (p.carCost > 0) add(p.carYear, null, "Car replaced");
  if (s.end){ if (s.switchYear <= s.end) add(s.switchYear, null, `${c} moves to the dearer school`); if (s.year0 + 7 <= s.end && s.switchYear !== s.year0 + 7) add(s.year0 + 7, null, `${c} starts high school`); add(s.end, 11, `${c} finishes school`); }
  const h = sim.all.find((r, i) => i && r.hecs <= 0.5 && sim.all[i - 1].hecs > 0.5); if (h) add(h.y, h.m, "HECS paid off");
  if (sim.end) add(sim.end.y, sim.end.m, "Home loan gone", true);
  return out.sort((x, y) => x.y - y.y || (x.m ?? -1) - (y.m ?? -1));
}

/* What can be drawn back out of the loan. The bank lets the balance sit no higher than its own minimum schedule, so redraw is that schedule less what is
   owed. `mort.redraw` = {amt, bal, at, floor}: the amount the bank showed, the balance and date it was read with, and the least to keep.
   The schedule moves once a month, when the bank charges interest (or on the day of the reading when there are no loan rows). Returns null without a reading. An estimate between readings.
   Some of it is not spare (KK 2 Jan 2027): money only parked there (`mort.redraw.held`, words to find in the loan's rows), and payments already made towards
   the monthly repayment that is not due yet (`mort.redraw.paid`, same), which the next due date uses up. `spare` is what is left: the rainy day reserve.
   `loanRows` = [date, amount, text, is it the interest charge]. */
function monthsSince(at, today){ const [y, m, d] = at.split("-").map(Number), [Y, Mo, Da] = today.split("-").map(Number), last = new Date(Date.UTC(Y, Mo, 0)).getUTCDate(); return Math.max(0, (Y - y) * 12 + Mo - m - (Da < Math.min(d, last) ? 1 : 0)); }
function redraw(p, mort, today, bal, sim, loanRows = []){
  const R = mort.redraw; if (!R || !R.at) return null;
  const has = (word, text) => !!word && new RegExp("\\b" + word.replace(/[^\w ]/g, "") + "\\b", "i").test(text || ""), sum = rows => rows.reduce((t, r) => t + +r[1], 0);
  const charges = loanRows.filter(r => r[3]).map(r => r[0]).sort(), from = charges[charges.length - 1] || null;
  const held = Math.max(0, sum(loanRows.filter(r => !r[3] && has(R.held, r[2]))));
  const ahead = from ? Math.min(minRepay({rate: mort.rate}, mort), Math.max(0, sum(loanRows.filter(r => !r[3] && r[0] >= from && has(R.paid, r[2]))))) : 0;
  const step = (v, q) => Math.max(0, v * (1 + q.rate / 1200) - minRepay(q, mort)); let sched = R.amt + R.bal;
  for (let n = from ? charges.filter(d => d > R.at).length : monthsSince(R.at, today); n > 0; n--) sched = step(sched, {rate: mort.rate});
  const now = sched - bal, tied = held + ahead, spare = now - tied, rows = []; let low = {red: spare, y: null, m: null};
  for (const r of sim.rows){ if (r.moved || r.bal <= 0.5) break; sched = step(sched, p); const x = {y: r.y, m: r.m, t: r.t, red: sched - r.bal - tied, carHit: r.carHit}; rows.push(x); if (x.red < low.red) low = x; }
  return {now, held, ahead, spare, from, rows, low, floor: +R.floor || 0, saves: Math.max(0, now) * p.rate / 100, at: R.at, amt: R.amt};
}

const api = {redraw, monthsSince, kidCost, careSubsidy, firstWork, bGross, outline, trustTop, choices, applyChoices, choiceEffects, keyDates, position, taxM, hecsDue, grossFromNet, simulate, incomeByYear, minRepay, schoolCost, childYear};
if (typeof module !== "undefined") module.exports = api; else root.NumbatLong = api;
})(typeof window !== "undefined" ? window : globalThis);
