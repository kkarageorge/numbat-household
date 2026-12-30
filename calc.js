/* Numbat household: the sums. Pure functions, no screen code, so they can be tested (tests/calc.test.js).
   Data comes from hh_load(): what the signed-in person may see, already filtered by the database. */
(function (root) {
"use strict";

const MS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const ym = d => String(d).slice(0, 7);                         // "2026-12-05" -> "2026-12"
function addM(m, n){ const [y, mo] = m.split("-").map(Number); const t = y * 12 + (mo - 1) + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, "0")}`; }
function mDiff(a, b){ const [y1, m1] = a.split("-").map(Number), [y2, m2] = b.split("-").map(Number); return (y2 - y1) * 12 + (m2 - m1); }
const mLabel = m => `${MS[+m.slice(5) - 1]} ${m.slice(2, 4)}`;
const fyOf = m => { const [y, mo] = m.split("-").map(Number); return mo >= 7 ? y + 1 : y; };   // FY2027 = Jul-2026..Jun-2027
const fyStart = fy => `${fy - 1}-07`;

/* The months shown: 6 back to 12 ahead (KK 27 Dec 2026: one year ahead is enough; it used to run on to the next 30 June). */
function windowMonths(today, back = 6, ahead = 12){
  const cur = ym(today), first = addM(cur, -back);
  const last = addM(cur, ahead);
  const out = []; for (let m = first; m <= last; m = addM(m, 1)) out.push(m);
  // share of the current month still to come, counting today (23 Dec 2026: day-to-day lines no longer assume the whole month is still to come)
  const d = new Date(String(today).slice(0, 10) + "T00:00:00"), dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const restShare = isNaN(dim) ? 1 : (dim - d.getDate() + 1) / dim;
  return {cur, first, last, months: out, restShare};
}

/* Which owners a view shows: "mine" (the signed-in person's own side), "joint", or "all" (both).
   The database only ever sends the person's own side and joint, so this never widens what they see. */
function sideOwners(side, me){ return side === "mine" ? [me] : side === "joint" ? ["joint"] : [me, "joint"]; }

/* Index the raw load into maps: budget[line][month] and actual[line][month]. */
function index(D){
  const budget = new Map(), actual = new Map();
  for (const [l, m, a, k, r, by] of D.budget || []){ if (!budget.has(l)) budget.set(l, new Map()); budget.get(l).set(ym(m), {amount: +a, kind: k, rat: r, by}); }
  for (const [l, m, a, n] of D.actuals || []){ if (!actual.has(l)) actual.set(l, new Map()); actual.get(l).set(ym(m), {amount: +a, n: +n}); }
  // Bills are committed costs; every other spending account is an Allocation (KK 30 Dec 2026). Each side keeps its own list, so private accounts stay private.
  const S = D.settings || {}, joint = S.bills, mine = S.mybills, bills = new Set([...((joint || {}).list || []), ...((mine || {}).list || [])]), type = l => l.dir !== "out" || l.transfer || !(l.owner === "joint" ? joint : mine) ? null : bills.has(l.id) ? "bill" : "allocation";
  const type0 = new Map((D.lines || []).map(l => [l.id, type(l)])), year0 = String(D.today).slice(0, 4) + "-01", from = String((joint || mine || {}).from || year0);
  return {budget, actual, type: type0, carryFrom: from > year0 ? from : year0};
}

/* Bills with a date ("known"): match each to a payment on the same line within 15%, from one month before to two after.
   Each payment settles one bill. An unpaid bill in the past moves to this month and is Late.
   Returns Map(month -> {amount, late, settledBy}) of the bill amounts still expected. */
function matchBills(bMap, aMap, cur){
  const bills = [...(bMap || new Map()).entries()].filter(([, b]) => b.kind === "known" && b.amount > 0).sort((a, b) => a[0] < b[0] ? -1 : 1);
  const used = new Map();   // payment month -> amount already used
  const hit = new Map();    // bill month -> payment month
  // Closest payment first: every bill tries its own month, then a month late, a month early, then two months late.
  for (const d of [0, 1, -1, 2]) for (const [m, b] of bills){
    if (hit.has(m)) continue;
    const pm = addM(m, d); if (pm > cur) continue;
    const p = aMap && aMap.get(pm); if (!p) continue;
    const left = p.amount - (used.get(pm) || 0);
    if (left > 0 && left >= b.amount * 0.85 && (Math.abs(left - b.amount) <= 0.15 * b.amount || left > b.amount)){
      used.set(pm, (used.get(pm) || 0) + Math.min(left, b.amount * 1.15)); hit.set(m, pm);
    }
  }
  const out = new Map();
  const add = (m, amt, late) => { const o = out.get(m) || {amount: 0, late: false}; o.amount += amt; o.late = o.late || late; out.set(m, o); };
  for (const [m, b] of bills){
    if (hit.has(m)) { if (!out.has(m)) out.set(m, {amount: 0, late: false}); out.get(m).settledBy = hit.get(m); }
    else if (m < cur) add(cur, b.amount, true);
    else add(m, b.amount, false);
  }
  return out;
}

/* One line's months: forecast (what we expect), actual (paid), and what still counts for the balance line.
   Past months: actual. This month: paid so far plus whatever is left of the forecast. Later: forecast. */
function lineMonths(line, X, W){
  const bMap = X.budget.get(line.id) || new Map(), aMap = X.actual.get(line.id) || new Map();
  const known = [...bMap.values()].some(b => b.kind === "known");
  const bills = known ? matchBills(bMap, aMap, W.cur) : null;
  // Unspent money carries forward within the calendar year (KK 30 Dec 2026): a cost forecast monthly may only be paid once a quarter, so an unspent month is not spare.
  // A bill with due months has its own rule instead: unpaid, it is late.
  const type = X.type && X.type.get(line.id), late0 = type !== "allocation", keep = type && W.cur >= X.carryFrom && !(known && late0);
  let carry = 0;
  if (keep){ for (const [m, b] of bMap) if (m >= X.carryFrom && m < W.cur && b.kind !== "off") carry += b.amount; for (const [m, a] of aMap) if (m >= X.carryFrom && m < W.cur) carry -= a.amount; carry = Math.max(0, Math.round(carry * 100) / 100); }
  const rows = [];
  for (const m of W.months){
    const b = bMap.get(m), a = aMap.get(m), ly = aMap.get(addM(m, -12));
    let fc = b && b.kind !== "off" ? b.amount : 0, late = false;
    if (bills && b && b.kind === "known"){ const bl = bills.get(m); fc = !late0 ? (bl && bl.settledBy ? 0 : b.amount) : bl ? bl.amount : 0; }
    if (bills && late0 && m === W.cur && bills.get(m) && bills.get(m).late){ fc = bills.get(m).amount + (b && b.kind !== "known" && b.kind !== "off" ? b.amount : 0); late = true; }
    const act = a ? a.amount : 0;
    let left = 0;                                                       // still to come, for the balance line
    if (m === W.cur) left = keep ? Math.max(carry + fc - act, 0) : b && b.kind === "run_rate" ? Math.round(fc * (W.restShare ?? 1)) : Math.max(fc - act, 0);
    else if (m > W.cur) left = fc;
    rows.push({m, kind: b ? b.kind : null, budget: b ? b.amount : 0, forecast: fc, actual: act, n: a ? a.n : 0,
               lastYear: ly ? ly.amount : 0, left, late, carry: m === W.cur ? carry : 0, outlook: m < W.cur ? act : m === W.cur ? act + left : fc});
  }
  return rows;
}

/* The transactions behind one line since the same day a year ago, newest first as the database sends them, and their total
   counted the line's way: spending as a positive on money out, so refunds bring it down (27 Dec 2026). */
function register(D, line){
  const t = String(D.today).slice(0, 10), from = `${+t.slice(0, 4) - 1}${t.slice(4)}`;
  const rows = (D.txns || []).filter(x => x[5] === line.id && String(x[1]).slice(0, 10) > from);
  return {from, rows, total: Math.round(rows.reduce((s, x) => s + (line.dir === "in" ? 1 : -1) * (+x[2] || 0), 0) * 100) / 100};
}

/* "None of this" goals (KK 27 Dec 2026): purchases on the person's own lines, picked by line, by several lines or by words in the payee ("a|b").
   Gives the count and spend since the goal began, the same for the 12 months before it, the last one, and clear days in a row. */
function goals(D, list, owner){
  const mine = new Set((D.lines || []).filter(l => l.owner === owner && !l.transfer).map(l => l.id)), today = String(D.today).slice(0, 10);
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), sum = r => ({n: r.length, spent: Math.round(-r.reduce((s, x) => s + +x[2], 0) * 100) / 100});
  // "paidBy": own purchases paid from an account of that side, such as the joint card used for a personal purchase
  const sideOf = new Map((D.accounts || []).map(a => [a.id, a.owner])), paidBy = (g, x) => sideOf.get(x[4]) === g.paidBy;
  // "lines" limits every kind of goal to those lines. "early": also count purchases on the goal's lines made before that time; only some bank rows carry one ("EFTPOS 07/11 09:31")
  const early = (g, x) => { const t = g.early && g.lines && /EFTPOS \d\d\/\d\d (\d\d:\d\d)/.exec(x[3] || ""); return !!t && t[1] >= "04:00" && t[1] < g.early; };
  return (list || []).filter(g => g && g.name && /^\d{4}-\d\d-\d\d$/.test(g.from) && (g.line || g.match || g.lines || g.paidBy)).map(g => {
    const words = String(g.match || "").toLowerCase().split("|").filter(Boolean), before = `${+g.from.slice(0, 4) - 1}${g.from.slice(4)}`;
    const rows = (D.txns || []).filter(x => mine.has(x[5]) && (g.limit || +x[2] < 0 && x[6] !== "fee") && !x[7] && (!g.paidBy || paidBy(g, x)) && (g.paidBy ? true : g.line ? x[5] === g.line : (!g.lines || g.lines.includes(x[5])) && (g.lines && !g.match && !g.early || words.some(w => String(x[3] || "").toLowerCase().includes(w)) || early(g, x))))
      .map(x => [x[0], String(x[1]).slice(0, 10), x[2]]);
    const last = rows.reduce((m, x) => x[1] > m ? x[1] : m, ""), started = today >= g.from;
    // "limit": a yearly amount for one line, after money back; "planned" is that line's forecast from the start to this month
    const planned = g.limit ? (D.budget || []).reduce((s, b) => b[0] === g.line && b[3] !== "off" && ym(b[1]) >= ym(g.from) && ym(b[1]) <= ym(today) ? s + +b[2] : s, 0) : null;
    return {name: g.name, limit: +g.limit || null, planned, note: g.note || null, line: g.line || null, from: g.from, started, last: last || null, since: sum(rows.filter(x => x[1] >= g.from)), before: sum(rows.filter(x => x[1] >= before && x[1] < g.from)),
      streak: !started ? 0 : last >= g.from ? days(last, today) : days(g.from, today) + 1};
  });
}

/* The stretches of months in which the plan stays the same (KK 29 Dec 2026), as [from, to]. A step tied to a weekday differs with each month's count, so then every month is its own. */
function periods(nodes, first, last){
  const starts = new Set([first]); let weekly = false;
  (function walk(ns){ for (const n of ns){ if (n.week != null) weekly = true; for (const [f] of n.later || []) if (ym(f) > first && ym(f) <= last) starts.add(ym(f)); walk(n.kids || []); } })(nodes);
  if (weekly) for (let m = first; m <= last; m = addM(m, 1)) starts.add(m);
  const s = [...starts].sort(); return s.map((m, i) => [m, i + 1 < s.length ? addM(s[i + 1], -1) : last]);
}
/* Which budget accounts each box of the transfer plan pays for (KK 29 Dec 2026). A step's pays is a list of line ids, or "rest": every
   other budgeted cost of the same owner that no step in the plan names. Lines this person can't see never arrive in D, so they can't show. */
function paysFor(D, roots, from, to){
  const all = [], walk = ns => ns.forEach(n => { all.push(n); walk(n.kids || []); }); walk(roots);
  const named = new Set(all.flatMap(n => Array.isArray(n.pays) ? n.pays : [])), sum = new Map();
  for (const b of D.budget || []) if (b[3] !== "off" && ym(b[1]) >= from && ym(b[1]) <= to) sum.set(b[0], (sum.get(b[0]) || 0) + +b[2]);
  const out = new Map();
  for (const n of all) if (n.pays){ const owner = n.mine ? (D.me || {}).side : "joint";
    const ls = (D.lines || []).filter(l => l.owner === owner && !l.retired && (n.pays === "rest" ? l.dir === "out" && !l.transfer && !named.has(l.id) && sum.get(l.id) > 0 : n.pays.includes(l.id)));
    if (ls.length) out.set(n.id, ls.sort((a, b) => String(a.name || a.code).localeCompare(String(b.name || b.code)))); }
  return out;
}

/* The whole picture for one side. plans = one-off items (switched on ones count). */
function build(D, side, opts = {}){
  const W = windowMonths(D.today, opts.back ?? 6, opts.ahead ?? 12);
  const X = index(D);
  const owners = sideOwners(side, (D.me || {}).side);
  const lines = (D.lines || []).filter(l => owners.includes(l.owner));
  const L = lines.map(l => ({...l, rows: lineMonths(l, X, W)}));
  // Transfers (KK 27 Dec 2026): money moved between Joint and Mine is neither income nor spending. When both halves of a
  // move are in view (All) they cancel, as in the business tool; on one side they still move that side's cash.
  const here = new Set(L.map(l => l.id));
  for (const l of L){
    l.cancels = !!l.transfer && l.twin != null && here.has(l.twin);
    // the 12 months after this one, so December shows the whole calendar year ahead (KK 27 Dec 2026; it used to count this month as the first)
    l.next12 = l.rows.filter(r => r.m > W.cur && mDiff(W.cur, r.m) <= 12).reduce((s, r) => s + r.forecast, 0);
    l.used = l.rows.some(r => r.actual || r.forecast) || !l.retired;
  }
  // Balance line: today's balance on everyday accounts (cash and cards), then forecast in less forecast out.
  const accts = (D.accounts || []).filter(a => owners.includes(a.owner));
  const cashNow = accts.filter(a => a.role === "cash" || a.role === "card").reduce((s, a) => s + (+a.bal || 0), 0);
  const savings = accts.filter(a => a.role === "savings").reduce((s, a) => s + (+a.bal || 0), 0);
  const loan = accts.find(a => a.role === "loan");
  const plans = (D.plans || []).filter(p => owners.includes(p.owner) && p.on);
  const bal = []; let run = cashNow, low = null;
  for (const m of W.months.filter(x => x >= W.cur)){
    let inn = 0, out = 0;
    for (const l of L){ if (!l.inCash || l.cancels) continue; const r = l.rows.find(x => x.m === m); if (!r) continue; if (l.dir === "in") inn += r.left; else out += r.left; }
    const planOut = plans.filter(p => ym(p.m) === m).reduce((s, p) => s + (+p.amount || 0), 0);
    run += inn - out - planOut;
    bal.push({m, inn, out: out + planOut, plans: planOut, end: run});
    if (!low || run < low.amount) low = {amount: run, m};
  }
  // This month so far, and saved this financial year (money in less money out, actuals)
  const cashL = L.filter(l => l.inCash && !l.cancels);
  const spendL = cashL.filter(l => l.dir === "out" && !l.transfer);
  const sumM = (dir, m, f, from = cashL) => from.filter(l => l.dir === dir).reduce((s, l) => s + (l.rows.find(r => r.m === m) || {})[f] || 0, 0);
  const thisMonth = {spent: sumM("out", W.cur, "actual", spendL), forecast: sumM("out", W.cur, "forecast", spendL)};
  let fyIn = 0, fyOut = 0, lyIn = 0, lyOut = 0;
  for (const m of W.months.filter(x => fyOf(x) === fyOf(W.cur) && x <= W.cur)){ fyIn += sumM("in", m, "actual"); fyOut += sumM("out", m, "actual"); lyIn += sumM("in", m, "lastYear"); lyOut += sumM("out", m, "lastYear"); }
  // Spending by group: this financial year so far against the same months last year
  const groups = new Map();
  for (const l of spendL){
    const g = groups.get(l.grp) || {grp: l.grp, now: 0, last: 0};
    for (const r of l.rows) if (fyOf(r.m) === fyOf(W.cur) && r.m <= W.cur){ g.now += r.actual; g.last += r.lastYear; }
    groups.set(l.grp, g);
  }
  // Bills due in the next 30 days (this month and next), not yet paid
  const upcoming = [];
  for (const l of L.filter(l => l.dir === "out" && !l.cancels)){
    for (const r of l.rows) if ((r.m === W.cur || r.m === addM(W.cur, 1)) && r.kind === "known" && r.left > 0) upcoming.push({line: l.name, m: r.m, amount: r.left, late: r.late});
    const c = l.rows.find(r => r.m === W.cur); if (c && c.late && c.kind !== "known") upcoming.push({line: l.name, m: W.cur, amount: c.left, late: true});
  }
  upcoming.sort((a, b) => a.m < b.m ? -1 : a.m > b.m ? 1 : b.amount - a.amount);
  const unsorted = L.filter(l => l.key === "j_unsorted" || l.key === "k_unsorted")
                    .reduce((s, l) => s + l.rows.filter(r => r.m >= W.first).reduce((t, r) => t + r.n, 0), 0);
  if (!low) low = {amount: cashNow, m: W.cur};
  return {W, lines: L, cashNow, savings, loan, bal, low, thisMonth, saved: {fy: fyIn - fyOut, ly: lyIn - lyOut},
          groups: [...groups.values()].filter(g => g.now || g.last).sort((a, b) => b.now - a.now), upcoming, unsorted, accts};
}

/* One calendar year, January to December, for the This Year page (KK 30 Dec 2026). For each budget account and month: act = paid, fc = the forecast as set,
   now = the part of it that should have happened by today, exp = paid so far, and the forecast for what is left. An account that is much the same every month
   counts by the day in the current month; any other counts once something has been paid, so a bill that isn't due yet doesn't look like a saving.
   Transfers are kept apart. hasForecast is false when the year has months without one, so there is nothing fair to compare with. */
function yearView(D, side, year){
  const today = String(D.today).slice(0, 10), cur = ym(today), y = +(year || cur.slice(0, 4)), months = Array.from({length: 12}, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`);
  const W = {...windowMonths(today), months}, X = index(D), owners = sideOwners(side, (D.me || {}).side), all = (D.lines || []).filter(l => owners.includes(l.owner) && l.inCash), here = new Set(all.map(l => l.id));
  const passed = +today.slice(8, 10) / dim(cur), lines = [];
  for (const l of all){
    if (l.transfer && l.twin != null && here.has(l.twin)) continue;   // both halves in view: they cancel
    const rows = lineMonths(l, X, W), fc = rows.map(r => r.kind && r.kind !== "off" ? r.budget : 0), least = Math.min(...fc), steady = l.dir === "out" && !l.transfer && least > 0 && Math.max(...fc) <= least * 1.5;
    const act = rows.map(r => r.m > cur ? 0 : r.actual), now = rows.map((r, i) => r.m < cur ? fc[i] : r.m > cur ? 0 : steady ? fc[i] * passed : act[i] ? fc[i] : 0);
    if (act.some(Boolean) || fc.some(Boolean)) lines.push({id: l.id, name: l.name, code: l.code, owner: l.owner, dir: l.dir, grp: l.grp, moved: !!l.transfer && !l.counts, steady, act, fc, now, exp: rows.map(r => r.outlook)});
  }
  const spend = lines.filter(l => l.dir === "out" && !l.moved), hasForecast = months.every((_, i) => spend.some(l => l.fc[i] > 0));
  const kept = lines.filter(l => [...l.act, ...l.exp, ...(hasForecast ? l.fc : [])].some(v => Math.abs(v) >= 0.5));   // accounts since closed, with nothing in this year, stay off the page
  return {year: y, cur, months, at: months.indexOf(cur), lines: kept, hasForecast, years: yearsShown(D, cur)};
}
/* The years worth opening: from the first with more than one month of payments, to the last with a forecast for all twelve. */
function yearsShown(D, cur){
  const paid = new Set((D.actuals || []).map(a => ym(a[1]))), plan = new Set((D.budget || []).filter(b => b[3] !== "off").map(b => ym(b[1]))), y0 = +cur.slice(0, 4), n = (s, y) => [...s].filter(m => +m.slice(0, 4) === y).length, out = [y0];
  for (let y = y0 - 1; n(paid, y) > 1; y--) out.unshift(y);
  for (let y = y0 + 1; n(plan, y) === 12; y++) out.push(y);
  return out;
}
/* What the bank accounts held when a month began (KK 30 Dec 2026): the balance at the start of the records, plus what each month since has left over, paid months as they
   were and later ones as forecast. Null before the records start. */
