// The long-term choices and key dates, with made-up figures.
const L = require("../longterm.js"), assert = require("assert"); let n = 0;
const t = (name, f) => { f(); n++; console.log("ok -", name); };
const P = {personal: 3000, share: 60, lump: 0, expenses: 10000, wbMortgage: 3200, wbSchool: 1000, oneoff: 0, bStart: 2029, split: "best", bShare: 50, carYear: 2029, carCost: 50000,
  aTakeHome: 10000, biz: 9000, top: 0, fixedJoint: 3200, holdUntil: "2027-07", hecs: 30000, hecsNew: 12000, hecsFrom: 2027, bLoad: 0, rate: 6,
  bGross: [90000, 100000, 110000, 125000, 135000, 145000, 150000, 185000, 195000, 340000], child: "Kid", people: {a: "Alex", b: "Bea"}, school: {now: 12000, switchYear: 2031, primary: 25000, secondary: 35000, year0: 2027, end: 2038}};
const M = {limit: 450000, term: 280, paceMonthly: 3200}, S = ["2026-12", 400000], fx = (st, p = P) => Object.fromEntries(L.choiceEffects(p, M, ...S, st, 2038).map(c => [c.id, c]));
t("nothing switched leaves the plan alone", () => assert.deepEqual(L.applyChoices(P, {}), P));
t("every dollar is counted: cash out equals the choice plus the extra interest", () => { const e = fx({});
  assert.ok(Math.abs(e.car.worth + 50000 + e.car.interest) < 1); assert.ok(Math.abs(e.trip.worth + e.trip.interest + 10000 / 12 * 145) < 1, e.trip.worth); });
t("costs are worse and later, savings better and sooner", () => { const e = fx({}); for (const id of ["car", "school", "trip", "rate"]) assert.ok(e[id].worth < 0 && e[id].months >= 0, id); for (const id of ["share", "personal", "joint"]) assert.ok(e[id].worth > 0 && e[id].months < 0, id); });
t("biggest first", () => { const w = L.choiceEffects(P, M, ...S, {}, 2038).map(c => Math.abs(c.worth)); assert.deepEqual(w, [...w].sort((a, b) => b - a)); });
t("a switch changes what is on, and the effect of the others", () => { const e = fx({car: false, rate: true}); assert.equal(e.car.on, false); assert.equal(e.rate.on, true); assert.notEqual(Math.round(e.trip.interest), Math.round(fx({}).trip.interest)); });
t("an effect is the plan with it less the plan without it", () => { const run = st => L.simulate(L.applyChoices(P, st), M, ...S); assert.equal(fx({}).car.months, run({}).rows.length - run({car: false}).rows.length); });
t("a car paid for from savings still costs its price", () => { const p = {...P, share: 10, carYear: 2033}, e = fx({}, p); assert.ok(e.car.worth <= -49999, e.car.worth); });
t("no car, no car choice", () => assert.ok(!("car" in fx({}, {...P, carCost: 0}))));
t("key dates in order, with the loan", () => { const d = L.keyDates(L.simulate(P, M, ...S), P), at = d.map(e => e.y * 12 + (e.m ?? -1)); assert.deepEqual(at, [...at].sort((a, b) => a - b)); assert.ok(d.some(e => e.main && /loan gone/.test(e.text)) && d.some(e => /Bea starts work/.test(e.text)) && d.some(e => /HECS/.test(e.text))); });
t("dates already past are left out", () => assert.ok(!L.keyDates(L.simulate(P, M, "2029-03", 400000), {...P}).some(e => e.y < 2029)));
const Q = {...P, share: 100, homeWorth: 800000}, F = [{from: 2027, to: 2028}, {from: 2029, to: 2033}], out = p => L.outline({...Q, ...p}, M, ...S, F, 2038);
t("business pay stopping takes the school fees it paid with it", () => { const a = out({bizSchool: 2027}), z = out({bizSchool: 2027, bizEnd: 2029}); assert.equal(a.phases[0].spare, z.phases[0].spare); assert.ok(z.phases[1].spare < a.phases[1].spare - 5000); });
t("the business paying school helps, and only for the years it does", () => { assert.ok(out({bizSchool: 2027}).worth > out({bizSchool: 2027, bizSchoolTo: 2027}).worth && out({bizSchool: 2027, bizSchoolTo: 2027}).worth > out({}).worth); });
t("a month that runs short is drawn, not lost", () => { const r = out({bizEnd: 2027}); assert.ok(r.drawn > 0); assert.ok(r.phases[0].loan > S[1]); });
t("every dollar is counted when money runs short", () => { const p = {...Q, bizEnd: 2027, school: {...P.school}}, s = L.simulate(p, M, ...S), rows = s.all.filter(r => r.y <= 2038), cash = rows.reduce((t, r) => t + r.free + r.minP, 0) - S[1] - rows.reduce((t, r) => t + r.interest, 0) - p.carCost - rows[rows.length - 1].hecs; assert.ok(rows.length && Math.abs(L.position(s, p, 2038) - cash) < 1, `${L.position(s, p, 2038)} ${cash}`); });
t("a dearer home costs its buying costs and interest, no more", () => { const mv = {year: 2031, price: 1200000, worth: 800000, costs: 80000}, a = out({}), z = out({move: mv}), end = s => s.sim.all.filter(r => r.y <= 2038).reduce((t, r) => t + r.interest, 0); assert.ok(Math.abs(a.worth - z.worth - 80000 - (end(z) - end(a))) < 1, a.worth - z.worth); });
t("a later pay rise for the first person counts from its year", () => { const a = out({}), z = out({aLater: [2029, 12000]}); assert.equal(a.phases[0].spare, z.phases[0].spare); assert.ok(z.phases[1].spare > a.phases[1].spare + 1000); });
t("the 30% trust tax bites only when the person's own tax is lower", () => { assert.equal(L.trustTop(115000, 115000, 2028), 0); assert.ok(Math.abs(L.trustTop(115000, 115000, 2029) - (34500 - 25020)) < 1); assert.equal(L.trustTop(210000, 115000, 2029), 0); });
console.log(n + " passed");
