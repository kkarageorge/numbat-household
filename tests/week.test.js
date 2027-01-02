// node tests/week.test.js : weekly limits for the Android app. All names and figures are made up.
const a = require("assert"), W = require("../phone/week.js");
const wd = "**$433 a month**, from a normal week, Monday to Friday:\n- 3 lunches at $15: $45\n- 1 dinner at $15: $15\n- 2 coffees or snacks at $5: $10\n- That is **$70 a week**, times 4.33 weeks\n\nThe $15 covers one lunch.";
const we = "**$100 a month**, from a normal weekend:\n- 1 cafe or brunch at $27\n- 1 meal out at $25, anywhere\n- 1 snack or ice cream at $8\n- That is **$60 a weekend**";
const L = W.limits(wd); a.deepEqual(L.items.map(i => [i.n, i.name, i.price]), [[3, "lunches", 15], [1, "dinner", 15], [2, "coffees or snacks", 5]]); a.deepEqual(L.days, [0, 4]); a.equal(L.total, 70);
a.deepEqual(W.limits(we).days, [5, 6]); a.equal(W.limits(we).items.length, 3);
a.equal(W.limits("- 1 pack a week\n- Singles: $100 a month"), null); a.equal(W.limits("- 5 lunches at $20"), null); a.equal(W.limits(null), null);
a.equal(W.named("lunches", 1), "Lunch"); a.equal(W.named("coffees or snacks", 1), "Coffee or Snack"); a.equal(W.named("dinner", 2), "Dinners"); a.equal(W.named("meal out", 2), "Meals Out"); a.equal(W.named("lunches", 2), "Lunches");
a.equal(W.shop("V0268 27/12 SQ *TEAPOT CAFE 1800000000 74064000000"), "Teapot Cafe"); a.equal(W.shop("Square Au - V0268 28/12 SQ *BIG TEA Town 74064000000"), "BIG TEA Town"); a.equal(W.shop("EFTPOS 28/12 11:09TEA SHOP"), "Tea Shop");
a.equal(W.always("PAYPAL *"), null); a.equal(W.always("ABCD"), null);
// an account whose actuals are verified: its purchases up to that Perth day are confirmed, later ones and unsorted ones still show
{ const ck = on => ({actuals: {on, at: "2027-01-01T17:00:00+00:00"}}), mk = (id, date, line) => [id, date, -5, "SHOP" + "ABCDEF"[id] + " PLACE", 1, line, "category", false];
  const D3 = on => ({today: "2027-01-05", me: {side: "me"}, accounts: [{id: 1, owner: "me"}], lines: [{id: 1, dir: "out", name: "A", key: null, checks: ck(on)}, {id: 2, dir: "out", name: "B", key: "k_unsorted", checks: ck(on)}], txns: [mk(1, "2027-01-02", 1), mk(2, "2027-01-03", 1), mk(3, "2027-01-01", 2)], settings: {ask: {list: [{id: 1, q: "Which?"}]}}});
  a.deepEqual(W.toCheck(D3(true)).map(r => r.id), [2, 3]); a.deepEqual(W.toCheck(D3(false)).map(r => r.id), [1, 2, 3]); }
{ const T = (id, payee, acct, how) => [id, "2027-01-01", -5, payee, acct, 1, how, false], D2 = {accounts: [{id: 1, owner: "me"}, {id: 2, owner: "joint"}], txns: [T(1, "V0001 01/01 Tea Cafe", 1, "category"), T(2, "V0001 02/01 TEA CAFE", 1, "rule"), T(3, "TEA CAFE", 1, "override"), T(4, "TEA CAFE", 2, "rule")]};
  a.equal(W.others(D2, {id: 1, acct: 1}, "TEA CAFE"), 1); }