function openingAt(D, side, from, amount, month){
  if (month < from) return null;
  let t = amount;
  for (let y = +from.slice(0, 4); y <= +month.slice(0, 4); y++){ const V = yearView(D, side, y);
    V.months.forEach((m, i) => { if (m >= from && m < month) for (const l of V.lines) t += (l.dir === "in" ? 1 : -1) * (m < V.cur ? l.act[i] : l.exp[i]); }); }
  return Math.round(t * 100) / 100;
}
/* Add up a year for a stretch of it: "ytd", "year" or one month. actual against forecast, plus where it should end up. */
function yearSum(Y, lines, span){
  // "to:YYYY-MM" is January to that month
  if (String(span).startsWith("to:")){ const m = span.slice(3), z = Y.months.indexOf(m) + 1; if (m === Y.cur) return yearSum(Y, lines, "ytd"); const f = k => lines.reduce((s, l) => s + l[k].slice(0, z).reduce((t, v) => t + v, 0), 0); return {actual: f("act"), forecast: f("fc"), end: f("exp")}; }
  const done = Y.at < 0 ? (Y.months[0] < Y.cur ? 12 : 0) : Y.at + 1, one = Y.months.indexOf(span), add = (k, a, z) => lines.reduce((s, l) => { for (let i = a; i < z; i++) s += l[k][i]; return s; }, 0);
  if (span === "year") return {actual: add("exp", 0, 12), forecast: add("fc", 0, 12), end: add("exp", 0, 12)};
  if (one >= 0) return {actual: one < done ? add("act", one, one + 1) : add("exp", one, one + 1), forecast: one === Y.at ? add("now", one, one + 1) : add("fc", one, one + 1), end: add("exp", one, one + 1)};
  return {actual: add("act", 0, done), forecast: add("now", 0, done), end: add("exp", 0, 12)};
}

