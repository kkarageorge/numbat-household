// Made-up data only. Run: node tests/super.test.js
const U = require("../super.js"), L = require("../longterm.js"), assert = require("assert"); let n = 0;
const t = (name, f) => { f(); n++; console.log("ok -", name); }, near = (a, b, d = 1) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`);
const S = {fy: 2027, cap: 30000, gross: 160000, deductions: 0, employer: 20000, carry: [[2024, 4000], [2022, 8000], [2021, 9000]], ret: 7, years: 20};
t("room: cap less employer super, plus carry-forward still in date", () => { const R = U.room(S); assert.deepEqual([R.capLeft, R.total, R.expiring, R.useExpiring, R.carry.map(c => c.y)], [10000, 22000, 8000, 18000, [2022, 2024]]); });
t("employer super over the cap eats the carry-forward", () => { const R = U.room({...S, employer: 33000}); assert.deepEqual([R.capLeft, R.total, R.expiring], [0, 9000, 5000]); });
t("expiring room is lost until this year's cap is full", () => { assert.equal(U.effect(S, 8000, 6).lost, 8000); assert.equal(U.effect(S, 13000, 6).lost, 5000); assert.equal(U.effect(S, 18000, 6).lost, 0); });
t("cost, refund and what lands", () => { const E = U.effect(S, 18000, 6); near(E.refund, 7020); near(E.cost, 10980); near(E.lands, 15300); near(E.inSuper, 15300 * 1.07 ** 20); near(E.onLoan, 10980 * 1.06 ** 20); assert.equal(E.highTax, 0); assert.equal(E.over, 0); });
t("break-even return makes both sides equal", () => { const E = U.effect(S, 18000, 6), F = U.effect({...S, ret: E.breakEven}, 18000, 6); near(F.inSuper, F.onLoan, 0.01); });
t("high-income tax: an extra contribution adds none while employer super already covers the excess", () => { assert.equal(U.effect({...S, gross: 240000, employer: 28000}, 10000, 6).highTax, 0); });
t("high-income tax: 15% on the extra when income alone is well over", () => { near(U.effect({...S, gross: 300000, employer: 20000}, 10000, 6).highTax, 1500); });
t("over the room is flagged; nothing extra costs nothing", () => { assert.equal(U.effect(S, 25000, 6).over, 3000); const Z = U.effect(S, 0, 6); assert.deepEqual([Z.cost, Z.inSuper, Z.breakEven], [0, 0, null]); });
console.log(`\n${n} passed`);
