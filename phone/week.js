/* Numbat for Android: the sums. Pure functions, no screen code (tests/week.test.js).
   The weekly limits are read from the rationale saved on each budget account, so changing the rationale changes the limit. */
(function (root) {
"use strict";
const DAY = 864e5, WEEKS = 4.33;
const day = d => String(d).slice(0, 10), at = d => Date.parse(day(d) + "T00:00:00Z"), ymd = t => new Date(t).toISOString().slice(0, 10);
const addD = (d, n) => ymd(at(d) + n * DAY), dow = d => (new Date(at(d)).getUTCDay() + 6) % 7;   // 0 = Monday
const cents = v => Math.round(v * 100) / 100;
function weekOf(d){ const from = addD(d, -dow(d)); return {from, to: addD(from, 6)}; }

/* "- 5 lunches at $20: $100" -> {n: 5, name: "lunches", price: 20}. Only a rationale that talks about a week counts. */
function limits(rat){
  const t = String(rat || "").replace(/\*\*/g, ""); if (!/\bweek(end)?\b/i.test(t)) return null;
  const items = [];
  for (const ln of t.split("\n")){ const m = /^\s*[-*•]\s*(\d+)\s+([a-z][^$:]*?)\s+at\s+\$(\d+(?:\.\d+)?)/i.exec(ln); if (m && +m[3] > 0) items.push({n: +m[1], name: m[2], price: +m[3]}); }
  if (!items.length) return null;
  const weekdays = /monday to friday|\bweekday/i.test(t), days = weekdays ? [0, 4] : /\bweekend/i.test(t) ? [5, 6] : [0, 6];
  return {items, days, total: cents(items.reduce((s, i) => s + i.n * i.price, 0))};
}
const title = s => s.replace(/\b[a-z]+/g, (w, i) => i && /^(or|and|a|the|of|in|at|for)$/.test(w) ? w : w[0].toUpperCase() + w.slice(1));
const single = s => s.replace(/(ch|sh|x|ss)es\b/gi, "$1").replace(/([^s\s])s\b/gi, "$1");
const many = s => /s\b/i.test(s) ? s : /\b(meal|snack|cafe|coffee|dinner|brunch)\b/i.test(s) ? s.replace(/\b(meal|snack|cafe|coffee|dinner)\b/gi, "$1s").replace(/\bbrunch\b/gi, "brunches").replace(/\bice cream\b/gi, "ice creams") : s;
const named = (s, n) => title(n === 1 ? single(s) : many(s));

/* The shop, without the bank's card numbers, dates and references. */
const LEAD = /^(?:.*? - )?(?:V\d{4} \d\d\/\d\d |(?:EFTPOS|POS) \d\d\/\d\d ?(?:\d\d:\d\d)? ?)/;
function core(p){ return String(p || "").replace(LEAD, "").replace(/\s+\d{8,}$/, "").trim(); }
function shop(p){
  let s = core(p).replace(/^(SQ|PAYPAL|LS|SP|ZLR|TST|IPY)\s?\*\s*/i, "").replace(/\s+\d{6,}.*$/, "").replace(/\s+(AUS?|PTY\.? LTD)$/i, "").replace(/\s{2,}/g, " ").trim();
  if (s === s.toUpperCase()) s = s.toLowerCase().replace(/(^|[\s/&*(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Iga|Bp|Nab|Hsbc|Eb|Atm|Wa)\b/g, x => x.toUpperCase());
  return s || "No name from the bank";
}
const STOP = new Set(["AUS", "AU", "AUSTRALIA", "PTY", "LTD", "THE", "COM", "WWW", "SYDNEY", "MELBOURNE", "PERTH", "INTERNET", "SQ", "PAYPAL", "LS", "POS", "EFTPOS"]);
const keys = new Map();   // worked out once per payee: To Check compares each purchase with thousands of others
function key(p){ let k = keys.get(p); if (k == null) keys.set(p, k = words(p)); return k; }
function words(p){ return core(p).toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 1 && !/\d/.test(w) && !STOP.has(w)).slice(0, 2).join(" "); }
/* What the bank text must contain for "always": the part that stays the same from one visit to the next. */
const GENERIC = /^(eftpos|visa|paypal|transfer|payment|internet|online|direct debit|purchase|pos|card)[\s*]*$/i;
function always(p){ const c = core(p); return c.length >= 5 && !GENERIC.test(c) ? c : null; }
/* Past purchases "always" could move too: same text, same person's accounts, and not decided by hand. */
function others(D, r, match){
  const own = new Map((D.accounts || []).map(a => [a.id, a.owner])), m = match.toLowerCase();
  return (D.txns || []).filter(t => t[0] !== r.id && !t[7] && /^(rule|category|none)$/.test(t[6]) && own.get(t[4]) === own.get(r.acct) && String(t[3] || "").toLowerCase().includes(m)).length;
}
function time(p){ const m = /(?:EFTPOS|POS) \d\d\/\d\d ?(\d\d:\d\d)/.exec(String(p || "")); return m && m[1] >= "04:00" ? m[1] : null; }

/* Everything bought, one shape: {id, date, spent, payee, acct, line, how, pending, guess}. Transfers between own accounts are left out. */
function purchases(D){
  const lines = new Map((D.lines || []).map(l => [l.id, l])), owner = new Map((D.accounts || []).map(a => [a.id, a.owner])), out = [];
  const isOut = id => { const l = lines.get(id); return !!l && l.dir === "out" && !l.transfer; };
  const usual = new Map();   // newest first, so the first one kept is the latest
  for (const t of D.txns || []){
    if (t[7] || t[6] === "share" || !isOut(t[5])) continue;
    out.push({id: t[0], date: day(t[1]), spent: -t[2], payee: t[3], acct: t[4], line: t[5], how: t[6], split: t[8] || null, bank: t[9] ?? null, pending: false});
    const l = lines.get(t[5]), k = owner.get(t[4]) + "|" + key(t[3]); if (t[6] !== "split" && !/_unsorted$/.test(l.key || "") && key(t[3]) && !usual.has(k)) usual.set(k, t[5]);
  }
  const wd = [...lines.values()].find(l => l.key === "k_eat_weekday"), we = [...lines.values()].find(l => l.key === "k_eat_weekend");
  // A purchase the bank hasn't finished is placed where that shop's last one went. One that has since posted under a new id is not counted twice.
  const posted = (D.txns || []).map(t => ({acct: t[4], amt: cents(t[9] ?? t[2]), d: at(t[1]), used: false}));
  for (const p of D.pending || []){
    if (!(+p[2] < 0) || /^(ONLINE|INTERNET|DDR|Loan Payment)\b/i.test(p[3] || "")) continue;
    const twin = posted.find(x => !x.used && x.acct === p[4] && x.amt === cents(+p[2]) && x.d >= at(p[1]) - 2 * DAY && x.d <= at(p[1]) + 5 * DAY); if (twin){ twin.used = true; continue; }
    let line = usual.get(owner.get(p[4]) + "|" + key(p[3])) ?? null;
    if (wd && we && (line === wd.id || line === we.id)) line = dow(p[1]) >= 5 ? we.id : wd.id;
    out.push({id: p[0], date: day(p[1]), spent: -p[2], payee: p[3], acct: p[4], line, how: "pending", split: null, bank: null, pending: true});
  }
  return out.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
}

/* Which item of the rationale each purchase is. picks: {transaction id: item name} chosen by hand, and those always win.
   Otherwise the closest price; items at much the same price (lunch and dinner) fill up in the order written, except after 5 pm. */
function count(lim, rows, picks = {}){
  const items = lim.items.map(i => ({...i, rows: []})), other = [], list = [...rows].filter(r => r.spent > 0).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (time(a.payee) || "") < (time(b.payee) || "") ? -1 : 1);
  const rest = [];
  for (const r of list){ const p = picks[r.id], it = p && items.find(i => i.name === p); if (it) it.rows.push(r); else if (p) other.push({...r, as: p}); else rest.push(r); }
  for (const r of rest){
    const gap = i => Math.abs(i.price - r.spent), best = Math.min(...items.map(gap)), near = items.find(i => gap(i) === best);
    const same = items.filter(i => Math.max(i.price, near.price) / Math.min(i.price, near.price) <= 1.35), late = (time(r.payee) || "") >= "17:00" && same.find(i => /dinner/i.test(i.name));
    (late || same.find(i => i.rows.length < i.n) || same[0]).rows.push(r);
  }
  for (const i of items){ i.used = i.rows.length; i.left = i.n - i.used; i.rows.sort((a, b) => a.date < b.date ? 1 : -1); }
  return {items, other, spent: cents(rows.reduce((s, r) => s + r.spent, 0)), total: lim.total};
}

/* One side of a week: "mine" (my own accounts, and my goals) or "joint". A purchase without an account yet goes by the bank account that paid. */
function sided(D, K, side){
  const owner = side === "mine" ? (D.me || {}).side : "joint", lines = new Map((D.lines || []).map(l => [l.id, l.owner])), accts = new Map((D.accounts || []).map(a => [a.id, a.owner]));
  return {...K, cards: K.cards.filter(c => c.line.owner === owner), none: side === "mine" ? K.none : [], inWeek: K.inWeek.filter(r => (r.line ? lines.get(r.line) : accts.get(r.acct)) === owner)};
}

/* One week for every account whose rationale counts things, and what the goals say to leave out (calc.js works those out). */
function week(D, from, all = purchases(D)){
  const to = addD(from, 6), picks = ((D.settings || {}).meals || {}).picks || {}, goals = (((D.settings || {}).goals || {}).list || []), side = (D.me || {}).side, C = root.NumbatCalc || (typeof require !== "undefined" ? require("../calc.js") : null);
  const inWeek = all.filter(r => r.date >= from && r.date <= to), cards = [];
  const none = C ? goals.filter(g => !g.limit && day(g.from) <= to).map(g => { const start = day(g.from) > from ? day(g.from) : from;
    // pending rows take part too, as if they had posted
    const txns = [...(D.txns || []), ...inWeek.filter(r => r.pending && r.line).map(r => [r.id, r.date, -r.spent, r.payee, r.acct, r.line, "rule", false])].filter(t => day(t[1]) <= to);
    const s = C.goals({...D, txns}, [{...g, from: start}], side)[0]; return s ? {name: g.name, note: g.note || "", lines: g.lines || (g.line ? [g.line] : []), n: s.since.n, spent: s.since.spent, from: day(g.from)} : null; }).filter(Boolean) : [];
  for (const l of D.lines || []){ if (l.dir !== "out" || l.retired) continue; const lim = limits(l.rat); if (!lim) continue;
    const rows = inWeek.filter(r => r.line === l.id); cards.push({line: l, lim, from: addD(from, lim.days[0]), to: addD(from, lim.days[1]), rows, ...count(lim, rows, picks)}); }
  // a breakfast marked by hand counts against a no-breakfast goal too, where the bank gave no time to tell by
  for (const g of none) if (/breakfast/i.test(g.name)) for (const c of cards) if (g.lines.includes(c.line.id)) g.n = Math.max(g.n, c.other.filter(r => r.as === "breakfast" && r.date >= g.from).length);
  return {from, to, cards, none, inWeek};
}

/* Everyday accounts bought from in most weeks, as a weekly share of this month's forecast (a month is 4.33 weeks, as in the rationales). */
function weekly(D, from, all = purchases(D)){
  const month = addD(from, 6) > day(D.today) ? day(D.today).slice(0, 7) : addD(from, 6).slice(0, 7), fc = new Map((D.budget || []).filter(b => day(b[1]).slice(0, 7) === month && b[3] !== "off").map(b => [b[0], +b[2]]));
  const S = D.settings || {}, bills = new Set([...((S.bills || {}).list || []), ...((S.mybills || {}).list || [])]), to = addD(from, 6), out = [];
  for (const l of D.lines || []){
    const f = fc.get(l.id) || 0; if (l.dir !== "out" || l.transfer || l.retired || bills.has(l.id) || f <= 0 || limits(l.rat)) continue;
    const weeks = new Set(all.filter(r => r.line === l.id && r.spent > 0 && r.date < from && r.date >= addD(from, -56)).map(r => weekOf(r.date).from)); if (weeks.size < 5) continue;
    const spent = cents(all.filter(r => r.line === l.id && r.date >= from && r.date <= to).reduce((s, r) => s + r.spent, 0)), lim = cents(f / WEEKS); out.push({line: l, spent, lim, left: cents(lim - spent)});
  }
  return out.sort((a, b) => a.line.name.localeCompare(b.line.name));
}

/* Purchases worth a look: not sorted, a question Claude left, or placed only by the bank's own category at a shop that hasn't gone there before. */
/* "Actuals verified" on an account confirms every purchase it held up to that day (Kostas, 2 Jan 2027: don't bring those up again). at is a UTC time; the day is Perth's. */
function verified(l){ const c = ((l || {}).checks || {}).actuals; return c && c.on && c.at ? ymd(Date.parse(c.at) + 8 * 36e5) : ""; }
function toCheck(D, all = purchases(D)){
  const ask = new Map((((D.settings || {}).ask || {}).list || []).map(a => [a.id, a])), lines = new Map((D.lines || []).map(l => [l.id, l])), since = addD(D.today, -45), out = [];
  const seen = (r, line) => all.filter(x => x !== r && !x.pending && x.how !== "split" && key(x.payee) && key(x.payee) === key(r.payee) && (line == null ? !/_unsorted$/.test((lines.get(x.line) || {}).key || "") : x.line === line));
  const eat = l => /^k_eat_/.test((lines.get(l) || {}).key || ""), same = (a, b) => a === b || eat(a) && eat(b);
  // a big chain's other branches count as the same shop: "COLES 0311 TOWN" after "COLES 4824 ELSEWHERE", when both go to the same account
  const first = p => { const w = key(p).split(" ")[0]; return w.length >= 5 ? w : null; }, chain = r => first(r.payee) && all.some(x => x !== r && !x.pending && x.how !== "split" && first(x.payee) === first(r.payee) && same(x.line, r.line));
  for (const r of all){
    if (r.pending) continue; const q = ask.get(r.id), un = /_unsorted$/.test((lines.get(r.line) || {}).key || "");
    if (r.how === "override" || r.how === "split") continue;   // already decided by hand
    if (!un && r.date <= verified(lines.get(r.line))) continue;
    if (q) out.push({...r, why: q.q || "Is this on the right account?", suggest: lines.has(q.line) ? q.line : un ? null : r.line, asked: true});
    else if (r.date < since) continue;
    else if (un){ const b = seen(r, null)[0]; out.push({...r, why: "Not sorted yet", suggest: b ? b.line : null}); }
    else if (r.how === "category" && r.spent > 0 && !seen(r, null).some(x => same(x.line, r.line)) && !(chain(r) && !seen(r, null).length)) out.push({...r, why: seen(r, null).length ? "This shop usually goes somewhere else" : "First time at this shop", suggest: r.line});
  }
  return out.sort((a, b) => (b.asked ? 1 : 0) - (a.asked ? 1 : 0) || (a.date < b.date ? 1 : -1));
}

/* This month against the forecast, by category, for one side ("mine" or "joint"). Pending purchases count. */
function month(D, side, m, all = purchases(D)){
  const owner = side === "mine" ? (D.me || {}).side : "joint", S = D.settings || {}, bills = new Set([...((S.bills || {}).list || []), ...((S.mybills || {}).list || [])]), groups = new Map();
  const fc = new Map((D.budget || []).filter(b => day(b[1]).slice(0, 7) === m && b[3] !== "off").map(b => [b[0], +b[2]]));
  for (const l of D.lines || []){
    if (l.owner !== owner || l.dir !== "out" || l.transfer || l.inCash === false) continue;
    const rows = all.filter(r => r.line === l.id && r.date.slice(0, 7) === m), spent = cents(rows.reduce((s, r) => s + r.spent, 0)), f = fc.get(l.id) || 0; if (!spent && !f) continue;
    const g = groups.get(l.grp) || {name: l.grp, spent: 0, fc: 0, lines: []}; g.spent = cents(g.spent + spent); g.fc = cents(g.fc + f); g.lines.push({line: l, spent, fc: f, left: cents(f - spent), bill: bills.has(l.id), n: rows.length}); groups.set(l.grp, g);
  }
  const list = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name)); for (const g of list){ g.left = cents(g.fc - g.spent); g.lines.sort((a, b) => a.line.name.localeCompare(b.line.name)); }
  const spent = cents(list.reduce((s, g) => s + g.spent, 0)), f = cents(list.reduce((s, g) => s + g.fc, 0)); return {m, side, groups: list, spent, fc: f, left: cents(f - spent)};
}
const api = {weekOf, addD, dow, limits, named, title, core, shop, key, always, others, time, purchases, count, week, sided, weekly, verified, toCheck, month, WEEKS};
if (typeof module !== "undefined") module.exports = api; else root.NumbatWeek = api;
})(typeof self !== "undefined" ? self : globalThis);