/* The allowance steps from the workbook: money in, less tax set aside, joint costs, joint savings and school fees,
   and what is left is split in two. Pay is this month's; costs are a twelfth of the next 12 months, so a big bill in one month doesn't swing it (KK 27 Dec 2026). Which lines are pay and which are the allowances
   themselves comes from the "allowance" setting (payKeys, skipKeys), so no names live in this file. */
/* Tax to hold back in a month. taxLater = [[first month, amount], ...]: the hold-back changes by itself when a new
   tax year needs a different amount (27 Dec 2026). */
function taxHoldAt(settings, m){
  return amountAt(settings.taxHold, settings.taxLater, m);
}
function amountAt(start, later, m){
  let t = +start || 0;
  for (const [from, amt] of [...(later || [])].sort((a, b) => a[0] < b[0] ? -1 : 1)) if (ym(from) <= m) t = +amt || 0;
  return t;
}
function allowance(B, settings = {}){
  const f = key => { const l = B.lines.find(x => x.key === key); const r = l && l.rows.find(x => x.m === B.W.cur); return r ? r.forecast : 0; };
  const skip = new Set(settings.skipKeys || []);
  const school = B.lines.filter(l => l.owner === "joint" && l.dir === "out" && /school fees/i.test(l.name)).reduce((s, l) => s + l.next12 / 12, 0);
  const costs = B.lines.filter(l => l.owner === "joint" && l.dir === "out" && l.inCash && !skip.has(l.key) && !/school fees/i.test(l.name))
                       .reduce((s, l) => s + l.next12 / 12, 0);
  const pay = (settings.payKeys || []).reduce((s, k) => s + f(k), 0), tax = taxHoldAt(settings, B.W.cur), sav = amountAt(settings.jointSavings, settings.savingsLater, B.W.cur);   // the joint savings can start later too (KK 30 Dec 2026)
  const left = pay - tax - costs - sav - school;
  return {steps: [["Pay coming in", pay], ["Less tax set aside", -tax], ["Less joint costs", -costs], ["Less joint savings", -sav], ["Less school fees", -school]],
          left, each: left / 2};
}

