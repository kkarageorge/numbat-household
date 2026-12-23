// Made-up data only. Run: node tests/calc.test.js
const C = require("../calc.js"); const assert = require("assert"); let n = 0;
const t = (name, f) => { f(); n++; console.log("ok -", name); };
t("window runs 6 back to the June after 12 ahead", () => {
  const W = C.windowMonths("2026-12-23"); assert.equal(W.first, "2026-06"); assert.equal(W.last, "2028-06"); assert.equal(W.cur, "2026-12");
});
t("month maths", () => { assert.equal(C.addM("2026-12", 1), "2027-01"); assert.equal(C.addM("2026-01", -1), "2025-12"); assert.equal(C.fyOf("2026-07"), 2027); assert.equal(C.mDiff("2026-11", "2027-02"), 3); });
const D = {
  today: "2026-12-10", me: {side: "kk"},
  accounts: [{id: 1, owner: "joint", role: "cash", bal: 5000}, {id: 2, owner: "kk", role: "cash", bal: 1000}, {id: 3, owner: "joint", role: "loan", bal: -300000}],
  lines: [
    {id: 1, owner: "joint", dir: "in", grp: "Pay", name: "Pay A", inCash: true, key: "j_pay"},
    {id: 2, owner: "joint", dir: "out", grp: "Home", name: "Groceries", inCash: true},
    {id: 3, owner: "joint", dir: "out", grp: "Car", name: "Car insurance", inCash: true},
    {id: 4, owner: "joint", dir: "out", grp: "Home", name: "Rates", inCash: true},
    {id: 5, owner: "kk", dir: "out", grp: "Fun", name: "Hobby", inCash: true},
    {id: 6, owner: "joint", dir: "out", grp: "Loan", name: "Interest", inCash: false},
  ],
  budget: [], actuals: [[2, "2026-12-01", 300, 4], [2, "2025-12-01", 900, 10], [4, "2026-11-01", 410, 1], [5, "2026-12-01", 50, 1]],
  plans: [{owner: "joint", m: "2027-02-01", amount: 4000, on: true}, {owner: "joint", m: "2027-03-01", amount: 999, on: false}],
};
for (let m = "2026-06"; m <= "2028-06"; m = C.addM(m, 1)) {
  D.budget.push([1, m + "-01", 6000, "decided", null, null], [2, m + "-01", 1000, "run_rate", null, null], [5, m + "-01", 100, "decided", null, null], [6, m + "-01", 1500, "decided", null, null]);
  D.budget.push([3, m + "-01", m.endsWith("-12") ? 2000 : 0, m.endsWith("-12") ? "known" : "off", null, null]);
  D.budget.push([4, m + "-01", ["09","11","01","03"].includes(m.slice(5)) ? 400 : 0, ["09","11","01","03"].includes(m.slice(5)) ? "known" : "off", null, null]);
}
t("bill paid within 15% a month later settles it; unpaid past bill is late this month", () => {
  const X = C.index(D);
  const r = C.matchBills(X.budget.get(4), X.actual.get(4), "2026-12");
  assert.equal(r.get("2026-11").amount, 0);          // paid $410 in Nov
  assert.equal(r.get("2026-12").late, true);         // Sep had no payment -> late now
  assert.equal(r.get("2026-12").amount, 400);
  assert.equal(r.get("2027-01").amount, 400);
});
const B = C.build(D, "joint");
t("joint side never includes kk lines or kk cash", () => {
  assert.ok(!B.lines.some(l => l.owner === "kk")); assert.equal(B.cashNow, 5000);
});
t("this month: a run-rate line counts only the days left (22 of 31 on 10 Dec); a decided line counts the rest of its forecast", () => {
  const g = B.lines.find(l => l.id === 2).rows.find(r => r.m === "2026-12");
  assert.equal(g.actual, 300); assert.equal(g.left, 710); assert.equal(g.outlook, 1010); assert.equal(g.lastYear, 900);
  const h = C.build(D, "mine").lines.find(l => l.id === 5).rows.find(r => r.m === "2026-12");
  assert.equal(h.left, 50); assert.equal(h.outlook, 100);
});
t("balance line: Dec = 5000 + 6000 - 710 groceries - 2000 insurance - 400 late rates; info-only interest left out", () => {
  assert.equal(B.bal[0].end, 5000 + 6000 - 710 - 2000 - 400);
});
t("switched-on plan lowers Feb, switched-off plan ignored", () => {
  const feb = B.bal.find(b => b.m === "2027-02"), mar = B.bal.find(b => b.m === "2027-03");
  assert.equal(feb.plans, 4000); assert.equal(mar.plans, 0);
});
t("lowest point found", () => { assert.ok(B.bal.every(b => b.end >= B.low.amount)); });
t("upcoming bills list the late rates and the insurance", () => {
  assert.ok(B.upcoming.some(u => u.line === "Rates" && u.late)); assert.ok(B.upcoming.some(u => u.line === "Car insurance" && u.amount === 2000));
});
t("all side adds kk cash", () => { assert.equal(C.build(D, "all").cashNow, 6000); assert.equal(C.build(D, "mine").cashNow, 1000); });
t("mortgage payoff and minimum repayment", () => {
  const m = C.minRepayment(100000, 6, 120); assert.ok(Math.abs(m - 1110.21) < 0.01);
  const p = C.payoff(100000, 6, m, "2026-12"); assert.equal(p.months, 120);
  assert.equal(C.payoff(100000, 6, 400, "2026-12").months, Infinity);
});
t("allowance splits what is left in two", () => {
  const a = C.allowance(B, {taxHold: 1000, payKeys: ["j_pay"], skipKeys: []}); assert.equal(a.left, 6000 - 1000 - (1000 + 2000 + 400)); assert.equal(a.each, a.left / 2);
});
console.log(`\n${n} passed`);