a.equal(W.always("V0268 27/12 TEAPOT CAFE TOWN 74064000000"), "TEAPOT CAFE TOWN"); a.equal(W.time("EFTPOS 28/12 11:09TEA"), "11:09"); a.equal(W.time("V0268 28/12 TEA"), null);
a.deepEqual(W.weekOf("2027-01-02"), {from: "2026-12-28", to: "2027-01-03"}); a.deepEqual(W.weekOf("2027-01-04").from, "2027-01-04");
const r = (id, date, spent, payee = "X") => ({id, date, spent, payee});
let c = W.count(L, [r(1, "2027-01-04", 14), r(2, "2027-01-05", 16), r(3, "2027-01-06", 15), r(4, "2027-01-07", 40), r(5, "2027-01-07", 15), r(6, "2027-01-08", 4), r(7, "2027-01-04", -15)]);
a.deepEqual(c.items.map(i => i.used), [4, 1, 1]); a.deepEqual(c.items.map(i => i.left), [-1, 0, 1]); a.equal(c.spent, 89);
c = W.count(L, [r(1, "2027-01-04", 14), r(2, "2027-01-05", 16)], {1: "dinner", 2: "Breakfast"}); a.deepEqual(c.items.map(i => i.used), [0, 1, 0]); a.equal(c.other.length, 1);
c = W.count(L, [r(1, "2027-01-04", 14, "EFTPOS 04/01 18:30 PUB")]); a.deepEqual(c.items.map(i => i.used), [0, 1, 0]);
const D = {today: "2027-01-06", me: {side: "kk"}, accounts: [{id: 1, owner: "kk"}, {id: 2, owner: "joint"}],
  lines: [{id: 10, owner: "kk", dir: "out", grp: "Food", name: "Weekday", key: "k_eat_weekday", rat: wd}, {id: 11, owner: "kk", dir: "out", grp: "Food", name: "Weekend", key: "k_eat_weekend", rat: we}, {id: 12, owner: "kk", dir: "out", grp: "Other", name: "Not sorted", key: "k_unsorted"}, {id: 13, owner: "joint", dir: "out", grp: "Food", name: "Groceries"}, {id: 14, owner: "kk", dir: "out", grp: "Food", name: "Delivery"}, {id: 15, owner: "kk", dir: "out", grp: "J", name: "To joint", transfer: true}],
  budget: [[10, "2027-01-01", 300, "decided"], [13, "2027-01-01", 866, "decided"], [15, "2027-01-01", 99, "decided"]],
  txns: [[1, "2027-01-05", -14, "V0268 05/01 TEAPOT CAFE 74064000001", 1, 10, "rule", false], [2, "2027-01-04", -5, "BISCUIT BAR", 1, 10, "category", false], [3, "2027-01-04", -50, "MYSTERY", 1, 12, "none", false], [4, "2027-01-04", -500, "ONLINE X", 1, null, "pair", true], [5, "2027-01-03", -20, "TEAPOT CAFE", 1, 11, "category", false], [9, "2027-01-05", -30, "NOODLES TO GO", 1, 14, "rule", false],
    ...[...Array(8)].map((_, i) => [100 + i, W.addD("2027-01-03", -7 * i), -200, "GROCER", 2, 13, "rule", false])],
  pending: [[7, "2027-01-06", -15, "POS 06/01 TEAPOT CAFE", 1], [8, "2027-01-05", -14, "POS 05/01 TEAPOT CAFE", 1], [6, "2027-01-06", -9, "NEW PLACE", 1]], settings: {goals: {list: [{name: "No delivery", line: 14, from: "2027-01-01"}]}}};
const all = W.purchases(D); a.ok(!all.some(x => x.id === 4 || x.id === 8), "transfer and already-posted pending row left out"); a.equal(all.find(x => x.id === 7).line, 10); a.equal(all.find(x => x.id === 6).line, null);
const k = W.week(D, "2027-01-04"); a.deepEqual(k.cards.map(x => x.items.map(i => i.used)), [[2, 0, 1], [0, 0, 0]]); a.deepEqual(k.none.map(n => [n.name, n.n]), [["No delivery", 1]]); a.equal(W.week(D, "2026-12-21").none.length, 0);
const km = W.sided(D, k, "mine"), kj = W.sided(D, k, "joint"); a.equal(km.cards.length, 2); a.equal(km.none.length, 1); a.ok(km.inWeek.some(x => x.id === 6)); a.deepEqual([kj.cards.length, kj.none.length, kj.inWeek.length], [0, 0, 0]);
a.deepEqual(W.weekly(D, "2027-01-04").map(x => [x.line.id, x.spent, x.lim]), [[13, 0, 200]]);
const t = W.toCheck(D); a.deepEqual(t.map(x => x.id).sort(), [2, 3]); a.equal(W.toCheck({...D, settings: {ask: {list: [{id: 1, q: "Lunch?", line: 10}]}}})[0].id, 1);
const M = W.month(D, "mine", "2027-01", all); a.equal(M.fc, 300); a.equal(M.spent, 14 + 5 + 50 + 20 + 30 + 15); a.equal(W.month(D, "joint", "2027-01", all).fc, 866);
console.log("week tests passed");