/* Mortgage: months to pay off a balance at an annual rate with a monthly payment. Same annuity maths as the
   household scenario model (05-scenario-model.md): interest charged monthly at rate/12. */
function payoff(balance, ratePct, monthly, fromMonth, maxMonths = 600){
  let b = balance, n = 0, interest = 0; const r = ratePct / 100 / 12;
  if (monthly <= b * r) return {months: Infinity, interest: Infinity, end: null};
  while (b > 0.005 && n < maxMonths){ const i = b * r; interest += i; b = b + i - monthly; n++; }
  return {months: n, interest, end: addM(fromMonth, n)};
}
function minRepayment(limit, ratePct, months){ const r = ratePct / 100 / 12; return limit * r / (1 - Math.pow(1 + r, -months)); }

/* Subscription checker (23 Dec 2026). Finds payments that repeat on a steady rhythm from the same payee.
   txns rows: [id, date, amount (card fee included), payee, acct, line, how, own, split, bank amount if a fee was added]. Only money out, never moves between our own accounts.
   skipLine(lineId) -> true leaves a line out (allowances, mortgage). Returns one row per payee, newest first. */
function payeeKey(p){
  const words = String(p || "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/)
    .filter(w => w && !/\d/.test(w) && w.length > 1 && !["AUS","AU","AUSTRALIA","PTY","LTD","THE","COM","WWW","HTTPS","SYDNEY","SYDN","MELBOURNE","PERTH","NORTH","SURRY","HILLS","INTERNET","ONLINE"].includes(w));
  return words.slice(0, 3).join(" ");
}
const RHYTHMS = [["Weekly", 7, 2, 52], ["Fortnightly", 14, 3, 26], ["Monthly", 30.4, 5, 12], ["Every 2 months", 61, 8, 6], ["Quarterly", 91, 12, 4], ["Every 6 months", 182, 20, 2], ["Yearly", 365, 30, 1]];
function findRecurring(txns, today, skipLine = () => false){
  const t0 = new Date(String(today).slice(0, 10) + "T00:00:00").getTime(), day = 864e5;
  const groups = new Map();
  for (const [id, date, amt, payee, acct, line, how, own] of txns || []){
    if (!(amt < 0) || own || how === "pair" || how === "loan" || skipLine(line) || /^ONLINE\s/i.test(payee || "")) continue;   // ONLINE = bank transfers
    const k = payeeKey(payee); if (!k) continue;
    const t = new Date(String(date).slice(0, 10) + "T00:00:00").getTime();
    if (t0 - t > 400 * day) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({id, t, date: String(date).slice(0, 10), amt: -amt, payee, acct, line});
  }
  const med = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : 0; };
  const out = [];
  for (const [key, list] of groups){
    // one payment a day at most per payee: same-day splits are one charge
    const byDay = new Map(); for (const x of list){ const o = byDay.get(x.date); if (o) o.amt += x.amt; else byDay.set(x.date, {...x}); }
    const pays = [...byDay.values()].sort((a, b) => a.t - b.t);
    if (pays.length < 3) continue;
    const gaps = pays.slice(1).map((p, i) => (p.t - pays[i].t) / day);
    const g = med(gaps);
    const r = RHYTHMS.find(([, d, tol]) => Math.abs(g - d) <= tol); if (!r) continue;
    const [label, every, tol, perYear] = r;
    const onBeat = gaps.filter(x => Math.abs(x - every) <= tol * 1.5).length;
    if (onBeat < Math.max(2, Math.ceil(gaps.length * 0.6))) continue;
    const amts = pays.map(p => p.amt), usual = med(amts.slice(-4));
    // steady amounts: most payments within 25% of the usual one (subscriptions, not shopping)
    if (amts.filter(a => Math.abs(a - usual) <= 0.25 * usual).length < Math.ceil(amts.length * 0.6)) continue;
    if (label === "Weekly" && usual > 500) continue;
    const last = pays[pays.length - 1], prev = pays[pays.length - 2];
    const next = last.t + every * day, overdue = (t0 - next) / day;
    if (overdue > 120) continue;                                        // long gone: not worth listing
    const flags = [];
    if (overdue > Math.max(tol * 2, 10)) flags.push("stopped");
    if (last.amt > prev.amt * 1.05 && last.amt - prev.amt >= 1) flags.push("up");
    if ((t0 - pays[0].t) / day < every * 3.5 && pays.length <= 3) flags.push("new");
    out.push({key, payee: last.payee, rhythm: label, every, usual, last: last.amt, prev: prev.amt, lastDate: last.date,
              next: new Date(next).toISOString().slice(0, 10), yearly: flags.includes("stopped") ? 0 : (flags.includes("up") ? last.amt : usual) * perYear,
              count: pays.length, line: last.line, acct: last.acct, flags, pays});
  }
  return out.sort((a, b) => b.yearly - a.yearly);
}

