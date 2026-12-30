// Made-up data only. Run: node tests/calc.test.js
const C = require("../calc.js"); const assert = require("assert"); let n = 0;
const t = (name, f) => { f(); n++; console.log("ok -", name); };
t("window runs 6 back to 12 ahead", () => {
  const W = C.windowMonths("2026-12-23"); assert.equal(W.first, "2026-06"); assert.equal(W.last, "2027-12"); assert.equal(W.months.length, 19); assert.equal(W.cur, "2026-12");
});
t("register: one line, last 12 months, refunds taken off", () => {
  const R = C.register({today: "2026-12-27", txns: [[1,"2026-12-26",-50,"A",1,4],[2,"2026-12-01",20,"Refund",1,4],[3,"2025-12-28",-5,"B",1,4],[4,"2025-12-27",-9,"Too old",1,4],[5,"2026-12-02",-7,"Other line",1,5]]}, {id: 4, dir: "out"});
  assert.equal(R.rows.length, 3); assert.equal(R.total, 35);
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
t("subscription checker: steady monthly payee found, price rise and stop flagged, shopping and transfers left out", () => {
  const day = 864e5, t0 = new Date("2026-12-23T00:00:00").getTime(), d = n => new Date(t0 - n * day).toISOString().slice(0, 10);
  const tx = [];
  for (let k = 0; k < 10; k++) tx.push([k, d(3 + k * 30), k === 0 ? -24 : -20, "V1234 01/12 STREAMCO.COM SYDNEY AUS", 1, 5, "rule", false]);
  for (let k = 0; k < 6; k++) tx.push([100 + k, d(80 + k * 30), -9.5, "CLOUDBOX", 1, 5, "rule", false]);
  for (let k = 0; k < 40; k++) tx.push([200 + k, d(k * 3), -(30 + (k * 53) % 200), "BIGSHOP " + k, 1, 5, "rule", false]);
  for (let k = 0; k < 8; k++) tx.push([300 + k, d(k * 30), -500, "ONLINE 123 Linked Acc Trns", 1, null, "rule", false]);
  for (let k = 0; k < 8; k++) tx.push([400 + k, d(k * 30), -800, "SAVINGS MOVE", 1, null, "pair", true]);
  const r = C.findRecurring(tx, "2026-12-23");
  const s = r.find(x => x.key === "STREAMCO");
  assert.ok(s); assert.equal(s.rhythm, "Monthly"); assert.equal(s.usual, 20); assert.equal(Math.round(s.yearly), 288); assert.ok(s.flags.includes("up"));
  const c = r.find(x => x.key === "CLOUDBOX"); assert.ok(c && c.flags.includes("stopped") && c.yearly === 0);
  assert.ok(!r.some(x => /BIGSHOP|ONLINE|LINKED|SAVINGS/.test(x.key)));
  assert.equal(C.findRecurring(tx, "2026-12-23", line => line === 5).length, 0);
});
t("allowance splits what is left in two", () => {
  const a = C.allowance(B, {taxHold: 1000, payKeys: ["j_pay"], skipKeys: []}); assert.ok(Math.abs(a.left - (6000 - 1000 - (1000 + 2000 / 12 + 4 * 400 / 12))) < 0.01);
  const hold = x => -C.allowance(B, {taxHold: 1000, taxLater: x, payKeys: [], skipKeys: []}).steps[1][1];
  assert.equal(hold([["2000-01-01", 700]]), 700); assert.equal(hold([["2999-01-01", 700]]), 1000);
  // yearly bills count as a twelfth
  assert.equal(a.each, a.left / 2);
});
t("a transfer between the two sides moves each side's cash, is never spending, and cancels in All", () => {
  const E = JSON.parse(JSON.stringify(D));
  E.lines.push({id: 21, owner: "joint", dir: "out", grp: "Allowances", name: "To A", inCash: true, transfer: true, twin: 22}, {id: 22, owner: "kk", dir: "in", grp: "In", name: "From joint", inCash: true, transfer: true, twin: 21});
  for (let m = "2026-06"; m <= "2028-06"; m = C.addM(m, 1)) for (const id of [21, 22]) E.budget.push([id, m + "-01", 700, "decided", null, null]);
  const last = S => S.bal[S.bal.length - 1].end, k = B.bal.length;
  for (const [side, sign] of [["joint", -1], ["mine", 1], ["all", 0]]){
    const a = C.build(D, side), b = C.build(E, side);
    assert.ok(Math.abs(last(b) - last(a) - sign * 700 * k) < 0.01, side);
    assert.equal(b.thisMonth.forecast, a.thisMonth.forecast); assert.ok(!b.groups.some(g => g.grp === "Allowances"));
  }
  assert.equal(C.build(E, "all").bal[1].inn, C.build(D, "all").bal[1].inn);
});
t("goals count own purchases by line or payee, with clear days since the last one", () => {
  const G = {today: "2027-01-10", lines: [{id: 1, owner: "kk"}, {id: 2, owner: "joint"}, {id: 3, owner: "kk"}], txns: [
    [1, "2027-01-04", -10, "TEAPOT SHOP", 9, 1, "rule", false], [2, "2027-01-05", -99, "TEAPOT SHOP", 9, 2, "rule", false], [3, "2027-01-04", -1, "Teapot fee", 9, 1, "fee", false],
    [4, "2026-06-01", -20, "teapot shop", 9, 1, "rule", false], [5, "2026-05-01", 20, "TEAPOT SHOP", 9, 1, "rule", false], [6, "2025-12-31", -7, "TEAPOT SHOP", 9, 1, "rule", false], [7, "2026-07-01", -30, "KITE", 9, 3, "rule", false]]};
  const [a, b, c] = C.goals(G, [{name: "No teapots", match: "teapot", from: "2027-01-01"}, {name: "No kites", line: 3, from: "2027-01-01"}, {name: "Later", line: 3, from: "2027-02-01"}, {name: "Bad"}], "kk");
  assert.deepEqual([a.since, a.before, a.streak, a.last], [{n: 1, spent: 10}, {n: 1, spent: 20}, 6, "2027-01-04"]);
  assert.deepEqual([b.since.n, b.before.n, b.streak], [0, 1, 10]); assert.equal(c.started, false);
  G.txns.push([8, "2027-01-08", -5, "EFTPOS 08/01 08:15TEA ROOM", 9, 3, "rule", false], [9, "2027-01-09", -5, "EFTPOS 09/01 12:15TEA ROOM", 9, 3, "rule", false], [10, "2027-01-09", -5, "EFTPOS 09/01 08:15KITE", 9, 1, "rule", false]);
  const [e] = C.goals(G, [{name: "Early", match: "kite", early: "10:30", lines: [3], from: "2027-01-01"}], "kk"); assert.deepEqual([e.since, e.before, e.last], [{n: 1, spent: 5}, {n: 1, spent: 30}, "2027-01-08"]);
  const [m] = C.goals(G, [{name: "Two lines", lines: [1, 3], from: "2027-01-01"}], "kk"); assert.deepEqual([m.since, m.before], [{n: 4, spent: 25}, {n: 2, spent: 50}]);
  G.accounts = [{id: 9, owner: "kk"}, {id: 8, owner: "joint"}]; G.txns.push([12, "2027-01-02", -6, "MUG", 8, 3, "rule", false], [13, "2027-01-02", -6, "MUG", 8, 2, "rule", false]);
  const [j] = C.goals(G, [{name: "Right card", paidBy: "joint", from: "2027-01-01"}], "kk"); assert.deepEqual([j.since, j.streak], [{n: 1, spent: 6}, 8]);
  G.budget = [[1, "2026-12-01", 9, "decided"], [1, "2027-01-01", 40, "decided"], [1, "2027-02-01", 50, "decided"]]; G.txns.push([11, "2027-01-09", 4, "TEAPOT SHOP", 9, 1, "rule", false]);
  const [y] = C.goals(G, [{name: "Cap", line: 1, limit: 300, from: "2027-01-01"}], "kk"); assert.deepEqual([y.since.spent, y.planned, y.limit, y.before.spent], [12, 40, 300, 0]);
  assert.equal(C.goals(G, undefined, "kk").length, 0);
});
t("transfers: weekly steps follow the month, what's left is shared, later amounts apply", () => {
  const T = [{id: "p", amt: 1000, kids: [{id: "tax", amt: 400, later: [["2027-07", 200]]}, {id: "a", rest: 1}, {id: "b", rest: 1}]}, {id: "q", amt: 1000, kids: [{id: "w", amt: 240, week: 3}]}];
  assert.equal(C.dowCount("2027-01", 3), 4); assert.equal(C.dowCount("2027-03", 3), 5);
  const [p, q] = C.flow(T, "2027-03"); assert.deepEqual(p.kids.map(k => k.total), [400, 300, 300]); assert.deepEqual([q.kids[0].total, q.gap], [1200, -200]);
  assert.deepEqual(C.flow(T, "2027-07")[0].kids.map(k => k.total), [200, 400, 400]); assert.equal(C.flow(T, "2027-01")[1].gap, 40);
});
t("transfers: five weeks between pays need a top-up, paid on the Friday before a weekend", () => {
  { const [w] = C.flow([{id: "w", amt: 1040, wk: true, kids: [{id: "x", amt: 300, wk: 3}, {id: "y", rest: 1}]}], "2027-03"); assert.deepEqual([w.perWeek, w.kids[0].perWeek, w.kids[1].perWeek], [240, 100, null]); }
  { const f = C.flow([{id: "a", amt: 100, name: "A", kids: [{id: "h", rest: 1, plus: "t", kids: [{id: "x", amt: 90}, {id: "y", rest: 1}]}]}, {id: "b", amt: 50, name: "B", kids: [{id: "t", amt: 20}, {id: "z", rest: 1}]}], "2027-03"), hh = f[0].kids[0]; assert.deepEqual([hh.total, hh.joined.from, hh.kids[1].total, f[1].kids[1].total], [120, "B", 30, 30]); }
  assert.deepEqual(C.periods([{id: "a", kids: [{id: "b", later: [["2027-07", 1]]}]}], "2027-01", "2027-12"), [["2027-01", "2027-06"], ["2027-07", "2027-12"]]); assert.equal(C.periods([{id: "a", week: 5}], "2027-01", "2027-12").length, 12);
  { const DD = {me: {side: "kk"}, lines: [[1, "joint"], [2, "joint"], [3, "kk"], [4, "joint"]].map(([id, owner]) => ({id, owner, code: "X" + id, dir: "out"})), budget: [[1, "2027-01-01", 5, "decided"], [2, "2027-01-01", 5, "decided"], [3, "2027-01-01", 5, "decided"], [4, "2027-01-01", 5, "off"]]};
    const m = C.paysFor(DD, [{id: "a", pays: [1], kids: [{id: "b", pays: "rest"}, {id: "c", pays: "rest", mine: true}, {id: "d"}]}], "2027-01", "2027-12"); assert.deepEqual([...m].map(([k, v]) => [k, v.map(l => l.id)]), [["a", [1]], ["b", [2]], ["c", [3]]]); }
  { // account balances ahead: a pay on the 15th (or the Friday before), weekly payouts, one yearly bill and an even cost
    const ms = Array.from({length: 13}, (_, i) => C.addM("2026-12", i)), lines = [{id: 1, owner: "joint", dir: "out", name: "Rates", code: "J1"}, {id: 2, owner: "joint", dir: "out", name: "Food", code: "J2"}, {id: 3, owner: "kk", dir: "out", name: "Fun", code: "M3"}];
    const DD = {today: "2026-12-29", me: {side: "kk"}, lines, accounts: [["H", 500], ["B", 40], ["C", -100, "card"], ["P", 0, "cash", "kk"]].map(([id, bal, role = "cash", owner = "joint"]) => ({id, label: id, bal, role, owner, balDate: "2026-12-28"})),
      budget: ms.flatMap(m => [[1, m + "-01", m === "2027-03" ? 900 : 0, m === "2027-03" ? "decided" : "off"], [2, m + "-01", 300, "decided"], [3, m + "-01", 30, "decided"]]), actuals: [], txns: [[9, "2026-03-06", -880, "RATES", "C", 1, "rule", false]]};
    const plan = [{id: "pay", amt: 720, name: "Pay", kids: [{id: "h", acct: "H", rest: 1, name: "Hold", kids: [{id: "c", acct: "C", amt: 520, wk: true, name: "Card", pays: "rest"}, {id: "b", acct: "B", rest: 1, name: "Bills", pays: [1]}]}]}];
    const r = Object.fromEntries(C.accountsAhead(DD, plan, {pay: {pay: 15}, weekday: 3}, "joint").map(a => [a.id, a]));
    for (const a of [...Object.values(r).filter(a => a.planned), C.accountsTogether(Object.values(r), DD.today)]){   // the list adds up from row to row, and nothing the chart takes out is missing (KK 29 Dec 2026)
      const rows = C.moveRows(a); let b = a.bal; rows.forEach(e => { b += e.amt; assert.ok(Math.abs(b - e.bal) < 1); }); assert.ok(Math.abs(a.ev.reduce((x, e) => x + e.amt, 0) - rows.reduce((x, e) => x + e.amt, 0)) < 1); }
    for (const a of Object.values(r).filter(a => a.planned)){ const M = C.monthRows(a); let b = a.bal; for (const x of M){ assert.ok(Math.abs(b - x.open) < 1); b += x.in - x.out; assert.ok(Math.abs(b - x.end) < 1); assert.ok(x.low <= x.end); } const L = C.monthLines(a); M.forEach((x, i) => ["in", "out"].forEach(d => assert.ok(Math.abs(L.filter(l => l.dir === d).reduce((t, l) => t + l.v[i], 0) - x[d]) < 0.01))); assert.equal(Math.min(...M.map(x => x.low)), Math.min(...a.series.map(x => x[1]))); }   // by month: in less out gives the closing balance, and the lowest day is kept
    assert.ok(Object.values(r).some(a => C.moveRows(a).some(e => e.parts))); assert.ok(Object.values(r).every(a => C.moveRows(a).every(e => !e.parts || e.parts.length === 1)));
    { const t = C.accountsTogether(Object.values(r), DD.today), on = Object.values(r).filter(a => a.planned), last = on.reduce((x, a) => x + a.series[a.series.length - 1][1], 0);   // together: the balances add up, and moves between the accounts are gone
      assert.ok(Math.abs(t.bal - on.reduce((x, a) => x + a.bal, 0)) < 0.01); assert.ok(Math.abs(t.series[t.series.length - 1][1] - last) < 1, `${t.series[t.series.length - 1][1]} vs ${last}`); assert.ok(t.ev.length && t.ev.every(e => !on.some(a => a.id === e.other))); }
    assert.equal(r.P, undefined);                                                   // the private account never shows on Joint
    assert.deepEqual(r.B.first, {d: "2027-03-06", bal: -460}); assert.equal(r.B.state, "short"); assert.equal(Math.round(r.B.extra), 230); assert.equal(r.B.why[0].what, "Rates");   // 40 + 200 x 2 - 900, on last year's day
    assert.equal(r.H.ev.filter(e => e.amt === -120 && e.t < Date.parse("2027-01-15")).length, 3); assert.equal(r.H.ev.find(e => e.amt === 720).t, Date.parse("2027-01-15")); assert.equal(r.H.ev.filter(e => e.amt === 720)[1].t, Date.parse("2027-02-15"));
    assert.equal(r.H.ev.filter(e => e.amt === 720)[4].t, Date.parse("2027-05-14"));   // the 15th is a Saturday
    assert.equal(r.H.label, "Hold"); assert.equal(r.H.bank, "H");   // the plan's name, with the bank's beside it
    { const d = C.accountsAhead(DD, [{id: "pay", amt: 720, name: "Pay", kids: [{id: "h", acct: "H", rest: 1, name: "H", kids: [{id: "c", acct: "C", amt: 520, auto: true, day: 25, name: "Card"}]}]}], {pay: {pay: 15}}, "joint").find(a => a.id === "H"); assert.deepEqual(d.ev.slice(0, 2).map(e => [new Date(e.t).toISOString().slice(0, 10), e.amt]), [["2027-01-15", 720], ["2027-01-25", -520]]); assert.equal(d.bank, undefined); }   // cleared on its due date
    { // an account that starts in July pays for nothing before July; the card does
      const K = C.accountsAhead(DD, [{id: "pay", amt: 720, name: "Pay", kids: [{id: "h", acct: "H", rest: 1, kids: [{id: "c", acct: "C", amt: 520, pays: "rest"}, {id: "b", acct: "B", amt: 0, later: [["2027-07", 300]], pays: [2]}]}]}], {pay: {pay: 15}}, "joint"), b = K.find(a => a.id === "B"), c = K.find(a => a.id === "C"), J = Date.parse("2027-07-01"), food = a => a.ev.filter(e => e.amt < 0 && e.line === 2);
      assert.ok(food(b).length && food(b).every(e => e.t >= J)); assert.ok(food(c).length && food(c).every(e => e.t < J)); }
    { // money that isn't pay lands in the account that gets it: on last year's day, else the month's last day, and never this month's
      const G = {...DD, lines: [...lines, {id: 9, owner: "joint", dir: "in", name: "Presents", code: "J9"}], budget: [...DD.budget, ["2026-12", 50], ["2027-05", 100], ["2027-08", 70]].map(b => b.length === 2 ? [9, b[0] + "-01", b[1], "decided"] : b), txns: [...DD.txns, [10, "2026-05-21", 90, "X", "B", 9, "rule", false]]};
      const gets = JSON.parse(JSON.stringify(plan)); gets[0].kids[0].kids[1].gets = [9]; const b = C.accountsAhead(G, gets, {pay: {pay: 15}, weekday: 3}, "joint").find(a => a.id === "B"), g = b.ev.filter(e => e.line === 9);
      assert.deepEqual(g.map(e => [new Date(e.t).toISOString().slice(0, 10), e.amt]), [["2027-05-21", 100], ["2027-08-31", 70]]);
      assert.ok(Math.abs(b.series.at(-1)[1] - r.B.series.at(-1)[1] - 170) < 0.01); assert.equal(C.monthLines(b).find(l => l.line === 9).dir, "in"); }
    { // a card paid by its statement: each payment is what was owed on the 11th, taken from the payer too, and the next one covers the rest
      const L = C.accountsAhead(DD, [{id: "pay", amt: 720, name: "Pay", kids: [{id: "h", acct: "H", rest: 1, name: "H", kids: [{id: "c", acct: "C", amt: 520, auto: true, day: 25, stmt: 11, name: "Card", pays: "rest"}]}]}], {pay: {pay: 15}}, "joint"), c = L.find(a => a.id === "C"), h = L.find(a => a.id === "H"), ins = c.ev.filter(e => e.amt > 0), T = Date.parse;
      const upTo = d => c.ev.filter(e => e.amt < 0 && e.t <= T(d)).reduce((t, e) => t - e.amt, 0);
      assert.ok(Math.abs(ins[0].amt - (upTo("2027-01-11") - c.bal)) < 0.02); assert.ok(Math.abs(ins[1].amt - (upTo("2027-02-11") - upTo("2027-01-11"))) < 0.02);
      assert.deepEqual(h.ev.filter(e => e.other === "C").map(e => -e.amt), ins.map(e => e.amt)); assert.equal(c.state, "ok");
      const past = C.accountsAhead({...DD, today: "2027-01-20"}, [{id: "pay", amt: 720, name: "Pay", kids: [{id: "h", acct: "H", rest: 1, kids: [{id: "c", acct: "C", amt: 520, day: 25, stmt: 11, pays: "rest"}]}]}], {pay: {pay: 25}}, "joint").find(a => a.id === "C").ev.find(e => e.amt > 0);
      assert.equal(past.amt, 100); }   // the statement day has gone: what is owed now, less anything bought since
    assert.equal(r.C.state, "ok"); assert.ok(r.C.ev.some(e => e.kind === "spread"));
    // pending payments after the last settled day count, once, and come off what is left of the month; a pay already gone starts no new weekly steps
    const P = C.accountsAhead({...DD, pending: [[1, "2026-12-29", -60, "SHOP", "C"], [2, "2026-12-28", -7, "OLD", "C"], [3, "2026-12-29", 25, "IN", "B"]]}, [{id: "pay", amt: 720, name: "Pay", kids: [{id: "h", acct: "H", rest: 1, kids: [{id: "c", acct: "C", amt: 520, wk: 3, pays: "rest"}]}]}], {pay: {pay: 15}}, "joint"), c = P.find(a => a.id === "C");
    { const n = as => C.accountsAhead(DD, [{id: "pay", amt: 400, name: "Pay", as, kids: [{id: "h", acct: "H", rest: 1}]}], {pay: {pay: 15}}, "joint").find(a => a.id === "H").ev[0].what; assert.equal(n(), "From Pay"); assert.equal(n("Joint Income"), "Joint Income"); }   // what money is called when it lands
    const four = C.accountsAhead(DD, [{id: "pay", amt: 400, name: "Pay", kids: [{id: "h", acct: "H", rest: 1, kids: [{id: "b", acct: "B", rest: 1, wk: 4}]}]}], {pay: {pay: 15}}, "joint").find(a => a.id === "B").ev.slice(0, 4).map(e => [new Date(e.t).toISOString().slice(0, 10), e.amt]);
    { const w = C.accountsAhead(DD, [{id: "pay", amt: 400, name: "Pay", kids: [{id: "h", acct: "H", rest: 1, kids: [{id: "b", acct: "B", rest: 1, wk: 4}]}]}], {pay: {pay: 8}}, "joint").find(a => a.id === "B"); assert.ok(C.monthRows(w).slice(1).every(r => Math.round(r.in) === 400)); }   // four weeks a pay is four in every month, February too
    assert.deepEqual(four, [["2027-01-15", 100], ["2027-01-22", 100], ["2027-01-29", 100], ["2027-02-05", 100]]);
    assert.equal(c.bal, -160); assert.equal(P.find(a => a.id === "B").bal, 65); assert.ok(!c.ev.some(e => e.kind === "weekly" && e.t < Date.parse("2027-01-22"))); assert.equal(Math.round(c.ev.filter(e => e.t < Date.parse("2027-01-01")).reduce((t, e) => t + e.amt, 0)), -240); }
  { // the next pays: dates, weekly days up to the pay after, and rows that add up to the pay
    const N = C.nextPays([{id: "l", name: "L", amt: 1000, kids: [{id: "h", acct: 1, name: "H", rest: 1, plus: "t", kids: [{id: "c", acct: 2, name: "C", amt: 520, wk: true}, {id: "b", acct: 3, name: "B", rest: 1}]}]}, {id: "p", name: "P", amt: 500, kids: [{id: "t", name: "H", amt: 50}, {id: "k", name: "Half", rest: 1, kids: [{id: "s", acct: 4, name: "S", rest: 1, mine: true, kids: [{id: "w", acct: 5, name: "W", rest: 1, wk: 4, mine: true}]}]}]}], {pay: {l: 15, p: 8}, weekday: 3}, "2026-12-29");
    assert.deepEqual(N.map(x => [x.id, x.date]), [["p", "2027-01-08"], ["l", "2027-01-15"]]);
    assert.deepEqual(N[0].groups.map(g => [g.dates, g.rows.map(r => [r.to, r.from, r.amt])]), [[["2027-01-08"], [["H", null, 50], ["S", null, 450]]], [["2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"], [["W", "S", 112.5]]]]);
    assert.deepEqual(N[1].groups.map(g => [g.dates, g.rows.map(r => [r.to, r.from, r.amt])]), [[["2027-01-15"], [["H", null, 1000], ["B", "H", 530]]], [["2027-01-20", "2027-01-27", "2027-02-03", "2027-02-10"], [["C", "H", 120]]]]);
    assert.deepEqual(C.nextPays([{id: "l", name: "L", amt: 10, kids: [{id: "a", name: "A", acct: 1, rest: 1}, {id: "s", name: "S", acct: 2, amt: 0, later: [["2027-07", 4]]}]}], {pay: {l: 15}}, "2027-01-05")[0].groups.flatMap(g => g.rows.map(x => x.to)), ["A"]);   // an account that starts in July isn't listed in January
  assert.equal(C.nextPays([{id: "l", amt: 1, kids: []}], {pay: {l: 15}}, "2027-05-14")[0].date, "2027-05-14"); }
  const R = C.holding({bal: 250, balDate: "2027-01-05", payDay: 15, payIn: 1000, out: 240, week: 3, months: 4});
  assert.deepEqual(R.map(x => [x.from, x.to, x.weeks, x.low, x.top, x.topOn]), [["2027-01-05", "2027-01-15", 2, 0, 230, "2027-01-13"], ["2027-01-15", "2027-02-15", 4, 40, 0, null], ["2027-02-15", "2027-03-15", 4, 80, 0, null], ["2027-03-15", "2027-04-15", 5, 0, 120, "2027-04-14"]]);
  assert.equal(C.holding({bal: 0, balDate: "2027-05-01", payDay: 15, payIn: 1, out: 0, week: 3, months: 1})[0].to, "2027-05-14");
});
t("this year: to date, one month, the full year and years without a forecast", () => {
  const ms = y => Array.from({length: 12}, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}-01`);
  const Q = {today: "2027-03-15", me: {side: "kk"}, accounts: [], lines: [{id: 1, owner: "joint", dir: "in", grp: "Pay", name: "Pay", inCash: true}, {id: 2, owner: "joint", dir: "out", grp: "Food", name: "Food", inCash: true},
      {id: 3, owner: "joint", dir: "out", grp: "Bills", name: "Rates", inCash: true}, {id: 4, owner: "joint", dir: "out", grp: "T", name: "To Kay", inCash: true, transfer: true, twin: 5}, {id: 5, owner: "kk", dir: "in", grp: "Income", name: "Share", inCash: true, transfer: true, counts: true, twin: 4}, {id: 6, owner: "joint", dir: "out", grp: "Loan", name: "Interest", inCash: false}],
    budget: ms(2027).flatMap(m => [[1, m, 1000, "decided"], [2, m, 310, "decided"], [3, m, ["03", "09"].includes(m.slice(5, 7)) ? 200 : 0, ["03", "09"].includes(m.slice(5, 7)) ? "known" : "off"], [4, m, 100, "decided"], [5, m, 100, "decided"], [6, m, 50, "decided"]]),
    actuals: [[1, "2027-01-01", 1000, 1], [1, "2027-02-01", 1000, 1], [2, "2027-01-01", 300, 9], [2, "2027-02-01", 350, 9], [2, "2027-03-01", 100, 3], [4, "2027-01-01", 100, 1], [5, "2027-01-01", 100, 1], [2, "2026-11-01", 10, 1], [2, "2026-12-01", 20, 1], [2, "2025-12-01", 5, 1]]};
  const Y = C.yearView(Q, "joint", 2027), pick = id => Y.lines.filter(l => l.id === id), food = s => C.yearSum(Y, pick(2), s), r = v => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Math.round(x)]));
  assert.deepEqual(r(food("ytd")), {actual: 750, forecast: 770, end: 300 + 350 + 310 * 10});   // half of March has gone: 310 + 310 + 150
  assert.deepEqual(r(food("2027-02")), {actual: 350, forecast: 310, end: 350}); assert.deepEqual(r(food("2027-03")), {actual: 100, forecast: 150, end: 310}); assert.deepEqual(r(food("2027-06")), {actual: 310, forecast: 310, end: 310}); assert.deepEqual(r(food("year")), {actual: 3750, forecast: 3720, end: 3750});
  assert.deepEqual(r(C.yearSum(Y, pick(3), "ytd")), {actual: 0, forecast: 0, end: 400});   // the March bill isn't paid yet: no saving, still expected
  assert.equal(pick(6).length, 0); assert.equal(pick(4)[0].moved, true); assert.equal(C.yearView(Q, "all", 2027).lines.filter(l => l.id > 3).length, 0); assert.equal(C.yearView(Q, "mine", 2027).lines[0].moved, false);
  assert.equal(Y.hasForecast, true); assert.deepEqual(Y.years, [2026, 2027]); Q.lines.push({id: 7, owner: "joint", dir: "out", grp: "Old", name: "Closed", inCash: true}); Q.budget.push([7, "2026-08-01", 40, "decided"]); const P = C.yearView(Q, "joint", 2026); assert.ok(!P.lines.some(l => l.id === 7)); assert.equal(P.hasForecast, false); assert.deepEqual(C.yearSum(P, P.lines, "year").actual, 30);
});
t("opening balance: the start of the records, plus what each month since has left over", () => {
  const L = (id, dir) => ({id, owner: "joint", dir, grp: "G", name: "N" + id, inCash: true}), Q = {today: "2027-02-10", me: {side: "kk"}, accounts: [], lines: [L(1, "in"), L(2, "out")],
    budget: [["2027-02-01", 100, 60], ["2027-03-01", 100, 60], ["2028-01-01", 100, 60]].flatMap(([m, a, b]) => [[1, m, a, "decided"], [2, m, b, "decided"]]), actuals: [[1, "2026-05-01", 500, 1], [2, "2026-06-01", 200, 1], [2, "2027-01-01", 50, 1], [2, "2027-02-01", 20, 1]]};
  const o = m => C.openingAt(Q, "all", "2026-01", 1000, m); assert.equal(o("2025-12"), null); assert.equal(o("2026-01"), 1000); assert.equal(o("2026-06"), 1500); assert.equal(o("2027-01"), 1300); assert.equal(o("2027-02"), 1250);
  assert.equal(o("2027-03"), 1290); assert.equal(o("2028-01"), 1330);   // February counts as it should end, then the forecast
});
t("bills and allocations: only a bill is late, and unspent money carries forward within the year", () => {
  const ms = Array.from({length: 12}, (_, i) => `2027-${String(i + 1).padStart(2, "0")}-01`);
  const Q = (from, today = "2027-04-10") => ({today, me: {side: "kk"}, accounts: [], settings: {bills: {list: [3, 5], from}, mybills: {list: [], from}}, lines: [[2, "joint", "Clothes"], [3, "joint", "Rates"], [4, "joint", "Garden"], [5, "joint", "Power"], [6, "kk", "Shoes"]].map(([id, owner, name]) => ({id, owner, dir: "out", grp: "G", name, inCash: true})),
    budget: ms.flatMap(m => [[2, m, 100, "decided"], [3, m, m.slice(5, 7) === "03" ? 500 : 0, m.slice(5, 7) === "03" ? "known" : "off"], [4, m, m.slice(5, 7) === "03" ? 200 : 0, m.slice(5, 7) === "03" ? "known" : "off"], [5, m, 300, "decided"], [6, m, 50, "run_rate"]]),
    actuals: [[2, "2027-01-01", 40, 1], [5, "2027-02-01", 600, 1], [5, "2027-03-01", 400, 1], [6, "2027-01-01", 900, 1]]});
  const B = C.build(Q("2027-01"), "all"), r = id => B.lines.find(l => l.id === id).rows.find(x => x.m === "2027-04");
  assert.equal(r(3).late, true); assert.equal(r(3).left, 500);          // the bill is late
  assert.equal(r(4).late, false); assert.equal(r(4).carry, 200); assert.equal(r(4).left, 200);   // the allocation is not, but its money is still kept
  assert.equal(r(2).carry, 260); assert.equal(r(2).left, 360); assert.equal(r(5).carry, 0); assert.equal(r(6).carry, 0);   // overspending never carries
  assert.equal(C.build(Q("2027-04"), "all").lines.find(l => l.id === 2).rows.find(x => x.m === "2027-04").carry, 0);   // nothing from before the start
  assert.equal(C.build(Q("2027-01", "2027-01-10"), "all").lines.find(l => l.id === 2).rows.find(x => x.m === "2027-01").carry, 0);
  const none = Q(); delete none.settings; assert.equal(C.build(none, "all").lines.find(l => l.id === 4).rows.find(x => x.m === "2027-04").late, true);   // no list yet: as before
  const Y = C.yearView(Q("2027-01"), "joint", 2027), l = Y.lines.filter(x => x.id === 2), v = C.yearSum(Y, l, "year"), m = C.yearSum(Y, l, "to:2027-03"); assert.equal(v.actual, 1200); assert.equal(v.forecast, 1200); assert.deepEqual([m.actual, m.forecast], [40, 300]);
});
console.log(`\n${n} passed`);
