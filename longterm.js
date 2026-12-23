/* Numbat household: the long-term model, ported from the household "Loan or Living" page (05-scenario-model.md).
   Monthly, today's dollars, no inflation. Every figure comes from the settings saved in the database
   (setting "longterm"); this file holds only Australian tax rules, which are public. */
(function (root) {
"use strict";
// Resident rates from 1 Jul 2026, Medicare 2% with the low-income phase-in, 2025-26 HECS schedule.
const BRACKETS = [[18200, 0], [45000, 0.15], [135000, 0.30], [190000, 0.37], [Infinity, 0.45]];
function incomeTax(x){ let t = 0, lo = 0; for (const [hi, r] of BRACKETS){ if (x > lo) t += (Math.min(x, hi) - lo) * r; lo = hi; } return t; }
function medicare(x){ return x <= 27222 ? 0 : Math.min(0.02 * x, 0.10 * (x - 27222)); }
function taxM(x){ return x > 0 ? incomeTax(x) + medicare(x) : 0; }
function hecsDue(x){ if (x <= 67000) return 0; if (x <= 125000) return 0.15 * (x - 67000); if (x < 179286) return 8700 + 0.17 * (x - 125000); return 0.10 * x; }
function grossFromNet(net){ let lo = net, hi = net * 2.4; for (let i = 0; i < 60; i++){ const mid = (lo + hi) / 2; if (mid - taxM(mid) < net) lo = mid; else hi = mid; } return (lo + hi) / 2; }

function bGross(year, p){ if (!p.bStart || year < p.bStart) return 0; const g = p.bGross || [0]; const i = Math.min(year - p.bStart, g.length - 1); return g[i] * (i < g.length - 1 ? 1 + (p.bLoad || 0) / 100 : 1); }
function schoolCost(year, p){ const s = p.school || {}; if (year > s.end) return 0; if (year < s.switchYear) return s.now; return (year - s.year0) <= 6 ? s.primary : s.secondary; }
function living(p){ return p.expenses - p.wbMortgage - p.wbSchool; }
function minRepay(p, mort){ const i = p.rate / 1200; return mort.limit * i / (1 - Math.pow(1 + i, -mort.term)); }
function studying(y, p){ return y >= p.hecsFrom && y <= (p.bStart ? p.bStart - 1 : p.hecsFrom + 1); }
function evalSplit(s, jg, kg, pet, cap){ const jt = jg + s * pet, kt = kg + (1 - s) * pet, tj = taxM(jt), tk = taxM(kt), h = Math.min(cap, hecsDue(jt)); return {s, jt, kt, tj, tk, h}; }
function yearPlan(y, p, kg, cap, mode){
  mode = mode || p.split; const jg = bGross(y, p), pet = p.biz * 12; let best = null;
  if (mode === "b") best = evalSplit(1, jg, kg, pet, cap);
  else if (mode === "a") best = evalSplit(0, jg, kg, pet, cap);
  else if (mode === "custom") best = evalSplit(p.bShare / 100, jg, kg, pet, cap);
  else { let bs = Infinity; for (let i = 100; i >= 0; i--){ const e = evalSplit(i / 100, jg, kg, pet, cap), sc = e.tj + e.tk + 0.1 * e.h; if (sc < bs - 0.5){ bs = sc; best = e; } } }
  best.jg = jg; best.aNet = kg - taxM(kg); best.bNet = jg - taxM(jg);
  best.holdYear = best.tj + best.tk + best.h - taxM(jg) - taxM(kg);
  return best;
}
/* p = longterm settings (with rate from the mortgage setting), start = "YYYY-MM" first month, bal = loan balance today.
   mode: scenario (sliders), min (minimum only), pace (today's repayment, nothing changes). */
function simulate(p, mort, start, bal0, mode = "scenario"){
  const i = p.rate / 1200, minP = minRepay(p, mort); let bal = bal0;
  let y = +start.slice(0, 4), m = +start.slice(5, 7) - 1;
  const [hy, hm] = (p.holdUntil || "0000-01").split("-").map(Number);
  const all = []; let totalInt = 0, n = 0, payoff = -1, pot = 0, hecs = p.hecs, plan = null, planYear = null; const plans = {};
  const kg = grossFromNet(p.aTakeHome * 12);
  while (n < 480 && !(payoff >= 0 && y > (p.school || {}).end)){
    const cap = hecs + (studying(y, p) ? p.hecsNew : 0);
    if (planYear !== y){ plan = yearPlan(y, p, kg, cap); plan.cap = cap; planYear = y; plans[y] = plan; }
    if (studying(y, p)) hecs += p.hecsNew / 12;
    const hp = Math.min(hecs, plan.h / 12); hecs -= hp;
    const income = (plan.jt + plan.kt - plan.tj - plan.tk) / 12 - hp;
    const moneyIn = plan.aNet / 12 + plan.bNet / 12 + p.biz;
    const costs = living(p) + schoolCost(y, p) / 12 + p.oneoff / 12 + 2 * p.personal;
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
    all.push({y, m, t: y + (m + 1) / 12, bal: Math.max(bal, 0), interest, pay, free, extra, left: rem > 0 ? rem : 0, short: rem < 0 ? -rem : 0,
              held, paid, hp, car, carHit, moneyIn, hold: moneyIn - income, hecs, s: plan.s, jg: plan.jg, school: schoolCost(y, p) / 12,
              living: living(p), oneoff: p.oneoff / 12, personal: 2 * p.personal, top: p.top});
    if (mode === "scenario") pot += paid ? Math.max(free + minP, 0) : (rem > 0 ? rem : 0);
    if (payoff < 0 && bal <= 0.5) payoff = all.length - 1;
    m++; if (m > 11){ m = 0; y++; } n++;
  }
  return {rows: payoff >= 0 ? all.slice(0, payoff + 1) : all, all, interest: totalInt, minP, done: payoff >= 0, plans, kg,
          end: payoff >= 0 ? all[payoff] : null};
}
/* Income by year for the two people and the household, from the scenario's yearly plans. */
function incomeByYear(sc, p, from, to){
  const out = [];
  for (let y = from; y <= to; y++){
    const pl = sc.plans[y]; if (!pl) continue;
    const bNet = pl.jt - pl.tj - pl.h, aNet = pl.kt - pl.tk;
    const stage = !p.bStart || y < p.bStart ? "Studying" : (p.stages || [])[Math.min(y - p.bStart, (p.stages || [""]).length - 1)];
    const endRow = sc.all.filter(r => r.y === y).pop();
    out.push({y, stage, bSalary: pl.jg, bShare: pl.s, bBiz: pl.s * p.biz * 12, bTotal: pl.jt, bTax: pl.tj, bHecs: pl.h, bNet,
              aSalary: sc.kg, aBiz: (1 - pl.s) * p.biz * 12, aTotal: pl.kt, aTax: pl.tk, aNet,
              hNet: aNet + bNet, hTax: pl.tj + pl.tk, hecsLeft: endRow ? endRow.hecs : null});
  }
  return out;
}
function childYear(year, p){ const s = p.school || {}; const n = year - s.year0; const c = p.child || "Child";
  if (year > s.end) return `after ${c} finishes school`; if (n < 1) return year === s.year0 ? `${c} in pre-primary` : `${c} in kindy`; return `${c} in Year ${n}`; }

const api = {taxM, hecsDue, grossFromNet, simulate, incomeByYear, minRepay, schoolCost, childYear};
if (typeof module !== "undefined") module.exports = api; else root.NumbatLong = api;
})(typeof window !== "undefined" ? window : globalThis);