/* Monthly transfers (KK 29 Dec 2026): a plan of how a month's pay moves through the accounts. The plan is a tree saved in the database.
   A node has amt (a month, or each week when it has a weekday in week, 0 = Sunday), or rest: an even share of what its parent has left. later: [[month, amount]].
   wk marks a monthly amount that is paid out weekly: true = every week of the year, or the number of weekly payouts it covers.
   plus: the id of a set monthly step elsewhere in the plan that lands in this same account, so its money flows on from here too. */
const dowCount = (m, dow) => { const [y, mo] = m.split("-").map(Number); let n = 0; for (let d = new Date(Date.UTC(y, mo - 1, 1)); d.getUTCMonth() === mo - 1; d = new Date(+d + 864e5)) if (d.getUTCDay() === dow) n++; return n; };
function flow(nodes, m){
  const at = n => { let v = n.amt; for (const [from, a] of n.later || []) if (ym(from) <= m) v = a; return v; };
  const spot = new Map(), walk = (ns, from) => ns.forEach(n => { spot.set(n.id, {n, from}); walk(n.kids || [], n.name); }); walk(nodes, null);
  const one = (n, share) => {
    const src = n.plus && spot.get(n.plus), joined = src && !src.n.rest ? {amt: at(src.n), from: src.from} : null, total = share + (joined ? joined.amt : 0);
    const fixed = (n.kids || []).map(k => k.rest ? null : at(k) * (k.week == null ? 1 : dowCount(m, k.week)));
    const used = fixed.reduce((s, v) => s + (v || 0), 0), rests = fixed.filter(v => v == null).length;
    const kids = (n.kids || []).map((k, i) => one(k, fixed[i] == null ? (total - used) / rests : fixed[i]));
    return {...n, joined, each: n.rest ? null : at(n), times: n.week == null ? null : dowCount(m, n.week), perWeek: !n.wk ? null : n.wk === true ? total * 12 / 52 : total / n.wk, total, kids, gap: kids.length && !rests ? Math.round((total - used) * 100) / 100 : 0};
  };
  return nodes.map(n => one(n, at(n) * (n.week == null ? 1 : dowCount(m, n.week))));
}
/* Each account's balance, day by day, for the next 12 months (KK 29 Dec 2026): from today's bank balance, the transfer plan and the forecasts.
   tree = the plan with the private side already hung on it. timing: {pay: {root id: day of the month}, weekday, on: {node id: weekday}}.
   Pay lands on its day, or the Friday before a weekend; money moves on the same day, and weekly payouts on the weekday.
   A budget account that is much the same every month is spread over its days. An uneven one falls on the day it was paid last year, else on the 1st, the cautious guess.
   When two accounts pay for the same budget account, the first in the plan pays its smallest month and the second pays the rest. */
function accountsAhead(D, tree, timing, side){
  const day = 864e5, iso = t => new Date(t).toISOString().slice(0, 10), at = s => Date.parse(String(s).slice(0, 10) + "T00:00:00Z"), today = at(D.today), cur = iso(today).slice(0, 7);
  const months = Array.from({length: 13}, (_, i) => addM(cur, i)), end = at(months[12] + "-01") + (dim(months[12]) - 1) * day, T = timing || {}, wkday = T.weekday ?? 3;
  const payDate = (m, d) => { const t = at(`${m}-${String(Math.min(d, dim(m))).padStart(2, "0")}`), w = new Date(t).getUTCDay(); return t - (w === 6 ? 1 : w === 0 ? 2 : 0) * day; };
  const acc = new Map((D.accounts || []).filter(a => a.bal != null).map(a => [a.id, {id: a.id, label: a.label, owner: a.owner, role: a.role, bal: +a.bal, balDate: String(a.balDate).slice(0, 10), balDate0: String(a.balDate).slice(0, 10), ev: [], planned: false}]));
  // 29 Dec 2026: payments still pending count too, or the balance looks days old. Ones on or before the last settled day are already in it.
  const pend = (D.pending || []).map(p => ({d: String(p[1]).slice(0, 10), amt: +p[2], id: p[4]})), spent = new Map();
  for (const a of acc.values()){ const mine = pend.filter(p => p.id === a.id && p.d > a.balDate && !(D.txns || []).some(x => x[4] === a.id && Math.abs(+x[2] - p.amt) < 0.005 && String(x[1]).slice(0, 10) >= p.d)); if (!mine.length) continue;
    a.bal = Math.round((a.bal + mine.reduce((t, p) => t + p.amt, 0)) * 100) / 100; a.balDate = mine.map(p => p.d).sort().pop(); a.pending = mine.length;
    spent.set(a.id, mine.filter(p => p.amt < 0 && !pend.some(o => o.id !== p.id && Math.abs(o.amt + p.amt) < 0.005)).reduce((t, p) => t - p.amt, 0)); }
  const put = (id, t, amt, what, kind, other, line) => { const a = acc.get(id); if (!a) return; a.planned = true; if (amt && t <= end && t >= today && !(t === today && a.balDate === D.today)) a.ev.push({t, amt, what, kind, other, line}); };
  const firstM = months[1];
  for (const m of months){
    const roots = flow(tree, m < firstM ? firstM : m);
    const go = (n, from, fromName, pay) => {
      const inn = n.total - (n.joined ? n.joined.amt : 0), to = n.acct, days = [];
      if (n.wk === true || n.week != null){ const w = n.week ?? (T.on || {})[n.id] ?? wkday; for (let t = at(m + "-01"); iso(t).slice(0, 7) === m; t += day) if (new Date(t).getUTCDay() === w) days.push(t); }
      else if (n.wk){ if (pay >= today) { const z = payD(m, 31);
        for (let i = 0; i < n.wk; i++){ const t = pay + 7 * (n.wk < 4 ? i + 1 : i) * day; days.push(t > z && t <= z + 2 * day ? z : t); } } }   // a week that falls a day or two into the next month counts in its own (KK 30 Dec 2026: paid on 8 Feb, the fourth fell on 1 Mar, so Feb had three and Mar five)
        // the plan starts with the next pay; a whole month's weeks start on pay day
      else days.push(n.day && pay >= today ? payDate(m, n.day) : pay);   // a card the bank clears on its own due date, after pay day
      const each = n.week != null ? n.total / n.times : n.wk ? n.perWeek : inn, kind = n.wk || n.week != null ? "weekly" : "monthly";
      if (from !== to) for (const t of days){ if (from) put(from, t, -each, n.name, kind, to, !to && Array.isArray(n.pays) && n.pays.length === 1 ? n.pays[0] : undefined); if (to) put(to, t, each, fromName || "From pay", kind, from); }
      n.kids.forEach(k => go(k, to || null, n.as || (n.name && "From " + n.name), pay));   // a step can say what its money is called when it arrives
    };
    roots.forEach(r => go(r, null, null, payDate(m, (T.pay || {})[r.id] || 1)));
  }
  // what each account pays for
  const X = index(D), W = windowMonths(D.today, 0, 12), all = [], walk = ns => ns.forEach(n => { all.push(n); walk(n.kids || []); }); walk(tree);
  const pays = paysFor(D, tree, months[1], months[12]), payers = new Map();
  // An account goes by its name in the plan (KK 29 Dec 2026); the bank's own name is kept beside it.
  const called = new Set(); for (const n of all){ const a = acc.get(n.acct); if (a && n.name && !called.has(a.id)){ called.add(a.id); if (n.name !== a.label){ a.bank = a.label; a.label = n.name; } } }
  for (const n of all) if (n.acct) for (const l of pays.get(n.id) || []){ if (!payers.has(l.id)) payers.set(l.id, {l, ids: []}); const p = payers.get(l.id); if (!p.ids.includes(n.acct)) p.ids.push(n.acct); }
  const lastDay = (id, m) => { const p = addM(m, -12); let best = null; for (const x of D.txns || []) if (x[5] === id && String(x[1]).slice(0, 7) === p && +x[2] < 0 && (!best || +x[2] < best[0])) best = [+x[2], +String(x[1]).slice(8, 10)]; return best ? best[1] : 1; };
  // An account that starts later in the plan pays for nothing before then; until it does, the one that pays for the rest does (KK 30 Dec 2026)
  const starts = new Map(all.filter(n => n.acct && !n.amt && !n.rest && (n.later || []).length).map(n => [n.acct, n.later.map(x => ym(x[0])).sort()[0]])), restOf = all.find(n => n.pays === "rest" && n.acct && !n.mine), payer = (id, m) => restOf && starts.get(id) > m ? restOf.acct : id;
  for (const {l, ids} of payers.values()){
    const rows = lineMonths(l, X, W).filter(r => r.m >= cur && r.m <= months[12]), full = rows.filter(r => r.m > cur).map(r => r.forecast), least = Math.min(...full);
    ids.forEach((own, i) => { const part = v => ids.length === 1 ? v : i === 0 ? Math.min(v, least) : i === 1 ? Math.max(v - least, 0) : 0, vs = full.map(part), lo = Math.min(...vs), even = lo > 0 && Math.max(...vs) <= lo * 1.5;
      for (const r of rows){ const id = payer(own, r.m); let v = part(r.m === cur ? r.left : r.forecast);
        if (r.m === cur && v > 0){ const used = Math.min(v, spent.get(id) || 0); v -= used; if (used) spent.set(id, spent.get(id) - used); }   // pending spending is part of this month's
        if (!(v > (r.m === cur ? 1 : 0))) continue;
        if (even){ const a = r.m === cur ? today + day : at(r.m + "-01"), z = at(r.m + "-01") + (dim(r.m) - 1) * day, n = Math.round((z - a) / day) + 1; if (n > 0) for (let t = a; t <= z; t += day) put(id, t, -v / n, l.name, "spread", null, l.id); }
        else put(id, r.m === cur ? Math.max(today + day, payD(r.m, lastDay(l.id, r.m))) : payD(r.m, lastDay(l.id, r.m)), -v, l.name, "bill", null, l.id); } });
  }
  // Money that isn't pay but lands in an account of the plan, such as gifts (KK 30 Dec 2026): gets: [line ids]. On the day the biggest one came last year, else the month's last day, the cautious guess.
  // This month is left out: what has come is in the balance, and what hasn't may never.
  for (const n of all) if (n.acct) for (const id of n.gets || []){ const l = (D.lines || []).find(x => x.id === id && x.dir === "in"); if (!l) continue;
    for (const r of lineMonths(l, X, W)) if (r.m > cur && r.m <= months[12] && r.forecast > 0){ const was = (D.txns || []).filter(x => x[5] === id && String(x[1]).slice(0, 7) === addM(r.m, -12) && +x[2] > 0).sort((x, y) => y[2] - x[2])[0];
      put(n.acct, payD(r.m, was ? +String(was[1]).slice(8, 10) : 31), r.forecast, l.name, "bill", null, id); } }
  function payD(m, d){ return at(`${m}-${String(Math.min(d, dim(m))).padStart(2, "0")}`); }
  // A card paid by its statement (KK 30 Dec 2026): each payment is what was owed on the statement day, not the plan's average month. Spending after that day waits for the next one.
  for (const n of all){ const c = n.stmt && acc.get(n.acct); if (!c || c.stmt) continue; c.stmt = true; let paid = 0;
    const buys = [...(D.txns || []).filter(x => x[4] === c.id && +x[2] < 0).map(x => ({t: at(x[1]), amt: -x[2]})), ...pend.filter(p => p.id === c.id && p.amt < 0 && p.d > c.balDate0).map(p => ({t: at(p.d), amt: -p.amt}))];
    for (const e of c.ev.filter(e => e.amt > 0 && e.kind === "monthly").sort((x, y) => x.t - y.t)){
      let m = iso(e.t).slice(0, 7), S = payD(m, n.stmt); if (S >= e.t) S = payD(m = addM(m, -1), n.stmt);
      const owed = -c.bal + (S < today ? -buys.filter(b => b.t > S).reduce((t, b) => t + b.amt, 0) : c.ev.filter(x => x.amt < 0 && x.t <= S).reduce((t, x) => t - x.amt, 0)), due = Math.max(0, Math.round((owed - paid) * 100) / 100), f = (acc.get(e.other) || {ev: []}).ev.find(x => x.t === e.t && x.other === c.id && x.amt < 0);
      paid += due; e.amt = due; if (f) f.amt = -due; } }
  for (const a of acc.values()) a.ev = a.ev.filter(e => e.amt);
  const owners = sideOwners(side, (D.me || {}).side), out = [...acc.values()];
  for (const a of out){
    a.ev.sort((x, y) => x.t - y.t || y.amt - x.amt);   // on one day money in is counted first
    let b = a.bal, i = 0, pays2 = 0; a.series = []; a.first = null; a.low = {d: iso(today), bal: a.bal}; a.extra = null;
    for (let t = today; a.planned && t <= end; t += day){
      while (i < a.ev.length && a.ev[i].t === t){ if (a.ev[i].kind === "monthly" && a.ev[i].amt > 0) pays2++; b += a.ev[i].amt; a.ev[i].bal = b; i++; }
      const r = Math.round(b * 100) / 100; a.series.push([iso(t), r]);
      if (r < a.low.bal - 0.005) a.low = {d: iso(t), bal: r};
      if (r <= -1){ if (!a.first) a.first = {d: iso(t), bal: r}; const x = pays2 ? -r / pays2 : Infinity; a.extra = Math.max(a.extra || 0, x); }
    }
    const open = a.series.filter(x => x[0].slice(0, 7) === cur).pop();
    a.drift = a.planned ? (b - (open ? open[1] : a.bal)) / 12 : 0;   // twelve whole months, so part of a month can't tip it
    const card = a.role === "card" || a.role === "loan";
    a.state = !a.planned ? "none" : card ? (a.role === "card" && !a.stmt && a.drift <= -50 ? "growing" : "ok") : a.first && a.drift <= -50 ? "drift" : a.first ? "short" : "ok";
    if (a.state === "short"){ const lowT = at(a.low.d), by = new Map(); for (const e of a.ev) if (e.amt < 0 && e.t <= lowT && e.t > lowT - 31 * day){ const o = by.get(e.what) || {what: e.what, n: 0, amt: 0}; o.n = e.kind === "spread" ? 1 : o.n + 1; o.amt -= e.amt; by.set(e.what, o); } a.why = [...by.values()].sort((x, y) => y.amt - x.amt).slice(0, 3); }
  }
  const seen = out.filter(a => owners.includes(a.owner));
  // only an account of the same side: joint money never covers a private shortfall, or the other way round
  for (const a of seen) if (a.state === "short"){ const ok = seen.filter(o => o !== a && o.owner === a.owner && o.planned && o.state === "ok" && o.role !== "card" && o.role !== "loan" && o.low.bal + a.low.bal >= 0).sort((x, y) => y.low.bal - x.low.bal)[0]; a.cover = ok ? {label: ok.label, left: ok.low.bal + a.low.bal} : null; }
  return seen;
}
/* Several accounts as one (KK 29 Dec 2026, no account picked): balances added up, card debt taken off, and money moving between them left out because it cancels. */
function accountsTogether(list, today){
  const on = list.filter(a => a.planned), ids = new Set(on.map(a => a.id)), day = 864e5, iso = t => new Date(t).toISOString().slice(0, 10), t0 = Date.parse(String(today).slice(0, 10) + "T00:00:00Z");
  const ev = on.flatMap(a => a.ev.filter(e => !ids.has(e.other)).map(e => ({...e, label: a.label}))).sort((x, y) => x.t - y.t || y.amt - x.amt), bal = on.reduce((t, a) => t + a.bal, 0);
  let b = bal, i = 0; const series = [], low = {d: iso(t0), bal: Math.round(bal * 100) / 100};
  for (let n = 0; n < Math.max(0, ...on.map(a => a.series.length)); n++){ const t = t0 + n * day; while (i < ev.length && ev[i].t <= t){ b += ev[i].amt; ev[i].bal = b; i++; } const r = Math.round(b * 100) / 100; series.push([iso(t), r]); if (r < low.bal - 0.005) Object.assign(low, {d: iso(t), bal: r}); }
  return {id: null, label: "All Accounts", bal, series, low, ev, n: on.length, cards: on.some(a => a.role === "card" || a.role === "loan")};
}
/* The events as a list a person can add up (KK 29 Dec 2026: "there should be more debits in the table"): everyday spending, which leaves a little each day,
   is gathered at least once a week and always before the next listed move, so each balance follows from the row above.
   One account shows a row for each budget line; several accounts together show a row for each account, or a year would run to thousands. */
function moveRows(a){
  const out = [], day = 864e5; let held = new Map(), from = null, last = null, bal = a.bal;
  const flush = () => { for (const g of [...held.values()].sort((x, y) => x.amt - y.amt)){ bal += g.amt; if (g.amt <= -0.5) out.push({t: last, amt: g.amt, bal, label: g.label, kind: "spread", parts: [...g.by.values()].sort((x, y) => x.amt - y.amt)}); } held = new Map(); from = null; };
  for (const e of a.ev){
    if (from != null && (e.kind !== "spread" || e.t >= from + 7 * day)) flush();
    if (e.kind !== "spread"){ bal = e.bal; out.push(e); continue; }
    if (from == null) from = e.t; last = e.t;
    const k = a.n ? e.label : e.line, g = held.get(k) || {label: e.label, amt: 0, by: new Map()}, p = g.by.get(e.line) || {line: e.line, what: e.what, amt: 0};
    g.amt += e.amt; p.amt += e.amt; g.by.set(e.line, p); held.set(k, g);
  }
  flush(); return out;
}
/* The same account a month at a time (KK 29 Dec 2026): what comes in and goes out, the lowest day and the balance the month ends on.
   The lowest day has to be there, because an account can run short mid-month and still end the month looking fine. */
function monthRows(a){
  const by = new Map();
  for (const [d, v] of a.series){ const m = d.slice(0, 7), r = by.get(m); if (!r) by.set(m, {m, in: 0, out: 0, low: v, lowOn: d, end: v}); else { if (v < r.low - 0.005){ r.low = v; r.lowOn = d; } r.end = v; } }
  for (const e of a.ev){ const r = by.get(new Date(e.t).toISOString().slice(0, 7)); if (r) r[e.amt > 0 ? "in" : "out"] += Math.abs(e.amt); }
  const out = [...by.values()]; out.forEach((r, i) => { r.open = i ? out[i - 1].end : r.end - r.in + r.out; }); return out;
}
/* What makes up each month (KK 29 Dec 2026): one row a forecast or transfer, its amount in every month, biggest first. */
function monthLines(a){
  const by = new Map(), ms = [...new Set(a.series.map(x => x[0].slice(0, 7)))], at = new Map(ms.map((m, i) => [m, i]));
  for (const e of a.ev){ const i = at.get(new Date(e.t).toISOString().slice(0, 7)); if (i == null) continue; const dir = e.amt > 0 ? "in" : "out", k = dir + "|" + (e.line ?? e.what); if (!by.has(k)) by.set(k, {dir, line: e.line, what: e.what, v: ms.map(() => 0), sum: 0}); const r = by.get(k); r.v[i] += Math.abs(e.amt); r.sum += Math.abs(e.amt); }
  return [...by.values()].sort((x, y) => y.sum - x.sum);
}
const dim = m => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };
/* The account the weekly money sits in: one pay in, a set amount out every week. Some gaps between pays hold five weeks, so it can run short.
   Pay lands on a set day, or the Friday before when that is a weekend. Returns one row a pay gap with the top-up that keeps it from going below zero. */
function holding({bal, balDate, payDay, payIn, out, week, months}){
  const iso = d => new Date(d).toISOString().slice(0, 10), day = 864e5, start = Date.parse(String(balDate).slice(0, 10) + "T00:00:00Z");
  const pay = m => { const d = new Date(Date.parse(m + "-" + String(payDay).padStart(2, "0") + "T00:00:00Z")), w = d.getUTCDay(); return +d - (w === 6 ? 1 : w === 0 ? 2 : 0) * day; };
  const rows = []; let b = bal, row = {from: iso(start), paid: false, weeks: 0, low: bal, top: 0, topOn: null}, m = String(balDate).slice(0, 7), next = pay(m);
  if (next <= start){ m = addM(m, 1); next = pay(m); }
  for (let t = start + day; rows.length < months; t += day){
    if (t === next){ rows.push({...row, to: iso(t)}); b += payIn; row = {from: iso(t), paid: true, weeks: 0, low: b, top: 0, topOn: null}; m = addM(m, 1); next = pay(m); }
    if (new Date(t).getUTCDay() === week){ row.weeks++; if (b < out){ row.top += out - b; row.topOn = row.topOn || iso(t); b = out; } b -= out; row.low = Math.min(row.low, b); }
  }
  return rows;
}

/* The transfers to make at the next pays (KK 29 Dec 2026), one entry a pay, soonest first. rows of one group happen on the same dates.
   A step with no account of its own (someone's half) that is split further is left out: its parts are what gets moved, so the pay-day rows from a pay add up to it. */
function nextPays(tree, timing, today){
  const T = timing || {}, day = 864e5, at = s => Date.parse(s + "T00:00:00Z"), iso = t => new Date(t).toISOString().slice(0, 10), from = at(String(today).slice(0, 10));
  const pay = (m, d) => { const t = at(`${m}-${String(Math.min(d, dim(m))).padStart(2, "0")}`), w = new Date(t).getUTCDay(); return t - (w === 6 ? 1 : w === 0 ? 2 : 0) * day; };
  return (tree || []).map(r => { const d = (T.pay || {})[r.id] || 1; let m = String(today).slice(0, 7); if (pay(m, d) < from) m = addM(m, 1); const on = pay(m, d), next = pay(addM(m, 1), d), root = flow(tree, m).find(x => x.id === r.id), groups = new Map();
    const go = (n, src) => { for (const k of n.kids){
      if (!k.acct && k.kids.length){ go(k, src); continue; }
      const wk = k.wk || k.week != null, w = k.week ?? (T.on || {})[k.id] ?? T.weekday ?? 3, days = [];
      if (!wk) days.push(on); else if (typeof k.wk === "number") for (let i = 0; i < k.wk; i++) days.push(on + 7 * (k.wk < 4 ? i + 1 : i) * day); else for (let t = on; t < next; t += day) if (new Date(t).getUTCDay() === w) days.push(t);
      if (!k.total){ go(k, k.name); continue; }   // a step that hasn't started yet
      const key = (wk ? "w" : "p") + days.map(iso).join(); if (!groups.has(key)) groups.set(key, {weekly: !!wk, day: wk && typeof k.wk !== "number" ? w : null, times: typeof k.wk === "number" ? k.wk : null, dates: days.map(iso), rows: []});
      groups.get(key).rows.push({id: k.id, to: k.name, from: src, amt: k.week != null ? k.each ?? k.total / k.times : k.perWeek ?? k.total - (k.joined ? k.joined.amt : 0), auto: !!k.auto, mine: !!k.mine});
      go(k, k.name); } };
    go(root, null);
    return {id: r.id, name: r.name, date: iso(on), total: root.total, groups: [...groups.values()].sort((a, b) => a.weekly - b.weekly || (a.dates[0] < b.dates[0] ? -1 : 1))}; }).sort((a, b) => a.date < b.date ? -1 : 1);
}

const api = {yearView, yearSum, openingAt, nextPays, dowCount, flow, periods, paysFor, accountsAhead, accountsTogether, moveRows, monthRows, monthLines, holding, ym, addM, mDiff, mLabel, fyOf, fyStart, windowMonths, sideOwners, index, matchBills, lineMonths, register, goals, build, allowance, taxHoldAt, payoff, minRepayment, payeeKey, findRecurring};
if (typeof module !== "undefined") module.exports = api; else root.NumbatCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
