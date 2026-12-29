/* Numbat household: the screens. All data arrives from hh_load() already filtered to what the signed-in
   person may see; nothing here decides privacy. Saves go through NumbatHost (test mode never keeps them). */
(function () {
"use strict";
const H = window.NumbatHost, C = window.NumbatCalc, L = window.NumbatLong, U = window.NumbatSuper;
const $ = s => document.querySelector(s);
const nf0 = new Intl.NumberFormat("en-AU", {maximumFractionDigits: 0});
const nf2 = new Intl.NumberFormat("en-AU", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const money = v => (v < 0 ? "-$" : "$") + nf0.format(Math.abs(Math.round(v || 0)));
const money2 = v => (v < 0 ? "-$" : "$") + nf2.format(Math.abs(v || 0));
const kfmt = v => (v < 0 ? "-$" : "$") + (Math.abs(v) >= 1e6 ? (Math.abs(v) / 1e6).toFixed(1) + "m" : Math.round(Math.abs(v) / 1000) + "k");
const MS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const dfmt = d => { if (!d) return ""; const [y, m, dd] = String(d).slice(0, 10).split("-"); return `${+dd} ${MS[+m - 1]} ${y.slice(2)}`; };
const time = d => new Date(d).toLocaleTimeString("en-AU", {hour: "numeric", minute: "2-digit"}).replace(" ", " ").toLowerCase();
const when = t => { const d = new Date(t); return `${d.getDate()} ${MS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}, ${time(t)}`; };   // a moment in local time: the date part of the stored text is UTC
const mLong = m => `${MS[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
const parseMoney = s => { const v = parseFloat(String(s).replace(/[$,\s]/g, "")); return isFinite(v) ? v : null; };
function h(tag, attrs, ...kids){
  const e = document.createElement(tag);
  for (const k in attrs || {}){ const v = attrs[k]; if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "class") e.className = v; else e.setAttribute(k, v === true ? "" : v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const SVG = "http://www.w3.org/2000/svg";
function s(tag, attrs, text){ const e = document.createElementNS(SVG, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }

/* ---------- state ---------- */
let D = null, B = null, side = "joint", route = {view: "overview", q: {}}, savedAt = null, loading = false;
const linesById = () => new Map((D.lines || []).map(l => [l.id, l]));
const acctById = () => new Map((D.accounts || []).map(a => [a.id, a]));
const hasMine = () => !!(D && D.me && (D.lines || []).some(l => l.owner === D.me.side));
const ownerLabel = o => o === "joint" ? "Joint" : "Mine";
const setting = k => (D && D.settings && D.settings[k]) || {};

function parseRoute(){
  const [v, qs] = location.hash.replace(/^#/, "").split("?");
  route = {view: ["overview","budget","transactions","subscriptions","plans","transfers","accounts"].includes(v) ? v : "overview", q: Object.fromEntries(new URLSearchParams(qs || ""))};
  if (v === "mortgage" || v === "longterm"){ route.view = "plans"; route.sec = v === "mortgage" ? "loan" : "longterm"; }   // old links (KK 26-Dec-2026: three pages merged)
  if (v === "super"){ route.view = "plans"; route.sec = "super"; }
  if (v === "spending") route.view = "budget";   // old links (KK 27-Dec-2026: the tab was called Spending)
}
function go(view, q){ const qs = new URLSearchParams(q || {}).toString(); location.hash = view + (qs ? "?" + qs : ""); }

// a budget account's name that opens its forecast (KK 29 Dec 2026)
const lineLink = (id, text) => id && linesById().has(id) ? h("a", {href: `#budget?line=${id}`, title: "Open the forecast"}, text) : text;
/* Back button: each screen in the tab's history is numbered, so Back never leaves Numbat, and going back returns to the same place on the page. */
let at = 0; const places = {};
function track(){ const seen = history.state && history.state.n != null, back = seen && history.state.n < at; if (!seen) history.replaceState({n: at + 1}, ""); at = history.state.n; $("#back").disabled = at < 1; return back; }
function stamp(){
  const el = $("#stamp"); if (!D) return;
  el.textContent = (savedAt ? `${savedAt.word} ${time(savedAt.at)} · ` : "") + `Bank data ${dfmt(String(D.synced || "").slice(0, 10))}`;
  el.title = "Bank data comes from PocketSmith each night. Last synced " + (D.synced ? new Date(D.synced).toLocaleString("en-AU") : "never");
}
function rebuild(){ if (D && !hasMine()) side = "joint"; B = C.build(D, side); }
async function refresh(quiet){
  if (loading) return; loading = true;
  try { D = await H.load(); rebuild(); render(); }
  catch (e){ banner("Could not load the data: " + e.message + " Refresh to try again.", true); if (!quiet) throw e; }
  finally { loading = false; }
}
/* Every change goes through here: save, then reload so all screens agree. In test mode the answer already holds the new state. */
let saving = Promise.resolve();
function change(fn, args){ return saving = send(fn, args); }
async function send(fn, args){
  try {
    const r = await H[fn](args);
    if (r && r.data){ D = r.data; } else { D = await H.load(); }
    savedAt = {word: "Saved", at: new Date()}; rebuild(); render(); return true;
  } catch (e){ banner("Could not save that change: " + e.message, true); render(); return false; }
}
/* Refresh button (KK 27-Dec-2026): let a save finish first, load the data again in place, and reload the page only if a newer version of the app is out. */
async function refreshNow(){
  const b = $("#refresh"); if (b.disabled) return;
  b.disabled = true; b.setAttribute("aria-busy", "true");
  try {
    await saving; while (loading) await new Promise(r => setTimeout(r, 50));
    $("#banners").replaceChildren(); await refresh(false);
    savedAt = {word: "Updated", at: new Date()}; stamp();
    if (await H.newVersion()) location.reload();
  } catch (e){ /* refresh has already said what went wrong */ }
  finally { b.disabled = false; b.removeAttribute("aria-busy"); }
}
function banner(text, err){ const b = $("#banners"); b.replaceChildren(h("div", {class: "banner" + (err ? " err" : ""), role: "alert"}, text, h("button", {class: "btn quiet", onclick: () => b.replaceChildren()}, "Dismiss"))); }

/* ---------- shell ---------- */
function render(){
  if (!D) return;
  if (route.sec === "super" && side !== "mine" && hasMine()){ side = "mine"; rebuild(); }   // the section lives on Mine only
  document.body.dataset.view = route.view;
  document.querySelectorAll("nav.tabs a").forEach(a => a.setAttribute("aria-current", a.getAttribute("href") === "#" + route.view ? "page" : "false"));
  document.querySelectorAll("#sides button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.side === side)));
  $("#sides").hidden = !hasMine();
  $("#who").textContent = `Signed in as ${D.me.name} (${H.email() || ""})`;
  stamp(); notices();
  const m = $("#main"), keep = scrollKeep();
  const fn = {overview, budget, transactions, subscriptions, plans, transfers, accounts}[route.view];
  m.replaceChildren(fn());
  keep();
  if (openAt){ const m = openAt; openAt = null; if (document.querySelector(".moves")) jumpTo(m.length > 7 ? m : m + "-01", true); }
  if (route.sec){ const t = document.getElementById(route.sec); route.sec = null; if (t) t.scrollIntoView(); }
}
function scrollKeep(){ const l = document.querySelector(".list"), d = document.querySelector(".detail"); const top = l ? l.scrollTop : 0, dTop = d ? d.scrollTop : 0, dLine = d ? d.dataset.line : null;
  // the line detail scrolls on its own on wide screens (from the business tool, 22-Dec-2026): keep its place when the same line re-renders
  return () => { const n = document.querySelector(".list"); if (n) n.scrollTop = top; const nd = document.querySelector(".detail"); if (nd && nd.dataset.line === dLine) nd.scrollTop = dTop; }; }
function notices(){
  const n = []; const days = D.synced ? (Date.now() - new Date(D.synced)) / 864e5 : 99;
  if (days > 2) n.push(h("div", {class: "banner err"}, `Bank data is ${Math.floor(days)} days old (last sync ${dfmt(String(D.synced).slice(0, 10))}). Figures after that date are missing.`));
  if (B.unsorted > 0 && route.view !== "transactions") n.push(h("div", {class: "banner"}, `${B.unsorted} transaction${B.unsorted === 1 ? "" : "s"} not sorted onto a line yet.`, h("button", {class: "btn", onclick: () => go("transactions", {line: "unsorted"})}, "Show")));
  if (route.view === "overview"){ const soon = ahead().filter(a => a.state === "short" && (Date.parse(a.first.d) - Date.parse(D.today)) / 864e5 <= 60).sort((a, b) => a.first.d < b.first.d ? -1 : 1);
    if (soon.length) n.push(h("div", {class: "banner"}, `${soon[0].label} runs short on ${dfmt(soon[0].first.d)}${soon.length > 1 ? `, and ${soon.length - 1} more within 60 days` : ""}.`, h("button", {class: "btn", onclick: () => go("accounts", {a: String(soon[0].id)})}, "Show"))); }
  const nb = $("#banners"); if (!nb.querySelector(".err[role=alert]")) nb.replaceChildren(...n);
}
function maxBalDate(){ return B.accts.filter(a => a.role !== "loan").map(a => a.balDate).filter(Boolean).sort().pop(); }

/* ---------- Overview ---------- */
function overview(){
  const f = h("div");
  f.append(headline());
  const low = B.low, tm = B.thisMonth, pct = tm.forecast ? Math.round(tm.spent / tm.forecast * 100) : 0;
  f.append(h("div", {class: "tiles"},
    tile("Cash Now", money(B.cashNow), `Everyday accounts and cards, ${dfmt(maxBalDate())}`),
    tile("Lowest Point Ahead", money(low.amount), `${C.mLabel(low.m)}${low.amount < 0 ? " · below zero" : ""}`, low.amount < 0),
    tile("This Month So Far", money(tm.spent), `of ${money(tm.forecast)} forecast (${pct}%)`),
    tile("Saved This Year", money(B.saved.fy), `Cash Inflows less cash outflows, after transfers, since 1 July · last year ${money(B.saved.ly)}`, B.saved.fy < 0)));
  const goals = side === "mine" ? C.goals(D, setting("goals").list, D.me.side) : [];
  if (goals.length) f.append(goalsCard(goals));
  f.append(h("div", {class: "card chart"}, h("h2", null, "Cash Balance, Month by Month"), balanceChart(), h("div", {class: "legend"},
    h("span", null, h("i", {style: "background:var(--bal)"}), "Actual"), h("span", null, h("i", {style: "background:var(--bal);opacity:.55"}), "Forecast"),
    h("span", null, h("i", {style: "background:var(--danger)"}), "Lowest point"))));
  f.append(h("div", {class: "grid2"}, h("div", {class: "card"}, h("h2", null, "Spending by Group, This Year vs Last Year"), groupsTable()),
                                     h("div", {class: "card"}, h("h2", null, "Bills Due in the Next 30 Days"), upcomingTable())));
  return f;
}
/* Goals to spend nothing on something: clear days in a row, times since it began, and the year before to compare. */
function goalsCard(list, titled){
  const times = x => x.n ? `${x.n} time${x.n === 1 ? "" : "s"}, ${money(x.spent)}` : "None";
  return h("div", {class: "card goals"}, titled ? null : h("h2", null, "Goals"), h("div", {class: "tbl-scroll"}, h("table", null,
    h("thead", null, h("tr", null, h("th", null, "Goal"), h("th", null, "Clear Days or Money Left"), h("th", null, "Since It Began"), h("th", {class: "hide-sm"}, "Year Before"))),
    h("tbody", null, list.map(g => h("tr", null,
      h("td", null, h("strong", null, g.name), h("div", {class: "muted", style: "font-size:var(--t-quiet)"}, g.last ? `Last one ${dfmt(g.last)}` : "None so far"), g.note ? h("div", {class: "muted", style: "font-size:var(--t-quiet);max-width:46ch"}, g.note) : null),
      h("td", null, !g.started ? `Starts ${dfmt(g.from)}` : g.limit ? h("span", {class: g.since.spent > g.limit ? "neg" : ""}, g.since.spent > g.limit ? `${money(g.since.spent - g.limit)} over` : `${money(g.limit - g.since.spent)} left`) : `${g.streak} day${g.streak === 1 ? "" : "s"}`),
      h("td", null, g.started && g.limit ? [`${money(g.since.spent)} of ${money(g.limit)}`, h("div", {class: "muted", style: "font-size:var(--t-quiet)"}, `Forecast by now ${money(g.planned)}`)] : g.started ? times(g.since) : h("span", {class: "muted"}, "Not started")),
      h("td", {class: "hide-sm"}, g.limit ? money(g.before.spent) : times(g.before))))))));
}
function tile(lbl, val, sub, bad){ return h("div", {class: "tile"}, h("div", {class: "lbl"}, lbl), h("div", {class: "val" + (bad ? " neg" : "")}, val), sub ? h("div", {class: "sub"}, sub) : null); }

function pastBalances(){
  // Work back from today's balance: each earlier month-end = later balance less that month's actual net.
  const out = []; let bal = B.cashNow;
  // Real money moved on the side's everyday accounts and cards (includes moves to savings, which are on no line).
  const owners = C.sideOwners(side, D.me.side), moves = D.cashMoves;
  const net = moves ? (m => moves.reduce((s, [o, mm, a]) => s + (owners.includes(o) && C.ym(mm) === m ? +a : 0), 0))
    : (m => B.lines.filter(l => l.inCash).reduce((s, l) => { const r = l.rows.find(x => x.m === m); return s + (r ? (l.dir === "in" ? r.actual : -r.actual) : 0); }, 0));
  bal -= net(B.W.cur);
  for (let m = C.addM(B.W.cur, -1); m >= B.W.first; m = C.addM(m, -1)){ out.unshift({m, end: bal}); bal -= net(m); }
  return out;
}
function balanceChart(extraSeries){
  const past = pastBalances(), fut = B.bal;
  const pts = past.map(p => ({m: p.m, v: p.end, f: false})).concat(fut.map(p => ({m: p.m, v: p.end, f: true})));
  const series2 = extraSeries || null;
  const W = 900, Ht = 280, pl = 56, pr = 12, pt = 12, pb = 28;
  const vals = pts.map(p => p.v).concat(series2 ? series2.map(p => p.v) : []).concat([0]);
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.08 || 1000; lo -= pad; hi += pad;
  const X = i => pl + i * (W - pl - pr) / Math.max(pts.length - 1, 1), Y = v => pt + (hi - v) * (Ht - pt - pb) / (hi - lo);
  const g = s("svg", {viewBox: `0 0 ${W} ${Ht}`, role: "img", "aria-label": "Cash balance chart"});
  const step = niceStep(hi - lo);
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step){ g.append(s("line", {x1: pl, x2: W - pr, y1: Y(v), y2: Y(v), stroke: "var(--line)", "stroke-width": v === 0 ? 1.5 : 0.6})); g.append(s("text", {x: pl - 6, y: Y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "var(--quiet)"}, kfmt(v))); }
  pts.forEach((p, i) => { if (p.m.endsWith("-01") || p.m.endsWith("-07")) g.append(s("text", {x: X(i), y: Ht - 8, "text-anchor": "middle", "font-size": 11, fill: "var(--quiet)"}, C.mLabel(p.m))); });
  const path = arr => arr.map((p, j) => `${j ? "L" : "M"}${X(p.i).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
  const idx = pts.map((p, i) => ({...p, i}));
  const a = idx.filter(p => !p.f), f = idx.filter(p => p.f);
  if (a.length) g.append(s("path", {d: path(a.concat(f.slice(0, 1))), fill: "none", stroke: "var(--bal)", "stroke-width": 2.5}));
  if (f.length) g.append(s("path", {d: path(f), fill: "none", stroke: "var(--bal)", "stroke-width": 2.5, "stroke-dasharray": "6 4", opacity: .8}));
  if (series2){ const s2 = series2.map(p => ({i: idx.findIndex(q => q.m === p.m), v: p.v})).filter(p => p.i >= 0); g.append(s("path", {d: path(s2), fill: "none", stroke: "var(--plan)", "stroke-width": 2, "stroke-dasharray": "2 4"})); }
  const li = idx.find(p => p.f && p.m === B.low.m);
  if (li){ g.append(s("circle", {cx: X(li.i), cy: Y(li.v), r: 5, fill: "var(--danger)"})); g.append(s("text", {x: X(li.i), y: Y(li.v) - 10, "text-anchor": "middle", "font-size": 12, "font-weight": 700, fill: "var(--danger)"}, money(li.v))); }
  hover(g, idx, X, Y, p => `${C.mLabel(p.m)}: ${money(p.v)}${p.f ? " (forecast)" : ""}`, W);
  return g;
}
function niceStep(range){ const r = range / 5, p = Math.pow(10, Math.floor(Math.log10(r || 1))); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= r) || p * 10; }
function hover(g, idx, X, Y, label, W, pick){
  const tip = document.querySelector(".tip") || document.body.appendChild(h("div", {class: "tip", hidden: true}));
  const dot = s("circle", {r: 4, fill: "var(--ink)", visibility: "hidden", "pointer-events": "none"}); g.append(dot);
  const near = ev => { const r = g.getBoundingClientRect(), x = (ev.clientX - r.left) * W / r.width; let best = idx[0]; for (const p of idx) if (Math.abs(X(p.i) - x) < Math.abs(X(best.i) - x)) best = p; return best; };
  if (pick){ g.style.cursor = "pointer"; g.addEventListener("click", ev => { tip.hidden = true; pick(near(ev)); }); }
  g.addEventListener("pointermove", ev => {
    const best = near(ev);
    dot.setAttribute("cx", X(best.i)); dot.setAttribute("cy", Y(best.v)); dot.setAttribute("visibility", "visible");
    tip.textContent = label(best); tip.hidden = false; tip.style.left = Math.min(ev.clientX + 12, innerWidth - 220) + "px"; tip.style.top = (ev.clientY - 36) + "px";
  });
  g.addEventListener("pointerleave", () => { tip.hidden = true; dot.setAttribute("visibility", "hidden"); });
}
function groupsTable(){
  if (!B.groups.length) return h("p", {class: "muted"}, "No spending yet this year.");
  const max = Math.max(...B.groups.map(g => Math.max(g.now, g.last)), 1);
  const t = h("table", null, h("thead", null, h("tr", null, h("th", null, "Group"), h("th", {class: "num"}, "This Year"), h("th", {class: "num"}, "Same Months Last Year"), h("th", {class: "hide-sm"}, ""))));
  const tb = h("tbody");
  for (const g of B.groups){
    const d = g.now - g.last;
    tb.append(h("tr", null, h("td", null, g.grp), h("td", {class: "num"}, money(g.now)), h("td", {class: "num"}, money(g.last), h("div", {class: "how"}, (d > 0 ? "+" : "") + money(d))),
      h("td", {class: "hide-sm", style: "width:30%"}, h("div", {style: `height:8px;background:var(--bal);width:${g.now / max * 100}%;border-radius:2px`}), h("div", {style: `height:4px;margin-top:2px;background:var(--plan);width:${g.last / max * 100}%;border-radius:2px`}))));
  }
  t.append(tb); return h("div", {class: "tbl-scroll"}, t);
}
function upcomingTable(){
  if (!B.upcoming.length) return h("p", {class: "muted"}, "Nothing due in the next 30 days.");
  const t = h("table", null, h("thead", null, h("tr", null, h("th", null, "Bill"), h("th", null, "Month"), h("th", {class: "num"}, "Expected"))));
  const tb = h("tbody");
  for (const u of B.upcoming.slice(0, 12)) tb.append(h("tr", null, h("td", null, u.line, u.late ? h("span", {class: "kind late", style: "margin-left:6px"}, "Late") : null), h("td", null, C.mLabel(u.m)), h("td", {class: "num"}, money(u.amount))));
  t.append(tb); return t;
}

/* ---------- Budget (was Spending) ---------- */
let lastSel = null; const ownClosed = new Set(), listOpen = new Set();   // Spending list: Joint / Mine start open, categories start closed
let listMode = "forecast";   // Budget list figures: next 12 months' forecast, or the last 12 months' actuals (KK 27 Dec 2026)
let pastOpen = false;   // the Earlier months row in the month table
const KIND = {decided: "Decided", known: "Bill", run_rate: "Run rate", off: "Off"};
/* Every line has an ID: J for joint, M for mine, and three digits (KK 27 Dec 2026). The database hands them out and they never change. */
/* Moves between Joint and Mine count in no total, except the lines marked "counts": pay that reached this person (KK 27 Dec 2026). */
const moved = l => l.transfer && !l.counts;
const lname = l => (l.code ? l.code + " " : "") + l.name;
/* Three check buttons on every account, in place of Mark reviewed; each press records a new date and a History entry, and holding a ticked one unverifies it (KK 29 Dec 2026). The names come from the database; a transfer has no forecast, so it has no forecast button. */
const checkList = l => (setting("checks").list || [["actuals", "Actuals verified"], ["forecast", "Forecast verified"], ["partner", "Agreed together"]]).filter(([k]) => (k !== "forecast" || !moved(l)) && (k !== "partner" || l.owner === "joint"));   // only joint accounts need agreeing (KK 29 Dec 2026)
const checkOf = (l, k) => (l.checks || {})[k] || {on: false};
const CHECK_ICON = {actuals: "M7 4h10v16l-2.5-2-2.5 2-2.5-2L7 20zM10 8.5h4M10 12.5h4", forecast: "M5 5v14h14M8.5 14.5l3.5-4 2.5 2.5L19 7.5", partner: "M9 11.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c0-3.5 2.5-5 5.500-5s5.500 1.500 5.500 5M16 11.500a2.700 2.700 0 1 0-1-5.200M17 14.200c2.300.400 3.700 2 3.700 4.800"};
/* One icon per check: a solid tile is done, a dashed one needs another look because the forecast has changed, a plain outline is not done. */
function checkIcon(k, c){
  const NS = "http://www.w3.org/2000/svg", v = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
  v.setAttribute("viewBox", "0 0 24 24"); v.setAttribute("aria-hidden", "true"); p.setAttribute("d", CHECK_ICON[k] || CHECK_ICON.actuals); v.append(p);
  return h("span", {class: "ci" + (c.stale ? " stale" : c.on ? " on" : "")}, v);
}
function checkMark(l){
  const all = checkList(l), label = all.map(([k, name]) => { const c = checkOf(l, k); return `${name}: ${c.stale ? "forecast changed since" : c.on ? when(c.at) : "not yet"}`; }).join("\n");
  return h("span", {class: "marks", role: "img", title: label, "aria-label": label.replace(/\n/g, ". ")}, ["actuals", "forecast", "partner"].map(k => all.some(x => x[0] === k) ? checkIcon(k, checkOf(l, k)) : h("span", {class: "ci none"})));
}
const HOLD_MS = 700;
function checkBoxes(l){
  return h("div", {class: "checks", role: "group", "aria-label": "Checks"}, checkList(l).map(([k, name]) => { const c = checkOf(l, k);
    let timer = 0, b;
    const set = on => { b.disabled = true; change("check", {line: l.id, kind: k, on}); };   // a disabled button also swallows the click that follows a hold
    const stop = () => { clearTimeout(timer); b.classList.remove("holding"); };
    const hold = c.on ? {onpointerdown: e => { if (e.button) return; stop(); b.classList.add("holding"); timer = setTimeout(() => { stop(); if (b.isConnected) set(false); }, HOLD_MS); }, onpointerup: stop, onpointerleave: stop, onpointercancel: stop,
      oncontextmenu: e => e.preventDefault(), onkeydown: e => { if (e.key === "Delete" || e.key === "Backspace"){ e.preventDefault(); set(false); } }} : {};
    b = h("button", {type: "button", class: "btn", "data-check": k, title: c.on ? "Press to record a new check today. Hold to unverify (or press Delete)." : "Record this check now", onclick: () => set(true), ...hold}, checkIcon(k, c), h("span", null, name), c.on ? h("span", {class: "ck", "aria-hidden": "true"}, "✓") : null);
    return h("div", {class: "check" + (c.on ? " on" : "")},
      b,
      h("div", {class: "how"}, c.on ? `Last ${when(c.at)} by ${c.by}. Hold to unverify` : c.at ? `Unverified. Last ${when(c.at)} by ${c.by}` : "Not yet"),
      c.stale ? h("div", {class: "how changed"}, "Forecast changed since") : null); }));
}
function budget(){
  const actual = listMode === "actual", past = new Map(B.lines.map(l => [l.id, actual || moved(l) ? C.register(D, l).total : 0]));
  const fig = l => actual ? past.get(l.id) : l.next12 || 0;
  // a retired line with money on it still shows in Actuals, or the totals would come up short; an information-only line is in no total, so it goes
  const lines = B.lines.filter(l => !l.retired || route.q.retired || (actual && l.inCash && past.get(l.id)));
  let sel = lines.find(l => String(l.id) === route.q.line);
  if (sel && lastSel !== sel.id){ if (!moved(sel)) listOpen.add(`${sel.owner}:${sel.dir}:${sel.grp}`); ownClosed.delete(sel.owner); }   // the picked line's category opens with it, and can be closed again
  lastSel = sel ? sel.id : null;
  const wrap = h("div", {class: "split" + (sel ? " has-detail" : "")});
  const list = h("div", {class: "card list"});
  // KK 27-Dec-2026: four clear levels (Joint / Mine, Money in / out, category, line), A to Z, categories closed until opened
  const total = ls => ls.reduce((s, l) => s + (l.inCash ? fig(l) : 0), 0);   // information-only lines (loan interest) are not cash, so no total counts them
  const fold = (cls, open, label, amount, flip) => h("button", {type: "button", class: "fold " + cls, "aria-expanded": String(open), onclick: () => { flip(); render(); }},
    h("span", null, h("span", {class: "tw", "aria-hidden": "true"}, open ? "▾" : "▸"), label), amount);
  const flip = (set, key) => () => { set.has(key) ? set.delete(key) : set.add(key); };
  const lineBtn = l => h("button", {type: "button", class: "ln", "aria-current": String(sel === l), onclick: () => go("budget", {line: l.id})},
    h("span", {class: "lbl", title: l.name}, l.code ? h("span", {class: "code"}, l.code) : null, h("span", {class: "nm"}, l.name), l.inCash ? null : h("span", {class: "own"}, "info only")), checkMark(l),
    h("span", {class: "num"}, money(moved(l) ? (l.dir === "out" ? -1 : 1) * past.get(l.id) : fig(l))));
  const owners = [...new Set(lines.map(l => l.owner))].sort((x, y) => (x === "joint" ? 0 : 1) - (y === "joint" ? 0 : 1));
  const modeBtn = (k, label, note) => h("button", {type: "button", "aria-pressed": String(listMode === k), title: note, onclick: () => { listMode = k; localStorage.setItem("numbat-household-list", k); render(); }}, label);
  list.append(h("div", {class: "sides modes", role: "group", "aria-label": "Which figures the list shows"},
    modeBtn("forecast", "Forecast", "What is budgeted for the next 12 months"), modeBtn("actual", "Actuals", "What came in and went out over the last 12 months")));
  for (const o of owners){
    const ol = lines.filter(l => l.owner === o), oOpen = !ownClosed.has(o);
    const net = Math.round(total(ol.filter(l => l.dir === "in" && !moved(l))) - total(ol.filter(l => l.dir === "out" && !moved(l))));
    list.append(fold("own-h", oOpen, ownerLabel(o), h("span", {class: "num"}, money(net)), flip(ownClosed, o)),
      h("div", {class: "own-sub"}, h("span", null, (actual ? "last 12 months" : "next 12 months") + (ol.some(moved) ? ol.some(l => l.counts) ? ", with your share of pay" : ", before transfers" : "")), h("span", null, net < 0 ? "more out than in" : "more in than out")));
    if (!oOpen) continue;
    for (const dir of ["in", "out"]){
      const ds = ol.filter(l => l.dir === dir && !moved(l)); if (!ds.length) continue;
      list.append(h("div", {class: "dir"}, h("span", null, dir === "in" ? "Cash Inflows" : "Cash Outflows"), h("span", {class: "num"}, money(total(ds)))));
      const want = setting(o === "joint" ? "orderjoint" : "ordermine")[dir] || [], at = g => { const i = want.indexOf(g); return i < 0 ? want.length : i; };   // a saved order of categories first, the rest A to Z (KK 27 Dec 2026)
      const groups = [...new Set(ds.map(l => l.grp))].sort((x, y) => at(x) - at(y) || x.localeCompare(y)), only = groups.length === 1;   // a lone category needs no heading
      for (const g of groups){
        const gl = ds.filter(x => x.grp === g).sort((x, y) => x.name.localeCompare(y.name)), key = `${o}:${dir}:${g}`, open = only || listOpen.has(key);
        const info = gl.every(l => !l.inCash);
        if (!only) list.append(fold("grp-h", open, g, h("span", {class: "num"}, info ? h("span", {class: "own"}, "info only") : null, info ? " " + money(gl.reduce((s, l) => s + fig(l), 0)) : money(total(gl))), flip(listOpen, key)));
        if (open) gl.forEach(l => list.append(lineBtn(l)));
      }
    }
    // Transfers have no budget and count in no total (KK 27 Dec 2026: "just us moving money between accounts"): only what moved is shown.
    const xs = ol.filter(moved).sort((x, y) => (x.dir === y.dir ? x.name.localeCompare(y.name) : x.dir === "in" ? -1 : 1));
    if (xs.length){
      list.append(h("div", {class: "dir"}, h("span", null, "Transfers"), h("span", {class: "dirnote"}, "moved, last 12 months")));
      xs.forEach(l => list.append(lineBtn(l)));
    }
  }
  list.append(h("div", {class: "key"}, h("div", {class: "kr"}, (setting("checks").list || []).filter(([k]) => k !== "partner" || owners.includes("joint")).map(([k, name]) => h("span", null, checkIcon(k, {on: true}), name))),
    h("div", {class: "kr"}, h("span", null, checkIcon("actuals", {}), "Not yet"), h("span", null, checkIcon("forecast", {on: true, stale: true}), "Forecast changed since"))));
  list.append(h("div", {style: "padding:12px 8px"}, h("button", {class: "btn", onclick: addLine}, "+ Add a line"), " ",
    h("button", {class: "btn quiet", onclick: () => go("budget", Object.assign({}, route.q, {retired: route.q.retired ? "" : "1"}))}, route.q.retired ? "Hide retired lines" : "Show retired lines")));
  const det = h("div", {class: "detail", "data-line": sel ? String(sel.id) : ""});
  if (!sel) det.append(h("div", {class: "card"}, h("p", null, "Pick a line on the left.")));
  else det.append(lineDetail(sel));
  wrap.append(list, det);
  return h("div", null, wrap);
}
/* Add a line inline (no browser pop-ups). */
function addLine(){
  const list = document.querySelector(".list"); if (!list || list.querySelector(".addform")) return;
  const name = h("input", {type: "text", placeholder: "Name", "aria-label": "Name"});
  const grp = h("input", {type: "text", placeholder: "Group", list: "grp-list2", "aria-label": "Group"});
  const dl = h("datalist", {id: "grp-list2"}, ...[...new Set(D.lines.map(x => x.grp))].sort().map(g => h("option", {value: g})));
  const dir = h("select", {"aria-label": "Cash inflow or outflow"}, h("option", {value: "out"}, "Cash Outflows"), h("option", {value: "in"}, "Cash Inflows"));
  const own = h("select", {"aria-label": "Whose"}, h("option", {value: "joint"}, "Joint"), hasMine() ? h("option", {value: D.me.side, selected: side === "mine"}, "Mine") : null);
  const ok = h("button", {class: "btn primary", onclick: async () => { if (!name.value.trim() || !grp.value.trim()) return;
    await change("lineSave", {owner: own.value, dir: dir.value, grp: grp.value.trim(), name: name.value.trim(), essential: false}); }}, "Add");
  list.append(h("div", {class: "addform", style: "display:grid;gap:6px;padding:8px"}, name, grp, dl, dir, own, ok));
  name.focus();
}
/* A transfer: what moved each month, no budget to set. The cash chart needs a guess of what will move, so the page says what it uses. */
function transferDetail(l){
  const c = h("div", {class: "card"}), tw = l.twin != null && linesById().get(l.twin), next = l.rows.find(r => r.m === C.addM(B.W.cur, 1));
  c.append(h("button", {class: "btn quiet back", onclick: () => go("budget")}, "‹ Back"),
    h("h2", {style: "margin:0"}, l.code ? h("span", {class: "code"}, l.code) : null, l.name),
    h("div", {class: "muted", style: "font-size:var(--t-quiet)"}, `Transfer ${l.dir === "in" ? "in" : "out"} · ${ownerLabel(l.owner)} · no forecast`),
    h("div", {class: "tiles", style: "grid-template-columns:1fr"}, tile("Last 12 Months", money(C.register(D, l).total), l.dir === "in" ? "moved in" : "moved out")), checkBoxes(l),
    h("p", {class: "muted xfernote"}, "Money moving between accounts, so it isn't income or spending and no total counts it.",
      tw ? h("span", null, " The other half is ", h("b", null, lname(tw)), ` on ${ownerLabel(tw.owner)}.`) : null,
      next && next.forecast ? ` The cash balance chart on Overview assumes about ${money(next.forecast)} a month keeps moving.` : null));
  const tb = h("tbody");
  for (const r of l.rows.filter(r => r.m <= B.W.cur).reverse()) tb.append(h("tr", null, h("td", null, C.mLabel(r.m)), h("td", {class: "num"}, r.n ? money(r.actual) : "—"), h("td", {class: "num"}, r.lastYear ? money(r.lastYear) : "—")));
  c.append(h("table", null, h("thead", null, h("tr", null, h("th", null, "Month"), h("th", {class: "num"}, "Moved"), h("th", {class: "num"}, "Year Before"))), tb));
  if ((setting("allowance").showOn || []).includes(l.key)) c.append(allowanceBox());
  c.append(historyBox(l), h("details", null, h("summary", null, "Change This Line"), lineEdit(l)), registerBox(l));
  return c;
}
function lineDetail(l){
  if (moved(l)) return transferDetail(l);
  const c = h("div", {class: "card"}), was = C.register(D, l).total, diff = Math.round(l.next12 - was);
  c.append(h("button", {class: "btn quiet back", onclick: () => go("budget")}, "‹ Back"),
    h("h2", {style: "margin:0"}, l.code ? h("span", {class: "code"}, l.code) : null, l.name),
    h("div", {class: "muted", style: "font-size:var(--t-quiet)"}, `${l.dir === "in" ? "Cash Inflow" : "Cash Outflow"} · ${l.grp} · ${ownerLabel(l.owner)}${l.inCash ? "" : " · information only, not cash"}`),
    h("div", {class: "tiles three"},
      tile("Next 12 Months", money(l.next12), `forecast, ${C.mLabel(C.addM(B.W.cur, 1))} – ${C.mLabel(C.addM(B.W.cur, 12))}`),
      tile("Last 12 Months", money(was), l.dir === "in" ? "came in" : "actually spent"),
      tile("Difference", diff ? money(Math.abs(diff)) : "None", diff ? `forecast is ${diff > 0 ? "higher" : "lower"} than last year` : "forecast matches last year")),
    checkBoxes(l));
  // Months on the left and the reasons beside them, so the width is used; on a narrow screen the reason sits straight under the months (red team, KK 29 Dec 2026)
  const n = C.register(D, l).rows.length, jump = n ? h("button", {type: "button", class: "btn quiet", onclick: () => c.querySelector(".register").scrollIntoView({block: "start"})}, `See ${n === 1 ? "the transaction" : `the ${n} transactions`} ↓`) : null;
  c.append(h("div", {class: "two"}, h("div", null, h("h3", null, "Month by Month"), monthTable(l), bulkSet(l)),
    h("div", null, h("h3", null, "Why This Forecast"), rte(l.rat || "", v => { if ((v || "") !== (l.rat || "")) change("save", {line: l.id, months: [], rat: v}); }),
      (setting("allowance").showOn || []).includes(l.key) ? allowanceBox() : null, historyBox(l), h("details", null, h("summary", null, "Change This Line"), lineEdit(l)), jump)));
  c.append(registerBox(l));
  return c;
}
function historyBox(l){
  const hist = (D.history || []).filter(x => x.l === l.id);
  return h("details", {class: "hist"}, h("summary", null, "History: " + (hist.length ? `${hist.length} entr${hist.length === 1 ? "y" : "ies"}, last ${when(hist[0].at)} by ${hist[0].by}` : "nothing yet")), historyTable(hist));
}
/* What was bought (KK 27 Dec 2026): from the person's own emails or typed by them, shown in the description above the bank's wording. Private to them. */
let detailFor = null, detailMap = new Map(), detailOpen = null;   // detailOpen: the transaction whose description is being typed on Transactions
function details(){ if (detailFor !== D){ detailFor = D; detailMap = new Map((D.details || []).map(d => [d[0], {text: d[1], source: d[2], sure: d[3], url: /^https:\/\//.test(d[4] || "") ? d[4] : null}])); } return detailMap; }
function payeeCell(id, payee){
  const d = details().get(id);
  if (!d) return h("td", {class: "payee"}, payee || "");
  return h("td", {class: "payee"}, h("div", {class: "bought"}, d.text), h("div", {class: "how"}, payee || "",
    d.source !== "typed" && !d.sure ? h("span", {class: "likely"}, " · Likely match") : null,
    d.url ? h("span", null, " · ", h("a", {href: d.url, target: "_blank", rel: "noopener noreferrer"}, "Open email")) : null));
}
function detailBox(id){
  const d = details().get(id), i = h("input", {type: "text", maxlength: 300, value: d ? d.text : "", placeholder: "What was this for?"});
  i.addEventListener("change", () => { const v = i.value.trim(); if (v !== (d ? d.text : "")){ detailOpen = null; change("detailSave", {txn: id, detail: v}); } });
  return h("label", {class: "detailbox"}, h("span", {class: "how"}, "Description, only you see this"), i);
}
/* The last 12 months of transactions sorted to this line, right under the inputs (KK 27 Dec 2026). They can be moved or split here too. */
let regLine = null, regLimit = 50, regOpen = null;   // regOpen: the transaction being changed
let regSort = {k: "date", dir: -1};   // click a heading to sort, again to reverse (KK 29 Dec 2026)
function registerBox(l){
  if (regLine !== l.id){ regLine = l.id; regLimit = 50; regOpen = null; }
  const R = C.register(D, l), n = R.rows.length, owners = C.sideOwners(side, D.me.side);
  const box = h("div", {class: "register"}, h("h3", null, "Transaction Register"),
    h("p", {class: "muted"}, n ? `${n} transaction${n === 1 ? "" : "s"} · ${money2(R.total)} ${l.dir === "in" ? "in" : "spent"} · since ${dfmt(R.from)}` : `Nothing has been sorted to this line since ${dfmt(R.from)}.`));
  if (!n) return box;
  const visLines = D.lines.filter(x => owners.includes(x.owner)).sort((a, b) => a.name.localeCompare(b.name));
  const lmap = linesById(), amap = acctById(), tb = h("tbody");
  // Payee sorts by what is shown first (the description, if there is one); amount sorts by size, so the biggest spend is at the top.
  const val = {date: r => r[1], payee: r => ((details().get(r[0]) || {}).text || r[3] || "").toLowerCase(), acct: r => ((amap.get(r[4]) || {}).label || "Other account").toLowerCase(), amt: r => l.dir === "in" ? +r[2] : -r[2]}[regSort.k];
  const cmp = (x, y) => typeof x === "string" ? x.localeCompare(y, "en", {numeric: true}) : x - y;
  const sorted = [...R.rows].sort((a, b) => cmp(val(a), val(b)) * regSort.dir || (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0));
  const head = (k, lbl, cls = "") => { const on = regSort.k === k; return h("th", {class: cls, "aria-sort": on ? (regSort.dir > 0 ? "ascending" : "descending") : "none"},
    h("button", {type: "button", class: "sorth", "data-sort": k, onclick: () => { regSort = on ? {k, dir: -regSort.dir} : {k, dir: k === "date" || k === "amt" ? -1 : 1}; regLimit = 50; regOpen = null; splitEdit = null; render(); }}, lbl, h("span", {class: "arr", "aria-hidden": "true"}, on ? (regSort.dir > 0 ? "▲" : "▼") : "↕"))); };
  for (const row of sorted.slice(0, regLimit)){
    const [id, date, amt, payee, acct, , how] = row, a = amap.get(acct), open = regOpen === id;
    tb.append(h("tr", null, h("td", {style: "white-space:nowrap"}, dfmt(date)), payeeCell(id, payee), h("td", {class: "hide-sm"}, a ? a.label : h("span", {class: "muted"}, "Other account")),
      h("td", {class: "num" + (amt < 0 ? "" : " pos")}, money2(+amt)),
      h("td", {class: "num"}, how === "share" ? null : h("button", {class: "btn quiet", "aria-expanded": String(open), "aria-label": `Change ${payee || "transaction"} ${dfmt(date)}`, onclick: () => { regOpen = open ? null : id; splitEdit = null; render(); }}, open ? "Close" : "Change"))));
    if (open) tb.append(h("tr", {class: "splitrow"}, h("td", {colspan: 5}, splitEdit && splitEdit.id === id ? splitEditor() : h("div", {class: "regedit"}, lineCell(row, lmap, amap, visLines), detailBox(id)))));
  }
  box.append(h("div", {class: "tbl-scroll"}, h("table", null, h("thead", null, h("tr", null, head("date", "Date"), head("payee", "Payee"), head("acct", "Account", "hide-sm"), head("amt", "Amount", "num"), h("th", null, ""))), tb)));
  if (n > regLimit) box.append(h("button", {class: "btn", style: "margin-top:8px", onclick: () => { regLimit += 200; render(); }}, `Show more (${n - regLimit} left)`));
  return box;
}
/* Earlier months fold away; this month and the next 12 are one open list with a total (KK 27 Dec 2026: financial years meant little here). */
function monthTable(l){
  const cur = B.W.cur, early = l.rows.filter(r => r.m < cur), sum = (rs, k) => rs.reduce((s, r) => s + r[k], 0), dash = v => v ? money(v) : "—";
  const tb = h("tbody");
  const addRow = r => {
    const past = r.m < B.W.cur;
    const inp = past ? h("span", {class: "muted"}, money(r.budget)) : moneyInput(r.budget, v => {
      const kind = v === 0 ? "off" : (r.kind === "known" ? "known" : "decided");
      change("save", {line: l.id, months: [{m: r.m + "-01", amount: v, kind}]});
    });
    tb.append(h("tr", {class: r.m === B.W.cur ? "cur" : ""},
      h("td", null, C.mLabel(r.m), r.late ? h("span", {class: "kind late", style: "margin-left:6px"}, "Late") : null, r.m === B.W.cur ? h("div", {class: "how"}, `${money(r.actual)} ${l.dir === "in" ? "in" : "paid"}, ${money(r.left)} to come`) : null),
      h("td", {class: "num" + (r.budget ? "" : " zero")}, inp), pastOpen ? h("td", {class: "num"}, r.m > cur ? "" : r.actual || r.n ? money(r.actual) : "—") : null, h("td", {class: "num"}, r.lastYear ? money(r.lastYear) : "—")));
  };
  if (early.length){
    const flip = () => { pastOpen = !pastOpen; render(); };
    tb.append(h("tr", {class: "fy"}, h("td", null, h("button", {type: "button", class: "foldrow", "aria-expanded": String(pastOpen), onclick: flip}, `${pastOpen ? "▾" : "▸"} ${C.mLabel(early[0].m)} – ${C.mLabel(early[early.length - 1].m)}`)),
      h("td", {class: "num"}, money(sum(early, "budget"))), pastOpen ? h("td", {class: "num"}, money(sum(early, "actual"))) : null, h("td", {class: "num"}, dash(sum(early, "lastYear")))));
    if (pastOpen) early.forEach(addRow);
  }
  const ahead = l.rows.filter(r => r.m > cur);
  l.rows.filter(r => r.m === cur).forEach(addRow); ahead.forEach(addRow);
  tb.append(h("tr", {class: "tot"}, h("td", null, "Next 12 Months"), h("td", {class: "num"}, money(l.next12)), pastOpen ? h("td", null, "") : null, h("td", {class: "num"}, dash(sum(ahead, "lastYear")))));
  return h("div", {class: "tbl-scroll"}, h("table", null, h("thead", null, h("tr", null, h("th", null, "Month"), h("th", {class: "num"}, "Forecast"), pastOpen ? h("th", {class: "num"}, "Actual") : null, h("th", {class: "num"}, "Year Before"))), tb));
}
function moneyInput(v, onSave){
  const i = h("input", {class: "money", inputmode: "decimal", value: nf0.format(Math.round(v || 0)), "aria-label": "Amount"});
  let start = i.value;
  i.addEventListener("focus", () => { i.value = String(Math.round((v || 0) * 100) / 100); start = i.value; i.select(); });
  i.addEventListener("keydown", e => { if (e.key === "Enter") i.blur(); if (e.key === "Escape"){ i.value = start; i.blur(); } });
  i.addEventListener("blur", () => { const n = parseMoney(i.value); if (n == null || n < 0){ i.value = nf0.format(Math.round(v || 0)); return; }
    i.value = nf0.format(Math.round(n)); if (Math.round(n * 100) !== Math.round((v || 0) * 100)) setTimeout(() => onSave(Math.round(n * 100) / 100), 0); });
  return i;
}
/* A small formatted editor, saved back as plain text: "- " bullets, "  - " sub-bullets, **bold**. */
function mdToHtml(t){
  const esc = x => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  const out = []; let depth = 0;
  for (const line of String(t || "").split("\n")){
    const m = line.match(/^(\s*)[-•]\s+(.*)$/);
    const d = m ? (m[1].length >= 2 ? 2 : 1) : 0;
    while (depth < d){ out.push("<ul>"); depth++; } while (depth > d){ out.push("</ul>"); depth--; }
    out.push(m ? `<li>${esc(m[2])}</li>` : (line.trim() ? `<div>${esc(line)}</div>` : "<div><br></div>"));
  }
  while (depth-- > 0) out.push("</ul>");
  return out.join("");
}
function htmlToMd(node){
  const lines = [];
  const walk = (n, depth) => {
    for (const c of n.childNodes){
      if (c.nodeType === 3){ if (c.textContent.trim()) lines.push(c.textContent); continue; }
      const tag = c.tagName;
      if (tag === "UL" || tag === "OL") walk(c, depth + 1);
      else if (tag === "LI"){ const sub = [...c.childNodes].filter(x => x.tagName === "UL" || x.tagName === "OL"); const txt = inline(c); lines.push("  ".repeat(Math.max(depth - 1, 0)) + "- " + txt); sub.forEach(u => walk(u, depth + 1)); }
      else if (tag === "BR") lines.push("");
      else if (/^(DIV|P)$/.test(tag)){ if (c.querySelector("ul,ol")) walk(c, depth); else lines.push(inline(c)); }
      else lines.push(inline(c));
    }
  };
  const inline = e => [...e.childNodes].filter(x => !(x.tagName === "UL" || x.tagName === "OL")).map(x => x.nodeType === 3 ? x.textContent : (x.tagName === "B" || x.tagName === "STRONG") ? `**${x.textContent}**` : x.tagName === "BR" ? "" : inline(x)).join("");
  walk(node, 0);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
function rte(text, onSave){
  const ed = h("div", {class: "rte", contenteditable: "true", role: "textbox", "aria-multiline": "true", "aria-label": "Why this forecast"});
  ed.innerHTML = mdToHtml(text);
  const cmd = (c) => { ed.focus(); document.execCommand(c); };
  const bar = h("div", {class: "rte-bar"},
    h("button", {type: "button", class: "btn", title: "Bullet", onmousedown: e => { e.preventDefault(); cmd("insertUnorderedList"); }}, "• Bullet"),
    h("button", {type: "button", class: "btn", title: "Sub-bullet", onmousedown: e => { e.preventDefault(); cmd("indent"); }}, "◦ Sub-bullet"),
    h("button", {type: "button", class: "btn", title: "Bold", onmousedown: e => { e.preventDefault(); cmd("bold"); }}, h("b", null, "B")));
  ed.addEventListener("keydown", e => { if (e.key === "Tab"){ e.preventDefault(); document.execCommand(e.shiftKey ? "outdent" : "indent"); } });
  ed.addEventListener("paste", e => { e.preventDefault(); document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain")); });
  ed.addEventListener("blur", () => setTimeout(() => onSave(htmlToMd(ed)), 0));
  return h("div", null, bar, ed);
}
function bulkSet(l){
  const months = l.rows.filter(r => r.m >= B.W.cur).map(r => r.m);
  const from = h("select", {"aria-label": "From"}, ...months.map(m => h("option", {value: m}, C.mLabel(m))));
  const to = h("select", {"aria-label": "To"}, ...months.map((m, i) => h("option", {value: m, selected: i === months.length - 1}, C.mLabel(m))));
  const amt = h("input", {class: "money", inputmode: "decimal", placeholder: "Amount", "aria-label": "Amount each month"});
  const kind = h("select", {"aria-label": "Type"}, ...Object.entries(KIND).filter(([k]) => k !== "off").map(([k, v]) => h("option", {value: k}, v)));
  const b = h("button", {class: "btn", onclick: () => { const v = parseMoney(amt.value); if (v == null || v < 0) return;
    const ms = months.filter(m => m >= from.value && m <= to.value);
    change("save", {line: l.id, months: ms.map(m => ({m: m + "-01", amount: v, kind: v === 0 ? "off" : kind.value}))}); }}, "Set");
  return h("details", null, h("summary", null, "Set Many Months at Once"), h("div", {class: "filters"}, "From", from, "to", to, amt, kind, b),
    h("p", {class: "how"}, "Pick Bill for a cost with a due month, so Numbat can flag it when it is late."));
}
function historyTable(hist){
  if (!hist.length) return h("p", {class: "muted"}, "Nothing yet.");
  const t = h("table", null, h("thead", null, h("tr", null, h("th", null, "When"), h("th", null, "Who"), h("th", null, "What"), h("th", {class: "num"}, "12-Month Total"))));
  const tb = h("tbody"); for (const x of hist.slice(0, 50)) tb.append(h("tr", null, h("td", null, when(x.at)), h("td", null, x.by), h("td", null, x.action), h("td", {class: "num"}, x.total == null ? "" : money(x.total))));
  t.append(tb); return h("div", {class: "tbl-scroll"}, t);
}
function lineEdit(l){
  const name = h("input", {type: "text", value: l.name, "aria-label": "Name"});
  const grp = h("input", {type: "text", value: l.grp, list: "grp-list", "aria-label": "Group"});
  const dl = h("datalist", {id: "grp-list"}, ...[...new Set(D.lines.map(x => x.grp))].sort().map(g => h("option", {value: g})));
  const save = () => { if (name.value.trim() && (name.value.trim() !== l.name || grp.value.trim() !== l.grp)) change("lineSave", {id: l.id, name: name.value.trim(), grp: grp.value.trim() || l.grp}); };
  name.addEventListener("blur", save); grp.addEventListener("blur", save);
  return h("div", {class: "filters"}, h("label", null, "Name ", name), h("label", null, "Group ", grp), dl,
    l.key ? h("span", {class: "muted"}, "This line is built in and can't be retired.") :
    h("button", {class: "btn danger", onclick: () => change("lineSave", {id: l.id, retired: !l.retired})}, l.retired ? "Bring the line back" : "Retire this line"));
}
function allowanceBox(){
  const a = C.allowance(side === "joint" ? B : C.build(D, "joint"), setting("allowance"));
  const later = (setting("allowance").taxLater || []).filter(([m]) => C.ym(m) > B.W.cur);
  const t = h("table", null, h("tbody", null, ...a.steps.map(([k, v]) => h("tr", null, h("td", null, k), h("td", {class: "num"}, money(v)))),
    h("tr", {class: "total"}, h("td", null, "Left to split"), h("td", {class: "num"}, money(a.left))),
    h("tr", {class: "total"}, h("td", null, "Each person's share"), h("td", {class: "num"}, money(a.each)))));
  return h("details", {open: true}, h("summary", null, `How the allowance is worked out (${C.mLabel(B.W.cur)} pay, costs evened out over a year)`), t,
    h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, `Tax set aside: ${money(-a.steps[1][1])} a month${later.map(([m, v]) => `, then ${money(v)} from ${C.mLabel(C.ym(m))}`).join("")}. ${(setting("allowance").savingsLater || []).filter(([m]) => C.ym(m) > B.W.cur).map(([m, v]) => `Joint savings start at ${money(v)} a month from ${C.mLabel(C.ym(m))}. `).join("")}What is left is split in two.`));
}

/* The transfer plan as this side sees it. The private side hangs its own accounts off its share of the pay; the shared plan never names them. */
function planTree(){
  const own = side === "joint" ? {} : setting("mytransfers");
  const hang = ns => ns.map(n => ({...n, ...((own.names || {})[n.id] ? {name: own.names[n.id]} : {}), kids: (n.kids || []).length ? hang(n.kids) : n.id === own.under ? (own.kids || []).map(function mark(k){ return {...k, mine: true, kids: (k.kids || []).map(mark)}; }) : []}));
  return hang(setting("transfers").tree || []);
}
/* ---------- Accounts (KK 29 Dec 2026): what is in each account, and which one runs short in the next 12 months ---------- */
let aheadMemo = [], idleOpen = false, openAt = null; const gridFold = new Map();   // openAt: the month, or the date, whose days to show once Daily is drawn
function ahead(){ if (aheadMemo[0] !== D || aheadMemo[1] !== side) aheadMemo = [D, side, planTree().length ? C.accountsAhead(D, planTree(), setting("transfers").timing, side) : C.accountsAhead(D, [], {}, side)]; return aheadMemo[2]; }
function accounts(){
  const box = h("div"), list = ahead(), order = {joint: 0}, by = (a, b) => (order[a.owner] ?? 1) - (order[b.owner] ?? 1) || a.label.localeCompare(b.label), bad = list.filter(a => !["ok", "none"].includes(a.state)).sort((a, b) => a.state !== b.state ? (a.state === "short" ? -1 : 1) : (a.first || a.low).d < (b.first || b.low).d ? -1 : 1);
  // One table (KK 29 Dec 2026): a tick where the account is fine, what to do where it isn't. One text size, no rust, nothing on a second line:
  // bold is for headings and things to do, red only for the balance that goes below zero, grey shading only for the picked row. The rest is in the card below.
  const todo = a => a.state === "short" ? `Move in ${money(-a.low.bal)} ${a.first.d === D.today ? "now" : "before " + dfmt(a.first.d)}` : a.state === "drift" ? `Spends ${money(-a.drift)} a month more than it gets` : a.state === "growing" ? `Owes ${money(-a.drift)} more each month` : null;
  const note = a => todo(a) ? h("b", null, todo(a)) : a.state === "none" ? "Not in the plan" : h("span", {role: "img", "aria-label": "Fine"}, "✓");
  const sel = list.find(a => a.planned && String(a.id) === route.q.a), daily = route.q.g === "day", mon = route.q.m, at = (a, g, m = g ? null : mon) => ({...(a ? {a: String(a.id)} : {}), ...(g ? {g: "day"} : {}), ...(m ? {m} : {})}), pick = a => go("accounts", at(a === sel ? null : a, daily));   // nothing picked on arrival: the chart is all accounts together; a second click goes back to that (KK 29 Dec 2026)
  const idle = list.some(a => a.planned) ? list.filter(a => !a.planned) : [], shown = idleOpen ? list : list.filter(a => !idle.includes(a));   // accounts outside the plan stay out of the way (KK 29 Dec 2026)
  const row = a => h("tr", {class: (a === sel ? "picked" : "") + (a.planned ? " can" : ""), onclick: a.planned ? () => pick(a) : null}, h("td", null, a.planned ? h("button", {type: "button", class: "lnk", "aria-pressed": String(a === sel)}, a.label) : a.label, h("div", {class: "onph"}, note(a))),
    h("td", {class: "num"}, money(a.bal)), h("td", {class: "num" + (a.state === "short" || a.state === "drift" ? " neg" : "")}, a.planned ? money(a.low.bal) : ""), h("td", {class: "num wide"}, a.planned ? dfmt(a.low.d) : ""), h("td", {class: "wide chk"}, note(a)));
  const groups = [...new Set(shown.map(a => a.owner))].sort((a, b) => (order[a] ?? 1) - (order[b] ?? 1)), n = list.filter(a => a.planned).length;
  box.append(h("div", {class: "card acctc"}, h("h2", null, bad.length ? `${bad.length} of ${n} Accounts Need${bad.length === 1 ? "s" : ""} ${bad.every(a => a.state === "short") ? money(bad.reduce((t, a) => t + Math.round(-a.low.bal), 0)) + " Moved In" : "Attention"}` : "No Account Runs Short in the Next 12 Months"), h("div", {class: "tbl-scroll"}, h("table", {class: "acct"}, h("thead", null, h("tr", null, h("th", null, "Account"), h("th", {class: "num"}, "Now"), h("th", {class: "num"}, "Lowest Ahead"), h("th", {class: "num wide"}, "On"), h("th", {class: "wide chk"}, "Action"))),
    groups.map(o => h("tbody", null, groups.length > 1 ? h("tr", {class: "band " + (o === "joint" ? "b0" : "b1")}, h("th", {colspan: 5, scope: "rowgroup"}, ownerLabel(o))) : null, shown.filter(a => a.owner === o).sort((a, b) => idle.includes(a) - idle.includes(b) || by(a, b)).map(row))))),
    idle.length ? h("button", {type: "button", class: "btn", style: "margin-top:12px", "aria-expanded": String(idleOpen), onclick: () => { idleOpen = !idleOpen; render(); }}, idleOpen ? "Hide accounts not in the plan" : `Show ${idle.length} account${idle.length === 1 ? "" : "s"} not in the plan`) : null));
  // Monthly or Daily (KK 29 Dec 2026): opens on Monthly; a bar cuts the table to that month, a second click brings them all back; a month heading opens its days in Daily
  const seg = h("div", {class: "sides", role: "group", "aria-label": "Show by month or by day"}, [["Monthly", false], ["Daily", true]].map(([t, g]) => h("button", {type: "button", "aria-pressed": String(daily === g), onclick: () => { if (g && mon) openAt = mon; go("accounts", at(sel, g)); }}, t)));
  const days = m => { openAt = m; go("accounts", at(sel, true)); }, only = m => go("accounts", at(sel, false, m === mon ? null : m)), body = a => daily ? [aheadChart(a), movesTable(a)] : [aheadBars(a, mon, only, days), aheadMonths(a, mon, only, days)];
  if (sel){ const why = (sel.why || []).map(x => x.n > 1 ? `${x.n} × ${x.what}` : x.what).join(", ");
    const facts = [`Balance as at ${dfmt(sel.balDate)}${sel.bank ? `, from ${sel.bank} at the bank` : ""}.`, why ? `It runs short because of ${why}.` : "", sel.state === "short" && isFinite(sel.extra) && sel.extra < -sel.low.bal ? `Sending ${money(sel.extra)} more each month would also cover it.` : "", sel.cover ? `${sel.cover.label} has enough to cover it.` : ""].filter(Boolean).join(" ");
    box.append(h("div", {class: "card chart acctd"}, h("div", {class: "acchd"}, h("h2", null, `${sel.label}, Next 12 Months`), h("div", {class: "accbt"}, seg, h("button", {type: "button", class: "btn", onclick: () => go("accounts", at(null, daily))}, "Show all accounts"))), h("p", null, facts), ...body(sel))); }
  else if (n){ const all = C.accountsTogether(list, D.today);
    box.append(h("div", {class: "card chart acctd"}, h("div", {class: "acchd"}, h("h2", null, "All Accounts, Next 12 Months"), h("div", {class: "accbt"}, seg)), h("p", null, `${n > 1 ? `The ${n} accounts above added together` : "The account above"}${all.cards ? ", less what is owed on the card" : ""}.${n > 1 ? " Transfers between them cancel out, so they are left out." : ""}`), ...body(all))); }
  box.append(h("p", {class: "how acctd"}, "Uneven bills are put on the day they were paid last year, or on the 1st if there wasn't one. Everyday spending is spread evenly over the month. Pay is taken on its usual day, or the Friday before a weekend. A credit card is paid what its last statement says, so spending after the statement waits a month."));
  return box;
}
function aheadChart(a){
  const phone = innerWidth < 600, W = phone ? 400 : 900, Ht = 240, pl = 56, pr = 12, pt = 12, pb = 28, n = a.series.length, vs = a.series.map(x => x[1]).concat([0]);
  let lo = Math.min(...vs), hi = Math.max(...vs); const pad = (hi - lo) * 0.08 || 100; lo -= pad; hi += pad;
  const X = i => pl + i * (W - pl - pr) / Math.max(n - 1, 1), Y = v => pt + (hi - v) * (Ht - pt - pb) / (hi - lo), g = s("svg", {viewBox: `0 0 ${W} ${Ht}`, role: "img", "aria-label": `${a.label}, expected balance for the next 12 months. Lowest ${money(a.low.bal)} on ${dfmt(a.low.d)}`}), step = niceStep(hi - lo);
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step){ const z = Math.abs(v) < step / 1000; g.append(s("line", {x1: pl, x2: W - pr, y1: Y(v), y2: Y(v), stroke: z ? "var(--quiet)" : "var(--line)", "stroke-width": z ? 1.5 : 0.6})); g.append(s("text", {x: pl - 6, y: Y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "var(--quiet)"}, z ? "$0" : step % 1000 ? money(v) : kfmt(v))); }
  a.series.forEach(([d], i) => { if (d.endsWith("-01") && +d.slice(5, 7) % (phone ? 3 : 2) === 1) g.append(s("text", {x: X(i), y: Ht - 8, "text-anchor": "middle", "font-size": 11, fill: "var(--quiet)"}, C.mLabel(d.slice(0, 7)))); });
  g.append(s("path", {d: a.series.map(([, v], i) => (i ? `H${X(i).toFixed(1)}V${Y(v).toFixed(1)}` : `M${X(0).toFixed(1)},${Y(v).toFixed(1)}`)).join(""), fill: "none", stroke: "var(--bal)", "stroke-width": 2}));
  const li = a.series.findIndex(x => x[0] === a.low.d); if (li >= 0){ g.append(s("circle", {cx: X(li), cy: Y(a.low.bal), r: 5, fill: a.low.bal < 0 ? "var(--danger)" : "var(--bal)"})); }
  hover(g, a.series.map(([d, v], i) => ({i, m: d, v})), X, Y, p => `${dfmt(p.m)}: ${money(p.v)}`, W, p => jumpTo(p.m));
  return g;
}
/* One bar a month for the closing balance. A dot marks the lowest day of the year, and in red each month that goes below zero; a click on it opens that day in Daily (KK 29 Dec 2026). */
function aheadBars(a, mon, only, days){
  const phone = innerWidth < 600, W = phone ? 400 : 900, Ht = 240, pl = 56, pr = 12, pt = 12, pb = 28, M = C.monthRows(a), n = M.length, vs = M.flatMap(r => [r.end, r.low]).concat([0]), card = a.role === "card";
  let lo = Math.min(...vs), hi = Math.max(...vs); const pad = (hi - lo) * 0.08 || 100; if (lo < 0) lo -= pad; if (hi > 0) hi += pad;
  const bw = (W - pl - pr) / n, X = i => pl + (i + 0.5) * bw, Y = v => pt + (hi - v) * (Ht - pt - pb) / (hi - lo), g = s("svg", {viewBox: `0 0 ${W} ${Ht}`, role: "img", "aria-label": `${a.label}, closing balance each month. Lowest ${money(a.low.bal)} on ${dfmt(a.low.d)}`}), step = niceStep(hi - lo);
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step){ const z = Math.abs(v) < step / 1000; g.append(s("line", {x1: pl, x2: W - pr, y1: Y(v), y2: Y(v), stroke: z ? "var(--quiet)" : "var(--line)", "stroke-width": z ? 1.5 : 0.6})); g.append(s("text", {x: pl - 6, y: Y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "var(--quiet)"}, z ? "$0" : step % 1000 ? money(v) : kfmt(v))); }
  M.forEach((r, i) => { g.append(s("rect", {x: X(i) - bw * 0.3, width: bw * 0.6, y: Math.min(Y(0), Y(r.end)), height: Math.max(Math.abs(Y(r.end) - Y(0)), 1), fill: "var(--bal)", opacity: mon && mon !== r.m ? 0.35 : null, class: mon === r.m ? "on" : null}));
    if ((!phone || i % 3 === 0)) g.append(s("text", {x: X(i), y: Ht - 8, "text-anchor": "middle", "font-size": 11, fill: "var(--quiet)"}, C.mLabel(r.m))); });
  M.forEach((r, i) => { const red = !card && r.low <= -1; if (red || r.lowOn === a.low.d) g.append(s("circle", {cx: X(i), cy: Y(r.low), r: 5, fill: red ? "var(--danger)" : "var(--ink)", stroke: "var(--card)", "stroke-width": 1.5})); else return;
    const hit = s("circle", {cx: X(i), cy: Y(r.low), r: 13, fill: "transparent", class: "lowday"}); hit.addEventListener("click", ev => { ev.stopPropagation(); document.querySelector(".tip").hidden = true; days(r.lowOn); }); g.append(hit); });
  hover(g, M.map((r, i) => ({i, v: r.end, r})), X, Y, p => `${C.mLabel(p.r.m)}: ends on ${money(p.r.end)}, lowest ${money(p.r.low)} on ${dfmt(p.r.lowOn)}`, W, p => only(p.r.m));
  return g;
}
function aheadMonths(a, mon, only, days){
  const every = C.monthRows(a), one = every.findIndex(r => r.m === mon), M = one < 0 ? every : [every[one]], L = one < 0 ? C.monthLines(a) : C.monthLines(a).map(l => ({...l, v: [l.v[one]]})).filter(l => l.v[0] >= 0.5).sort((x, y) => y.v[0] - x.v[0]);
  const red = v => "num" + (v <= -1 && a.role !== "card" ? " neg" : ""), some = v => v >= 0.5 ? money(v) : "";
  // Money In / Money Out, then Joint / Mine when both are there, then the same categories in the same order as Actuals & Forecasts (KK 29 Dec 2026).
  // No boxes; one thin line under each row (KK 30 Dec 2026). Categories start closed, the levels above start open; what was opened stays open from account to account.
  const lines = linesById(), info = l => lines.get(l.line) || {}, folds = [], heads = [], opened = new Set(), isOpen = (k, start) => gridFold.has(k) ? gridFold.get(k) : start, add = (ls, i) => ls.reduce((t, l) => t + l.v[i], 0);
  const row = (depth, cls, label, vals) => h("tr", {class: cls}, h("td", {class: "d" + depth, title: typeof label === "string" ? label : null}, label), vals.map(v => h("td", {class: "num"}, v)));
  const fold = (k, start, depth, cls, name, ls, kids) => { folds.push(k); const o = isOpen(k, start), lv = (k.includes(":") ? k.split(":")[0] : "") + depth, tr = row(depth, cls, h("button", {type: "button", class: "foldrow", "aria-expanded": String(o), title: name, onclick: () => { gridFold.set(k, !o); render(); }}, h("span", {class: "car", "aria-hidden": "true"}, o ? "▾" : "▸"), name), M.map((_, i) => cls ? money(add(ls, i)) : some(add(ls, i)))); heads.push([lv, tr]); if (o) opened.add(lv); return o ? [tr, ...kids().flat()] : [tr]; };
  const leaf = (depth, ls) => [...ls].sort((x, y) => String(x.what).localeCompare(String(y.what), "en", {numeric: true})).map(l => row(depth, "leaf", lineLink(l.line, l.what), l.v.map(some)));
  const cats = (key, ls, depth, o) => { const want = setting(o === "joint" ? "orderjoint" : "ordermine").out || [], at = g => { const i = want.indexOf(g); return g === "Transfers" ? 1e6 : i < 0 ? want.length : i; }, gs = [...new Set(ls.map(l => info(l).grp || "Transfers"))].sort((x, y) => at(x) - at(y) || x.localeCompare(y));
    return gs.length < 2 ? leaf(depth, ls) : gs.map(g => { const gl = ls.filter(l => (info(l).grp || "Transfers") === g); return fold(`${key}:${g}`, false, depth, null, g, gl, () => leaf(depth + 1, gl)); }).flat(); };
  // In a single month the section has its own heading, so its rows start at the left edge
  const rows = (dir, ls, depth) => { const own = l => info(l).owner || a.owner || "joint", os = [...new Set(ls.map(own))].sort((x, y) => (x === "joint" ? 0 : 1) - (y === "joint" ? 0 : 1));
    return dir === "in" ? leaf(depth, ls) : os.length < 2 ? cats(`${dir}:${os[0]}`, ls, depth, os[0]) : os.map(o => { const ol = ls.filter(l => own(l) === o); return fold(`${dir}:${o}`, true, depth, "own", ownerLabel(o), ol, () => cats(`${dir}:${o}`, ol, depth + 1, o)); }).flat(); };
  const side = dir => L.filter(l => l.dir === dir), all = (dir, name) => fold(dir, true, 0, "sec", name, side(dir), () => rows(dir, side(dir), 1));
  const inn = one < 0 ? all("in", "Money In") : rows("in", side("in"), 0), out = one < 0 ? all("out", "Money Out") : rows("out", side("out"), 0), shut = folds.some(k => !isOpen(k, !/:.*:/.test(k)));
  // As in a Power BI matrix (KK 30 Dec 2026): once one row of a level is open, every row of that level is a heading, bold on grey, so the white rows are always the lowest level showing
  for (const [lv, tr] of heads) if (opened.has(lv)) tr.classList.add("hd");
  const btn = (t, f) => h("button", {type: "button", class: "btn", onclick: f}, t), head = title => h("div", {class: "acchd bymhd"}, h("h3", null, title), h("div", {class: "accbt"}, folds.some(k => /:.*:/.test(k)) ? btn(shut ? "Expand all" : "Collapse all", () => { folds.forEach(k => gridFold.set(k, shut || !/:.*:/.test(k))); render(); }) : null, one < 0 ? null : btn("Show all months", () => only(mon))));
  if (one >= 0){   // one month: the sum across the top, then what came in beside what went out (KK's pick, 30 Dec 2026)
    const r = M[0], open = Math.round(r.open), into = Math.round(r.in), end = Math.round(r.end), fig = (k, v, c) => h("div", {class: c || null}, h("span", null, k), money(v)), sign = t => h("b", {"aria-hidden": "true"}, t);
    const half = (name, trs) => h("section", null, h("h4", null, name), trs.length ? h("table", {class: "bymonth"}, h("tbody", null, trs)) : h("p", {class: "muted"}, "Nothing this month"));
    return h("div", {class: "onem"}, head(new Date(mon + "-01T00:00:00Z").toLocaleString("en-AU", {month: "long", year: "numeric", timeZone: "UTC"})),
      h("div", {class: "sum"}, fig("Opening", open), sign("+"), fig("Money In", into), sign("−"), fig("Money Out", open + into - end), sign("="), fig("Closing Balance", end, "ans"),
        // Dips below zero but ends the month above it: a risk. Ends it below zero: a shortfall (KK 30 Dec 2026)
        a.role !== "card" && r.low <= -1 ? h("div", {class: "lowest"}, h("span", null, end < 0 ? "Balance Shortfall" : "Minimum Balance Risk"), h("strong", null, `${money(r.low)} on ${dfmt(r.lowOn).replace(/ \d+$/, "")}`), h("a", {href: location.hash, onclick: ev => { ev.preventDefault(); days(r.lowOn); }}, "See the days")) : null),
      h("div", {class: "inout"}, half("Money In", inn), half("Money Out", out)));
  }
  const bal = (cls, name, k) => h("tr", {class: cls}, h("td", null, name), M.map(r => h("td", {class: red(r[k])}, money(r[k]))));
  return h("div", {style: "margin-top:16px"}, head("Month by Month"),
    h("div", {class: "tbl-scroll"}, h("table", {class: "bymonth grid"}, h("thead", null, h("tr", null, h("th", null, ""), M.map(r => h("th", {class: "num"}, h("a", {href: location.hash, title: "Show the days", onclick: ev => { ev.preventDefault(); days(r.m); }}, C.mLabel(r.m)))))),
      h("tbody", null, bal("open", "Opening Balance", "open"), ...inn, ...out, bal("end", "Closing Balance", "end")))));
}
/* A click on the chart takes the list below it to that date, or the closest one that has something on it (KK 29 Dec 2026). */
function jumpTo(d, onward){   // onward: never land on an earlier date, so a month opens on its own first day
  const box = document.querySelector(".moves"), rows = [...box.querySelectorAll("tr[data-t]")]; if (!rows.length) return;
  const t = Date.parse(d + "T00:00:00Z"), off = r => onward && +r.dataset.t < t ? Infinity : Math.abs(+r.dataset.t - t), least = Math.min(...rows.map(off)), day = rows.find(r => off(r) === least).dataset.t, first = rows.find(r => r.dataset.t === day);
  rows.forEach(r => r.classList.toggle("picked", r.dataset.t === day));
  box.scrollTop = first.offsetTop - box.querySelector("thead").offsetHeight;
  if (box.getBoundingClientRect().bottom > innerHeight) box.scrollIntoView({block: "end"});
}
function movesTable(a){
  const what = e => { if (!e.parts) return lineLink(e.line, e.what); const n = e.parts.length > 3 ? 2 : e.parts.length, rest = e.parts.slice(n);
    return [e.parts.slice(0, n).map((p, i) => [i ? ", " : "", lineLink(p.line, p.what)]), rest.length ? h("span", {title: rest.map(p => `${p.what} ${money(-p.amt)}`).join(", ")}, ` and ${rest.length} more`) : null].flat(2); };
  const iso = t => new Date(t).toISOString().slice(0, 10);
  return h("div", {style: "margin-top:16px"}, h("h3", null, "What Comes Next"), h("div", {class: "tbl-scroll moves", tabindex: 0}, h("table", null, h("thead", null, h("tr", null, h("th", null, "Date"), h("th", null, "What"), a.n ? h("th", {class: "wide"}, "Account") : null, h("th", {class: "num"}, "Debit"), h("th", {class: "num"}, "Credit"), h("th", {class: "num"}, "Balance After"))),
    h("tbody", null, C.moveRows(a).map(e => h("tr", {"data-t": e.t}, h("td", null, dfmt(iso(e.t))), h("td", null, what(e)), a.n ? h("td", {class: "wide"}, e.label) : null, h("td", {class: "num"}, e.amt < 0 ? money(-e.amt) : ""), h("td", {class: "num"}, e.amt > 0 ? money(e.amt) : ""), h("td", {class: "num" + (e.bal < 0 && a.role !== "card" ? " neg" : "")}, money(e.bal))))))));
}

/* ---------- Monthly transfers (KK 29 Dec 2026): how a month's pay is split across the accounts. A plan for months ahead, not a record. ---------- */
let trMonth = null;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function transfers(){
  const plan = setting("transfers"), own = side === "joint" ? {} : setting("mytransfers"), first = C.addM(B.W.cur, 1), last = C.addM(B.W.cur, 12);
  const box = h("div");
  if (!(plan.tree || []).length) return h("div", {class: "card"}, h("p", null, "No transfer plan has been set up yet."));
  const pick = (ns, id) => { for (const n of ns){ if (n.id === id) return n; const f = pick(n.kids, id); if (f) return f; } return null; };
  const tree = planTree(), spans = C.periods(tree, first, last), at = trMonth ? Math.max(0, spans.findIndex(([a, b]) => trMonth >= a && trMonth <= b)) : 0, span = spans[at]; trMonth = span[0];
  const spanLabel = span[0] === span[1] ? mLong(span[0]) : `${span[0].slice(0, 4) === span[1].slice(0, 4) ? mLong(span[0]).replace(/ \d{4}$/, "") : mLong(span[0])} – ${mLong(span[1])}`;
  const begun = ns => ns.filter(n => n.total || !(n.later || []).length).map(n => ({...n, kids: begun(n.kids)}));   // no box for an account that gets nothing yet (KK 30 Dec 2026)
  const all = begun(C.flow(tree, trMonth)), mineRoot = side === "mine" && pick(all, own.under), roots = mineRoot ? [mineRoot] : all;
  const total = roots.reduce((s, n) => s + n.total, 0), move = d => h("button", {type: "button", class: "btn", "aria-label": d < 0 ? "Period before" : "Period after", disabled: !spans[at + d], onclick: () => { trMonth = spans[at + d][0]; render(); }}, d < 0 ? "‹" : "›");
  // What a box pays for: on hover, on keyboard focus and on a tap
  const pays = C.paysFor(D, all, first, last), tip = document.querySelector(".tip") || document.body.appendChild(h("div", {class: "tip", hidden: true})); tip.hidden = true;
  const about = n => { const ls = pays.get(n.id) || [], j = joins.find(x => x.to === n), src = j && j.up ? [[j.up.name, n.total - n.joined.amt], [j.from.name, n.joined.amt]] : [];
    return !ls.length && !n.note && !src.length ? null : [h("div", {class: "tpn"}, n.name), n.note ? h("div", {class: "tpd"}, n.note) : null, src.length ? h("div", {class: "tph"}, "Comes from") : null, src.length ? h("ul", null, src.map(([a, v]) => h("li", null, `${a} `, h("b", null, money(v))))) : null, ls.length ? h("div", {class: "tph"}, "Pays for") : null, ls.length ? h("ul", {class: ls.length > 8 ? "tcols" : ""}, ls.map(l => h("li", null, lineLink(l.id, l.name), l.code ? h("span", null, " " + l.code) : null))) : null]; };
  let pinned = null;   // a click keeps the note open, fixed to the page, until the ×, Escape, a click elsewhere or the same box again (KK 29 Dec 2026)
  const away = e => { if (!tip.contains(e.target) && !(pinned && pinned.contains(e.target))) hideTip(); }, esc = e => { if (e.key === "Escape") hideTip(); };
  const showTip = (n, el, pin) => { if (pinned && !pin) return; if (pin && pinned === el) return hideTip(); if (pin) hideTip();
    tip.className = "tip wide" + (pin ? " pin" : ""); tip.replaceChildren(...[pin ? h("button", {type: "button", class: "tpx", "aria-label": "Close", onclick: hideTip}, "×") : null, ...about(n)].filter(Boolean)); tip.hidden = false; tip.scrollTop = 0; const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect(), below = r.bottom + 6;
    const x = Math.max(8, Math.min(r.left + r.width / 2 - t.width / 2, document.documentElement.clientWidth - t.width - 8)), y = below + t.height > innerHeight - 8 && r.top - 6 - t.height >= 8 ? r.top - 6 - t.height : Math.max(8, Math.min(below, innerHeight - t.height - 8));
    tip.style.left = x + (pin ? scrollX : 0) + "px"; tip.style.top = y + (pin ? scrollY : 0) + "px";
    if (pin){ pinned = el; document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc); addEventListener("hashchange", hideTip); } };
  const hideTip = () => { pinned = null; tip.hidden = true; tip.className = "tip"; document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); removeEventListener("hashchange", hideTip); };
  const leave = () => { if (!pinned) hideTip(); };
  const tipOn = n => { if (!about(n)) return {}; return {tabindex: "0", "aria-label": `${n.name}, ${money(n.total)}. ${about(n).filter(Boolean).slice(1).map(x => x.tagName === "UL" ? [...x.children].map(li => li.textContent).join(", ") : x.textContent).join(". ")}`, role: "button", onmouseenter: e => showTip(n, e.currentTarget), onfocus: e => showTip(n, e.currentTarget), onclick: e => showTip(n, e.currentTarget, true), onmouseleave: leave, onblur: leave,
    onkeydown: e => { if (e.key === "Escape") hideTip(); if (e.key === "Enter" || e.key === " "){ e.preventDefault(); showTip(n, e.currentTarget, true); } }}; };
  const how = n => n.week != null ? `${n.each % 1 ? money2(n.each) : money(n.each)} × ${n.times} ${DAYS[n.week]}s` : n.joined ? `${money(n.joined.amt)} of it from ${n.joined.from}` : n.when || null;
  // One box an account (KK 29 Dec 2026): a step that joins an account shown elsewhere is a line to that box, not a box of its own.
  const joins = [], els = new Map(); (function find(ns, up){ for (const n of ns){ if (n.joined){ const from = (function par(xs){ for (const x of xs){ if (x.kids.some(k => k.id === n.plus)) return x; const f = par(x.kids); if (f) return f; } return null; })(roots); if (from) joins.push({to: n, up, from, step: from.kids.find(k => k.id === n.plus)}); } find(n.kids, n); } })(roots, null);
  const joined = n => joins.some(j => j.step === n), sends = n => joins.filter(j => j.from === n).map(j => h("div", {class: "how jn"}, `${money(j.step.total)} goes to ${j.to.name}`));
  // Whose money it is (KK 29 Dec 2026): a step's zone covers everything under it, shaded as one area. With only one zone there is nothing to split.
  const tops = (function f(ns){ return ns.flatMap(n => n.zone ? [n] : f(n.kids.filter(k => !joined(k)))); })(roots), names = [...new Set(tops.map(n => n.zone))], zones = names.length > 1 ? names : [];
  const node = n => { const kids = n.kids.filter(k => !joined(k)), li =  h("li", {class: zones.length && n.zone ? "inz" + zones.indexOf(n.zone) : ""}, h("div", {class: "ob " + (n.type === "end" && n.kids.length ? "" : n.type || "") + (about(n) ? " has" : ""), ...tipOn(n)}, h("div", {class: "on"}, n.name), h("div", {class: "oa"}, money(n.total)), zones.length && n.zone ? h("div", {class: "how zn"}, n.zone) : null, n.perWeek ? h("div", {class: "wkp"}, `${money(n.perWeek)} a week`) : null, how(n) ? h("div", {class: "how" + (joins.some(j => j.to === n) ? " jn" : "")}, how(n)) : null, ...sends(n),
      n.gap && (n.gap < 0 || n.kids.some(k => k.week != null)) ? h("div", {class: "how gap" + (n.gap < 0 ? " down" : "")}, n.gap > 0 ? `▲ ${money(n.gap)} stays in for longer months` : `▼ ${money(-n.gap)} more goes out than in`) : null),
    kids.length ? h("ul", {class: zones.length && kids.some(k => k.zone) ? "zu" : ""}, kids.map(node)) : null); els.set(n, li.firstChild); return li; };
  let org;
  box.append(h("div", {class: "card"}, h("div", {class: "trhead"}, h("h2", {style: "margin:0"}, "Where a Month's Pay Goes"), h("div", {class: "trmonth"}, spans.length > 1 ? move(-1) : null, h("b", {"aria-live": "polite"}, spanLabel), spans.length > 1 ? move(1) : null)),
      org = h("div", {class: "org" + (side === "mine" ? " inz1" : "")}, h("ul", null, h("li", null, h("div", {class: "ob root"}, h("div", {class: "on"}, mineRoot ? "My share of pay" : "Pay in"), h("div", {class: "oa"}, money(total)), mineRoot && mineRoot.when ? h("div", {class: "how"}, mineRoot.when) : null),
        h("ul", null, (mineRoot ? mineRoot.kids : roots).map(node))))),
      h("div", {class: "legend2"}, h("span", null, h("i", {class: "ob in"}), "Pay"), h("span", null, h("i", {class: "ob"}), "Bank account"), h("span", null, h("i", {class: "ob end"}), "Where it ends up"))));
  if (joins.length || zones.length){   // drawn once the boxes have their places, and again when the width changes; the narrow list says it in words instead
    const draw = () => { org.querySelectorAll(".jl,.zone").forEach(x => x.remove()); if (innerWidth < 1200) return; const o = org.getBoundingClientRect();
      const areas = zones.map(z => tops.filter(n => n.zone === z).flatMap(n => [...els.get(n).parentNode.querySelectorAll(".ob")].map(e => e.getBoundingClientRect()))), top = Math.min(...areas.flat().map(b => b.top)) - o.top - 58, foot = Math.max(...areas.flat().map(b => b.bottom)) - o.top + 12;
      areas.forEach((bs, i) => { const l = Math.min(...bs.map(b => b.left)) - o.left - 5, w = Math.max(...bs.map(b => b.right)) - o.left + 5 - l; org.append(h("div", {class: "zone z" + i, style: `left:${l}px;top:${top}px;width:${w}px;height:${foot - top}px`}, zones[i])); });
      if (!joins.length) return; const svg = s("svg", {class: "jl", width: o.width, height: o.height, "aria-hidden": "true"}); org.append(svg);
      for (const j of joins){ const a = els.get(j.from).getBoundingClientRect(), b = els.get(j.to).getBoundingClientRect(), left = b.left < a.left;
        const kids = [...els.get(j.from).parentNode.querySelectorAll(".ob")].map(e => e.getBoundingClientRect()), edge = left ? Math.min(...kids.map(k => k.left)) : Math.max(...kids.map(k => k.right));
        svg.append(s("path", {d: `M${(left ? a.left : a.right) - o.left},${a.top + a.height / 2 - o.top}H${((left ? b.right : b.left) + edge) / 2 - o.left}V${b.top - 20 - o.top}H${b.left + b.width / 2 - o.left}`, fill: "none", stroke: "var(--line)", "stroke-width": 2})); } };   // it meets the line already going into the top of the box
    new ResizeObserver(draw).observe(org); }
  // the weekly money and the five-week gaps
  const H0 = plan.holding, acct = H0 && D.accounts.find(a => a.id === H0.acct), nIn = H0 && pick(all, H0.in), nOut = H0 && pick(all, H0.out);
  if (acct && nIn && nOut && !mineRoot){
    const rows = C.holding({bal: +acct.bal, balDate: acct.balDate, payDay: H0.payDay, payIn: nIn.each, out: nOut.each, week: nOut.week, months: 13}).slice(0, 13), tops = rows.filter(x => x.top > 0), day = DAYS[nOut.week];
    const src = (pick(all, H0.from) || {}).name || "", d2 = x => dfmt(x);
    box.append(h("div", {class: "card"}, h("h2", null, `When Five ${day}s Fall Between Pays`),
      h("ul", {class: "rules"}, h("li", null, `${money(nOut.each)} leaves ${nIn.name} every ${day}. Four between pays leaves ${money(nIn.each - 4 * nOut.each)} behind; five needs ${money(5 * nOut.each - nIn.each)} more than one pay brings in.`),
        h("li", null, h("b", null, `The rule: `), `leave the four-${day} extra where it is, and move only the top-up below from ${src} the day before it is needed.`),
        h("li", null, tops.length ? h("span", null, h("b", null, `Next top-up: ${money(tops[0].top)} by ${d2(tops[0].topOn)}.`), ` ${money(tops.reduce((s, x) => s + x.top, 0))} in all up to ${d2(rows[rows.length - 1].to)}.`) : "No top-up is needed in the next year.")),
      h("table", {class: "holdt"}, h("thead", null, h("tr", null, h("th", null, "Between Pays"), h("th", {class: "num"}, day + "s"), h("th", {class: "num"}, "Lowest Balance"), h("th", {class: "num"}, "Top-Up"))),
        h("tbody", null, rows.map(x => h("tr", {class: x.top ? "cur" : ""}, h("td", null, `${d2(x.from)} – ${d2(x.to)}`, x.paid ? null : h("div", {class: "how"}, "from the last bank balance")), h("td", {class: "num"}, x.weeks >= 5 ? h("b", null, String(x.weeks)) : String(x.weeks)), h("td", {class: "num"}, money(x.low)), h("td", {class: "num"}, x.top ? h("span", null, h("b", null, money(x.top)), h("div", {class: "how"}, "by " + d2(x.topOn))) : "—"))))),
      h("p", {class: "how"}, `Starts from the balance of ${money2(+acct.bal)} on ${dfmt(acct.balDate)}, from PocketSmith. Pay is taken as the ${H0.payDay}th, or the Friday before a weekend.`)));
  }
  // What to move at the next pays. The weekly moves are on the chart, so they are not listed again (KK 29 Dec 2026). What the bank takes by itself is a payment, so it is left out.
  const onDay = d => new Date(d + "T00:00:00Z").toLocaleDateString("en-AU", {weekday: "short", day: "numeric", month: "short", timeZone: "UTC"}).replace(",", "");
  const next = C.nextPays(tree, plan.timing, D.today).map(p => ({...p, groups: p.groups.map(g => ({...g, rows: g.weekly ? [] : g.rows.filter(r => !r.auto && (side !== "mine" || r.mine))})).filter(g => g.rows.length)})).filter(p => p.groups.length);
  // Small matrices side by side, one for each pay, in the house Power BI style. Joint and Individual bands match the shaded areas of the chart.
  const zoneOf = new Map(); tops.forEach(function mark(n, z){ zoneOf.set(n.name, typeof z === "string" ? z : n.zone); n.kids.forEach(k => mark(k, zoneOf.get(n.name))); });
  const matrix = (name, when, rows) => { if (!rows.length) return null; rows.sort((a, b) => a.to.localeCompare(b.to, "en", {numeric: true}));
    const line = r => h("tr", null, h("th", {scope: "row"}, r.to, r.from ? h("span", null, "from " + r.from) : null), h("td", {class: "num"}, money(r.amt)));
    return h("section", null, h("div", {class: "mxt"}, h("h3", null, name), h("span", null, when)), h("table", {class: "mx"}, h("thead", null, h("tr", null, h("th", {scope: "col"}, "Transfer To"), h("th", {scope: "col", class: "num"}, "Amount"))),
      zones.length ? zones.map((z, i) => { const own = rows.filter(r => zoneOf.get(r.to) === z); return own.length ? h("tbody", null, h("tr", {class: "band b" + i}, h("th", {colspan: 2, scope: "rowgroup"}, z)), own.map(line)) : null; }) : h("tbody", null, rows.map(line)))); };
  if (next.length) box.append(h("div", {class: "card"}, h("h2", null, "Transfers to Make"), h("div", {class: "mxs"},
    next.map(p => matrix(p.name, `Est. ${onDay(p.date)}`, p.groups.flatMap(g => g.rows))))));
  return box;
}

/* ---------- Transactions ---------- */
let txLimit = 200;
function transactions(){
  const lmap = linesById(), amap = acctById();
  const owners = C.sideOwners(side, D.me.side);
  const q = route.q;
  const box = h("div");
  const search = h("input", {type: "search", placeholder: "Search description, amount or line ID", value: q.q || "", "aria-label": "Search"});
  let tmr; search.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(() => { history.replaceState(null, "", "#transactions?" + new URLSearchParams(Object.assign({}, q, {q: search.value})).toString()); route.q.q = search.value; txLimit = 200; render(); const s2 = document.querySelector(".filters input[type=search]"); if (s2){ s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); } }, 300); });
  const visLines = D.lines.filter(l => owners.includes(l.owner)).sort((a, b) => a.name.localeCompare(b.name));
  const lineSel = h("select", {"aria-label": "Line", onchange: e => go("transactions", Object.assign({}, q, {line: e.target.value}))},
    h("option", {value: ""}, "All lines"), h("option", {value: "unsorted", selected: q.line === "unsorted"}, "Not Sorted Yet"), h("option", {value: "own", selected: q.line === "own"}, "Moves between our own accounts"),
    ...visLines.map(l => h("option", {value: l.id, selected: String(l.id) === q.line}, lname(l) + (side === "all" ? ` (${ownerLabel(l.owner)})` : ""))));
  const accts = B.accts.filter(a => a.role !== "hidden");
  const acctSel = h("select", {"aria-label": "Account", onchange: e => go("transactions", Object.assign({}, q, {acct: e.target.value}))},
    h("option", {value: ""}, "All accounts"), ...accts.map(a => h("option", {value: a.id, selected: String(a.id) === q.acct}, a.label)));
  box.append(h("div", {class: "filters"}, search, lineSel, acctSel));

  const unsortedIds = new Set(D.lines.filter(l => l.key === "j_unsorted" || l.key === "k_unsorted").map(l => l.id));
  const term = (q.q || "").trim().toLowerCase();
  const rows = D.txns.filter(t => {
    const [id, date, amt, payee, acct, line, how, own] = t;
    if (how === "share" && String(line) !== q.line) return false;   // not a bank transaction: only shown when its own line is picked
    const l = lmap.get(line);
    const vis = l ? owners.includes(l.owner) : (acct != null && owners.includes((amap.get(acct) || {}).owner));
    if (!vis) return false;
    if (q.line === "unsorted" && !unsortedIds.has(line)) return false;
    if (q.line === "own" && !own) return false;
    if (q.line && !["unsorted", "own"].includes(q.line) && String(line) !== q.line) return false;
    if (q.acct && String(acct) !== q.acct) return false;
    if (term && !((l && (l.code || "").toLowerCase() === term) || String(payee || "").toLowerCase().includes(term) || (details().get(id) || {text: ""}).text.toLowerCase().includes(term) || [amt, t[9]].some(v => v != null && String(Math.abs(v)).includes(term.replace(/[$,]/g, ""))))) return false;
    return true;
  });
  // Pending: shown apart, not counted until the bank posts them
  const pend = (D.pending || []).filter(p => owners.includes((amap.get(p[4]) || {}).owner) && (!term || String(p[3] || "").toLowerCase().includes(term)));
  if (pend.length && !q.line) box.append(h("details", {class: "card"}, h("summary", null, `${pend.length} pending (not counted until the bank posts them)`),
    txTable(pend.map(p => [p[0], p[1], p[2], p[3], p[4], null, "pending", false]), lmap, amap, visLines, true)));
  const sum = rows.reduce((s, t) => s + (+t[2] || 0), 0);
  box.append(h("p", {class: "muted"}, `${rows.length} transaction${rows.length === 1 ? "" : "s"} · total ${money2(sum)} · last 24 months`));
  box.append(h("div", {class: "card", style: "padding:0"}, txTable(rows.slice(0, txLimit), lmap, amap, visLines, false)));
  if (rows.length > txLimit) box.append(h("button", {class: "btn", onclick: () => { txLimit += 500; render(); }}, `Show more (${rows.length - txLimit} left)`));
  return box;
}
const HOW = {override: "moved by hand", split: "split by hand", pair: "move between accounts", loan: "loan account", rule: "rule", fee: "card fee", share: "worked out from the pay", unsorted: "", pending: "pending"};
/* The controls for one transaction: move it to another line, always do so for the payee, or split it. */
function lineCell([id, date, amt, payee, acct, line, how, own, split, bank], lmap, amap, visLines, extra){
  if (how === "split"){   // one row per part; the whole split arrives only when all of it is this person's to see
    const l = lmap.get(line);
    return h("div", null, h("div", null, l ? lname(l) : "", side === "all" && l ? ` (${ownerLabel(l.owner)})` : ""),
      h("div", {class: "how"}, split ? `Part of a ${money2(Math.abs(split.total))} ${split.total < 0 ? "purchase" : "payment in"}` : "Part of a split purchase"),
      split ? h("button", {class: "btn quiet", onclick: () => openSplit(id, split.total, split.parts.map(([ln, v]) => ({line: ln, amount: Math.abs(v)})), true)}, "Edit split") : null, extra);
  }
  if (how === "share") return h("div", {class: "how"}, "Worked out from the pay, so there is nothing to move");
  const sel = h("select", {"aria-label": "Line"}, h("option", {value: "", selected: how !== "override"}, how === "override" ? "Back to the rules" : "(as the rules sort it)"),
    h("option", {value: "own", selected: own && how === "override"}, "Move between our accounts"),
    ...visLines.filter(l => !l.retired && (amt < 0 ? l.dir === "out" : l.dir === "in") || l.id === line).map(l => h("option", {value: l.id, selected: l.id === line}, lname(l) + (side === "all" ? ` (${ownerLabel(l.owner)})` : ""))),
    // 26 Dec 2026: a refund goes back on the spending line it came from (and a repayment of money in on its line)
    h("optgroup", {label: amt > 0 ? "Refund of spending" : "Cash Inflow given back"}, ...visLines.filter(l => !l.retired && (amt < 0 ? l.dir === "in" : l.dir === "out") && l.id !== line).map(l => h("option", {value: l.id}, lname(l) + (side === "all" ? ` (${ownerLabel(l.owner)})` : "")))));
  const always = h("label", {class: "how", style: "display:block"}, h("input", {type: "checkbox"}), " always do this for this payee");
  sel.addEventListener("change", () => change("setLine", {txn: id, line: /^\d+$/.test(sel.value) ? +sel.value : null, own: sel.value === "own", always: always.querySelector("input").checked}));
  // 27 Dec 2026: amt includes the card's overseas fee; a split must add up to the bank amount, so it uses bank when sent
  const splitBtn = own || (amap.get(acct) || {}).role === "loan" ? null : h("button", {class: "btn quiet", title: "Put parts of this on different lines",
    onclick: () => openSplit(id, +(bank ?? amt), [{line: line || null, amount: Math.abs(bank ?? amt)}, {line: null, amount: 0, auto: true}], false)}, "Split");
  return h("div", null, sel, always, h("div", {class: "how"}, HOW[how] || ""), splitBtn, extra);
}
function txTable(rows, lmap, amap, visLines, readOnly){
  const t = h("table", null, h("thead", null, h("tr", null, h("th", null, "Date"), h("th", null, "Payee"), h("th", {class: "hide-sm"}, "Account"), h("th", {class: "num"}, "Amount"), h("th", null, "Line"))));
  const tb = h("tbody");
  let editorShown = false;
  for (const [id, date, amt, payee, acct, line, how, own, split, bank] of rows){
    const a = amap.get(acct);
    const cell = readOnly ? h("span", {class: "muted"}, "—") : lineCell([id, date, amt, payee, acct, line, how, own, split, bank], lmap, amap, visLines,
      how === "share" ? null : detailOpen === id ? detailBox(id) : h("button", {class: "btn quiet", "aria-label": `Describe ${payee || "transaction"} ${dfmt(date)}`, onclick: () => { detailOpen = id; render(); const e = $(".detailbox input"); if (e) e.focus(); }}, details().has(id) ? "Edit description" : "Describe"));
    tb.append(h("tr", null, h("td", {style: "white-space:nowrap"}, dfmt(date)), payeeCell(id, payee),
      h("td", {class: "hide-sm"}, a ? a.label : h("span", {class: "muted"}, "Other account")), h("td", {class: "num" + (amt < 0 ? "" : " pos")}, money2(+amt)), h("td", null, cell)));
    if (!readOnly && splitEdit && splitEdit.id === id && !editorShown){ editorShown = true; tb.append(h("tr", {class: "splitrow"}, h("td", {colspan: 5}, splitEditor()))); }
  }
  t.append(tb); return h("div", {class: "tbl-scroll"}, t);
}

/* ---------- Split a purchase (27 Dec 2026): parts go on different lines, joint or private, and must add up to the bank amount ---------- */
let splitEdit = null;   // {id, total, parts: [{line, amount, auto}], was}
const cents = v => Math.round((+v || 0) * 100);
function openSplit(id, total, parts, was){ splitEdit = {id, total: +total, parts, was}; render(); const e = $(".splitrow select"); if (e) e.focus(); }
function closeSplit(){ splitEdit = null; render(); }
function splitEditor(){
  const E = splitEdit, whole = cents(Math.abs(E.total)), main = E.total < 0 ? "out" : "in", box = h("div", {class: "spliteditor"});
  const status = h("div", {role: "status"}), save = h("button", {class: "btn primary", onclick: async () => {
    const args = {txn: E.id, parts: E.parts.map(p => ({line: p.line, amount: cents(p.amount) / 100}))};
    save.disabled = true; splitEdit = null; if (!await change("splitSave", args)){ splitEdit = E; render(); } }}, "Save split");
  const inputs = [];
  const check = () => {
    const auto = E.parts.find(p => p.auto);   // the untouched part always holds what is left
    if (auto) auto.amount = Math.max(whole - E.parts.reduce((t, p) => t + (p === auto ? 0 : cents(p.amount)), 0), 0) / 100;
    E.parts.forEach((p, i) => { if (p.auto && inputs[i]) inputs[i].value = p.amount ? nf2.format(p.amount) : ""; });
    const left = whole - E.parts.reduce((t, p) => t + cents(p.amount), 0), lines = E.parts.map(p => p.line);
    const why = left > 0 ? `${money2(left / 100)} still to place` : left < 0 ? `${money2(-left / 100)} too much` : E.parts.some(p => cents(p.amount) <= 0) ? "Each part needs an amount"
      : lines.some(x => !x) ? "Pick a line for each part" : new Set(lines).size < lines.length ? "Two parts are on the same line" : "";
    status.textContent = why || "Adds up to the bank amount"; status.className = why ? "neg" : "muted"; save.disabled = !!why;
  };
  const opts = (dir, cur) => D.lines.filter(l => l.dir === dir && (!l.retired || l.id === cur) && !/_unsorted$/.test(l.key || "")).sort((a, b) => a.owner.localeCompare(b.owner) || a.name.localeCompare(b.name))
    .map(l => h("option", {value: l.id, selected: l.id === cur}, lname(l) + (hasMine() ? ` (${ownerLabel(l.owner)})` : "")));
  box.append(h("strong", null, `Split ${money2(Math.abs(E.total))}`));
  E.parts.forEach((p, i) => {
    const sel = h("select", {"aria-label": `Line for part ${i + 1}`, onchange: e => { p.line = +e.target.value || null; check(); }}, h("option", {value: ""}, "Pick a line"), ...opts(main, p.line),
      h("optgroup", {label: main === "out" ? "Cash Inflows" : "Refund of spending"}, ...opts(main === "out" ? "in" : "out", p.line)));
    if (p.line && sel.value !== String(p.line)) p.line = null;   // e.g. "Not Sorted Yet" can't hold a part
    const inp = h("input", {class: "money", inputmode: "decimal", "aria-label": `Amount for part ${i + 1}`, value: p.amount ? nf2.format(p.amount) : "",
      oninput: e => { p.auto = false; p.amount = Math.abs(parseMoney(e.target.value) || 0); check(); }});
    inputs.push(inp);
    box.append(h("div", {class: "splitpart"}, sel, inp, E.parts.length > 2 ? h("button", {class: "btn quiet", "aria-label": `Remove part ${i + 1}`, onclick: () => { E.parts.splice(i, 1); render(); }}, "Remove") : null));
  });
  box.append(status, h("div", {class: "splitacts"}, save, h("button", {class: "btn", onclick: closeSplit}, "Cancel"),
    E.parts.length < 10 ? h("button", {class: "btn quiet", onclick: () => { E.parts.forEach(p => { p.auto = false; }); E.parts.push({line: null, amount: 0, auto: true}); render(); }}, "Add a part") : null,
    E.was ? h("button", {class: "btn danger", onclick: () => { splitEdit = null; change("setLine", {txn: E.id, line: null, own: false, always: false}); }}, "Undo the split") : null));
  check();
  return box;
}

/* ---------- Subscriptions (23 Dec 2026) ---------- */
let subSort = {k: "yearly", dir: -1}, subShowIgnored = false;
const subKey = o => o === "joint" ? "subsjoint" : "subsmine";   // settings keys are shared by name, so one per side
function subsIgnored(){ const out = new Set(); for (const k of ["subsjoint", "subsmine"]) for (const x of (setting(k).ignore || [])) out.add(x); return out; }
function subscriptions(){
  const lmap = linesById(), amap = acctById(), owners = C.sideOwners(side, D.me.side);
  const skip = id => { const l = lmap.get(id); return !!l && (l.grp === "Allowances" || l.grp === "Food" || /mortgage|loan/i.test(l.name)); };
  const vis = D.txns.filter(t => { const l = lmap.get(t[5]); return l ? owners.includes(l.owner) : t[4] != null && owners.includes((amap.get(t[4]) || {}).owner); });
  const all = C.findRecurring(vis, D.today, skip);
  const ign = subsIgnored();
  const ownerOf = r => (lmap.get(r.line) || {}).owner || (amap.get(r.acct) || {}).owner || "joint";
  const toggle = (r, on) => { const o = ownerOf(r) === "joint" ? "joint" : D.me.side, k = subKey(o), cur = new Set(setting(k).ignore || []);
    on ? cur.add(r.key) : cur.delete(r.key); change("settingSave", {owner: o, key: k, value: {ignore: [...cur].sort()}}); };
  const rows = all.filter(r => !ign.has(r.key)), hidden = all.filter(r => ign.has(r.key));
  const live = rows.filter(r => !r.flags.includes("stopped")), look = rows.filter(r => r.flags.length);
  const yr = live.reduce((t, r) => t + r.yearly, 0);
  const box = h("div");
  box.append(h("div", {class: "card"}, h("h2", null, "Regular Payments"),
    h("p", null, `${live.length} regular payments found, about ${money(yr)} a year (${money(yr / 12)} a month). `,
      look.length ? h("strong", null, `${look.length} need a look.`) : "Nothing needs a look."),
    h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, "Found from the last 13 months of bank data: the same payee, a steady amount, on a steady rhythm. Groceries, eating out, allowances and the mortgage are left out. A payment can look stopped when a card is replaced, until the new card has a few months of history.")));
  const cols = [["payee", "Payee"], ["rhythm", "How Often"], ["last", "Latest", true], ["yearly", "A Year", true], ["lastDate", "Last Paid"], ["next", "Next Expected"], ["line", "Line"], ["flags", "Check"]];
  const val = (r, k) => k === "line" ? ((lmap.get(r.line) || {}).name || "") : k === "flags" ? r.flags.length : k === "rhythm" ? r.every : r[k];
  const sorted = [...rows].sort((a, b) => { const x = val(a, subSort.k), y = val(b, subSort.k); return (x < y ? -1 : x > y ? 1 : 0) * subSort.dir; });
  const t = h("table", null, h("thead", null, h("tr", null, ...cols.map(([k, lbl, num]) => h("th", {class: (num ? "num " : "") + (["rhythm","lastDate","next","line"].includes(k) ? "hide-sm" : ""), style: "cursor:pointer", "aria-sort": subSort.k === k ? (subSort.dir > 0 ? "ascending" : "descending") : "none",
    onclick: () => { subSort = subSort.k === k ? {k, dir: -subSort.dir} : {k, dir: num ? -1 : 1}; render(); }}, lbl + (subSort.k === k ? (subSort.dir > 0 ? " ▲" : " ▼") : ""))), h("th", null, ""))));
  const tb = h("tbody");
  for (const r of sorted){
    const chips = [];
    if (r.flags.includes("up")) chips.push(h("span", {class: "kind late"}, `Up from ${money2(r.prev)}`));
    if (r.flags.includes("stopped")) chips.push(h("span", {class: "kind"}, "Not seen lately"));
    if (r.flags.includes("new")) chips.push(h("span", {class: "kind"}, "New"));
    const l = lmap.get(r.line);
    tb.append(h("tr", null,
      h("td", {class: "payee sub"}, h("a", {href: "#transactions?" + new URLSearchParams({q: r.key.split(" ")[0].toLowerCase()})}, r.key), h("div", {class: "how"}, `${r.rhythm} · ${r.count} payments`)),
      h("td", {class: "hide-sm"}, r.rhythm), h("td", {class: "num"}, money2(r.last)), h("td", {class: "num"}, r.yearly ? money(r.yearly) : "—"),
      h("td", {class: "hide-sm"}, dfmt(r.lastDate)), h("td", {class: "hide-sm"}, r.flags.includes("stopped") ? "—" : dfmt(r.next)),
      h("td", {class: "hide-sm"}, l ? lname(l) : h("span", {class: "muted"}, "Not Sorted Yet")),
      h("td", null, ...chips), h("td", null, h("button", {class: "btn quiet", title: "Not a subscription: hide it from this list", onclick: () => toggle(r, true)}, "Hide"))));
  }
  t.append(tb);
  box.append(rows.length ? h("div", {class: "card", style: "padding:0"}, h("div", {class: "tbl-scroll"}, t)) : h("div", {class: "card"}, "No regular payments found yet."));
  if (hidden.length){
    const d = h("details", {class: "card"}, h("summary", null, `${hidden.length} hidden as not a subscription`),
      h("table", null, h("tbody", null, ...hidden.map(r => h("tr", null, h("td", null, r.key), h("td", null, r.rhythm), h("td", {class: "num"}, money2(r.usual)), h("td", null, h("button", {class: "btn quiet", onclick: () => toggle(r, false)}, "Show it again")))))));
    if (subShowIgnored) d.open = true; d.addEventListener("toggle", () => { subShowIgnored = d.open; });
    box.append(d);
  }
  return box;
}

/* ---------- Plans: one-off spending, the home loan and the long term on one page, with saved scenarios as tabs
   (KK 26-Dec-2026, like the business tool's scenarios: Edit / Save / Cancel, Duplicate, Delete).
   A scenario holds the long-term choices, the extra loan repayment and which joint one-off plans are on. The Base Case is
   the saved long-term settings, the plans' own switches and scenarios.baseExtra. Others live in the joint "scenarios" setting. */
let scId = "base", scEdit = false, scDraft = null, scName = null;
function scStore(){ const st = setting("scenarios"); return {baseExtra: +st.baseExtra || 0, list: Array.isArray(st.list) ? st.list : []}; }
function scCurrent(){
  const st = scStore();
  let sc = scId === "base" ? null : st.list.find(x => x.id === scId);
  if (scId !== "base" && !sc){ scId = "base"; scEdit = false; scDraft = null; }
  const v = {lt: Object.assign({}, setting("longterm"), sc ? sc.lt : {}), extra: sc ? +sc.extra || 0 : st.baseExtra, plansOn: Object.assign({}, sc ? sc.plansOn : {})};
  if (scEdit && scDraft){ Object.assign(v.lt, scDraft.lt); if (scDraft.extra != null) v.extra = scDraft.extra; Object.assign(v.plansOn, scDraft.plansOn); }
  return v;
}
const planOn = (p, v) => p.owner === "joint" && String(p.id) in v.plansOn ? !!v.plansOn[String(p.id)] : !!p.on;
function scEditSet(patch){ if (!scEdit) return; scDraft = scDraft || {lt: {}, extra: null, plansOn: {}};
  if (patch.lt) Object.assign(scDraft.lt, patch.lt); if ("extra" in patch) scDraft.extra = patch.extra; if (patch.plansOn) Object.assign(scDraft.plansOn, patch.plansOn); render(); }
const scClean = lt => { const o = Object.assign({}, lt); delete o._by; delete o._at; delete o.rate; return o; };
async function scSave(){
  const st = scStore(), d = scDraft || {lt: {}, extra: null, plansOn: {}};
  if (scId === "base"){
    if (Object.keys(d.lt).length && !await change("settingSave", {owner: "joint", key: "longterm", value: scClean(Object.assign({}, setting("longterm"), d.lt))})) return;
    if (d.extra != null && d.extra !== st.baseExtra && !await change("settingSave", {owner: "joint", key: "scenarios", value: {baseExtra: d.extra, list: st.list}})) return;
    for (const [id, on] of Object.entries(d.plansOn)){ const p = (D.plans || []).find(x => String(x.id) === id);
      if (p && !!p.on !== on && !await change("planSave", {id: p.id, owner: p.owner, name: p.name, m: p.m, amount: +p.amount, on, note: p.note})) return; }
  } else {
    const list = st.list.map(x => x.id !== scId ? x : {id: x.id, name: (scName || "").trim() || x.name, lt: scClean(Object.assign({}, x.lt, d.lt)),
      extra: d.extra != null ? d.extra : +x.extra || 0, plansOn: Object.assign({}, x.plansOn, d.plansOn)});
    if (!await change("settingSave", {owner: "joint", key: "scenarios", value: {baseExtra: st.baseExtra, list}})) return;
  }
  scEdit = false; scDraft = null; scName = null; render();
}
async function scDuplicate(){
  const st = scStore(), v = scCurrent(), from = scId === "base" ? "Base Case" : (st.list.find(x => x.id === scId) || {}).name || "Scenario";
  const plansOn = {}; for (const p of D.plans || []) if (p.owner === "joint") plansOn[String(p.id)] = planOn(p, v);
  const id = "s" + Date.now().toString(36), name = from + " copy";
  if (await change("settingSave", {owner: "joint", key: "scenarios", value: {baseExtra: st.baseExtra, list: st.list.concat([{id, name, lt: scClean(v.lt), extra: v.extra, plansOn}])}})){
    scId = id; scEdit = true; scDraft = null; scName = name; render(); }
}
function scBar(){
  const st = scStore(), tabs = [{id: "base", name: "Base Case"}].concat(st.list);
  const bar = h("div", {class: "card scbar"});
  bar.append(h("div", {class: "sctabs", role: "tablist", "aria-label": "Scenarios"}, ...tabs.map(t => h("button", {type: "button", role: "tab", class: "sctab", "aria-selected": String(t.id === scId),
    disabled: scEdit && t.id !== scId, onclick: () => { if (!scEdit){ scId = t.id; render(); } }}, t.name))));
  const acts = h("div", {class: "scacts"});
  if (!scEdit){
    acts.append(h("button", {class: "btn primary", onclick: () => { scEdit = true; scDraft = null; scName = scId === "base" ? null : (st.list.find(x => x.id === scId) || {}).name; render(); }}, "Edit"),
      h("button", {class: "btn", onclick: scDuplicate}, "Duplicate"));
    if (scId !== "base"){ const del = h("button", {class: "btn quiet"}, "Delete");
      del.addEventListener("click", async () => { if (!del.dataset.sure){ del.dataset.sure = "1"; del.textContent = "Yes, delete"; del.classList.add("danger"); return; }
        if (await change("settingSave", {owner: "joint", key: "scenarios", value: {baseExtra: st.baseExtra, list: st.list.filter(x => x.id !== scId)}})){ scId = "base"; render(); } });
      acts.append(del); }
  } else {
    if (scId !== "base"){ const nm = h("input", {type: "text", value: scName || "", "aria-label": "Scenario name"}); nm.addEventListener("input", () => { scName = nm.value; }); acts.append(nm); }
    acts.append(h("button", {class: "btn primary", onclick: scSave}, "Save"), h("button", {class: "btn", onclick: () => { scEdit = false; scDraft = null; scName = null; render(); }}, "Cancel"),
      h("span", {class: "muted", style: "font-size:var(--t-quiet)"}, scId === "base" ? "Saving changes the Base Case for both of you." : "The Base Case stays as it is."));
  }
  bar.append(acts);
  return bar;
}
function plans(){
  const v = scCurrent();
  const goals = side === "joint" ? [] : C.goals(D, setting("goals").list, D.me.side);   // private: never on the joint side
  return h("div", null, headline(v), goals.length ? [h("h2", {class: "sec", id: "goals"}, "My Goals"), goalsCard(goals, true)] : null,
    side === "mine" && setting("super").fy ? [h("h2", {class: "sec", id: "super"}, "Super"), superSection()] : null, scBar(),
    h("h2", {class: "sec", id: "oneoffs"}, "One-Off Spending, Next 12 Months"), oneOffs(v),
    h("h2", {class: "sec", id: "loan"}, "Home Loan"), loanSection(v),
    h("h2", {class: "sec", id: "longterm"}, "Long Term"), longtermSection(v));
}
function oneOffs(v){
  const owners = C.sideOwners(side, D.me.side);
  const plansV = (D.plans || []).map(p => Object.assign({}, p, {on: planOn(p, v)}));
  const list = plansV.filter(p => owners.includes(p.owner));
  const without = C.build(Object.assign({}, D, {plans: []}), side);
  const B0 = B; B = C.build(Object.assign({}, D, {plans: plansV}), side);   // this scenario's switches; put back below
  const box = h("div");
  box.append(h("div", {class: "tiles", style: "grid-template-columns:repeat(3,1fr)"},
    tile("Lowest Point with These Plans", money(B.low.amount), C.mLabel(B.low.m), B.low.amount < 0),
    tile("Without Any Plans", money(without.low.amount), C.mLabel(without.low.m)),
    tile("Plans Switched On", money(list.filter(p => p.on).reduce((s, p) => s + +p.amount, 0)), `${list.filter(p => p.on).length} of ${list.length}`)));
  const c = h("div", {class: "card"});
  const t = h("table", null, h("thead", null, h("tr", null, h("th", null, "On"), h("th", null, "What"), h("th", null, "Month"), h("th", {class: "num"}, "Amount"), side === "all" ? h("th", null, "Whose") : null, h("th", {class: "hide-sm"}, "Note"), h("th", null, ""))));
  const tb = h("tbody");
  const months = B.W.months.filter(m => m >= B.W.cur);
  for (const p of list){
    const save = patch => change("planSave", Object.assign({id: p.id, owner: p.owner, name: p.name, m: p.m, amount: +p.amount, on: p.on, note: p.note}, patch));
    const nm = h("input", {type: "text", value: p.name, "aria-label": "What"}); nm.addEventListener("blur", () => { if (nm.value.trim() && nm.value.trim() !== p.name) save({name: nm.value.trim()}); });
    const nt = h("input", {type: "text", value: p.note || "", "aria-label": "Note"}); nt.addEventListener("blur", () => { if (nt.value !== (p.note || "")) save({note: nt.value}); });
    const ms = h("select", {"aria-label": "Month", onchange: e => save({m: e.target.value + "-01"})}, ...[...new Set(months.concat([C.ym(p.m)]))].sort().map(m => h("option", {value: m, selected: m === C.ym(p.m)}, C.mLabel(m))));
    const del = h("button", {class: "btn quiet", title: "Delete", onclick: () => { if (del.dataset.sure){ change("planDelete", {id: p.id}); } else { del.dataset.sure = "1"; del.textContent = "Yes, delete"; del.classList.add("danger"); } }}, "Delete");
    // joint plans: the switch belongs to the scenario (Edit first); my own plans keep their own switch
    const sw = p.owner === "joint"
      ? h("button", {class: "switch", role: "switch", "aria-checked": String(!!p.on), "aria-label": "Switched on", disabled: !scEdit, title: scEdit ? null : "Press Edit to change", onclick: () => scEditSet({plansOn: {[String(p.id)]: !p.on}})})
      : h("button", {class: "switch", role: "switch", "aria-checked": String(!!p.on), "aria-label": "Switched on", onclick: () => save({on: !p.on})});
    tb.append(h("tr", null, h("td", null, sw),
      h("td", null, nm), h("td", null, ms), h("td", {class: "num"}, moneyInput(+p.amount, v => save({amount: v}))),
      side === "all" ? h("td", null, ownerLabel(p.owner)) : null, h("td", {class: "hide-sm"}, nt), h("td", null, del)));
  }
  if (!list.length) tb.append(h("tr", null, h("td", {colspan: 7, class: "muted"}, "No plans yet.")));
  t.append(tb); c.append(h("div", {class: "tbl-scroll"}, t));
  const owner = side === "mine" ? D.me.side : "joint";
  c.append(h("p", null, h("button", {class: "btn", onclick: () => change("planSave", {owner, name: "New plan", m: C.addM(B.W.cur, 2) + "-01", amount: 1000, on: false})}, `+ Add a plan (${ownerLabel(owner)})`)));
  box.append(c);
  box.append(h("div", {class: "card chart"}, h("h2", null, "Cash Balance with and Without the Plans"), balanceChart(without.bal.map(b => ({m: b.m, v: b.end}))),
    h("div", {class: "legend"}, h("span", null, h("i", {style: "background:var(--bal)"}), "With plans switched on"), h("span", null, h("i", {style: "background:var(--plan)"}), "Without plans"))));
  B = B0;
  return box;
}

/* ---------- Super (KK 28-Dec-2026): private. Its figures are a setting on the owner's own side, so the database never sends them to anyone else;
   shown on Mine only, and kept out of the scenarios, which are shared. ---------- */
function superSection(){
  const S = setting("super"), rate = +setting("mortgage").rate || 0, R = U.room(S), x = Math.max(0, +S.planned || 0), E = U.effect(S, x, rate);
  const save = patch => { const o = Object.assign({}, S, patch); delete o._owner; delete o._by; delete o._at; return change("settingSave", {owner: D.me.side, key: "super", value: o}); };
  const end = `${S.fy}-06-30`, closed = D.today > end, fyName = y => `${y - 1}-${String(y).slice(2)}`;
  const age = S.balanceAt ? C.mDiff(C.ym(S.balanceAt), C.ym(D.today)) : 0;
  const box = h("div");
  if (closed) box.append(h("div", {class: "banner"}, `These figures are for ${fyName(S.fy)}, which has ended. Update them from the ATO before using them.`));
  box.append(h("div", {class: "tiles"},
    tile("Super Balance", money(S.balance), `${dfmt(S.balanceAt)}${age > 1 ? `, ${age} months old` : ""}`),
    tile("Room Left Before Tax", money(R.total), `By ${dfmt(end)}, after employer super`),
    tile("Lost If Not Used", money(E.lost), R.expiring ? `Unused ${fyName(S.fy - 5)} room, ends ${dfmt(end)}` : "Nothing ends this year"),
    tile("Real Cost of the Extra", money(E.cost), x ? `${money(x)} in, ${money(E.refund)} back at tax time` : "Nothing extra chosen")));
  const pick = (label, v) => h("button", {class: "btn", type: "button", "aria-pressed": String(Math.round(v) === Math.round(x)), onclick: () => save({planned: Math.round(v * 100) / 100})}, label);
  const c = h("div", {class: "card"}, h("h2", null, "What If I Put Extra Into Super?"),
    h("div", {class: "filters"}, h("label", null, "Extra before tax ", moneyInput(x, v => save({planned: Math.max(0, v || 0)}))), pick("Nothing extra", 0),
      R.useExpiring ? pick("Use the room that ends", R.useExpiring) : null, R.total ? pick("Use all the room", R.total) : null));
  if (E.over >= 1) c.append(h("p", {class: "neg"}, `This is ${money(E.over)} over the room left. Going over the cap means extra tax.`));
  c.append(h("p", {style: "font-size:var(--t-main)"}, x
    ? h("span", null, `${money(x)} into super costs about `, h("b", null, money(E.cost)), ` after tax and adds `, h("b", null, money(E.lands)), ` to super. In ${E.years} years that is about `, h("b", null, money(E.inSuper)), `, against `, h("b", null, money(E.onLoan)), " from putting the same cost on the home loan.")
    : "Choose an amount to compare it with putting the same money on the home loan."));
  if (x) c.append(h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, `Super comes out ahead if it earns more than about ${E.breakEven.toFixed(1)}% a year. ${E.highTax > 0 ? `Includes ${money(E.highTax)} of extra high-income tax (Division 293). ` : ""}The full ${money(x)} goes in first and the tax comes back after the return.`));
  c.append(h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, "Super is locked away until you can retire; money on the loan can be drawn back out. This shows the sums, not advice. Check the amount with the accountant first. It is not part of the forecast."));
  box.append(c);
  const left = R.carry.map((k, i) => { let u = Math.max(0, x - R.capLeft); for (let j = 0; j < i; j++) u -= Math.min(u, R.carry[j].a); return k.a - Math.min(u, k.a); });
  box.append(h("div", {class: "grid2"},
    h("div", {class: "card"}, h("h2", null, "Where the Room Comes From"), h("div", {class: "tbl-scroll"}, h("table", null,
      h("thead", null, h("tr", null, h("th", null, "Year"), h("th", {class: "num"}, "Room"), h("th", {class: "num"}, "Left After the Extra"), h("th", null, "Use by"))),
      h("tbody", null, h("tr", null, h("td", null, `${fyName(S.fy)} cap`), h("td", {class: "num"}, money(R.capLeft)), h("td", {class: "num"}, money(Math.max(0, R.capLeft - x))), h("td", null, dfmt(end))),
        R.carry.map((k, i) => h("tr", null, h("td", null, fyName(k.y)), h("td", {class: "num"}, money(k.a)), h("td", {class: "num"}, money(left[i])), h("td", null, dfmt(`${k.y + 5}-06-30`))))))),
      h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, "This year's cap fills first, then the oldest year.")),
    h("div", {class: "card"}, h("h2", null, "Starting Figures"),
      numRow("Super balance", +S.balance || 0, v => save({balance: v || 0, balanceAt: D.today})),
      numRow(`Pay before tax, ${fyName(S.fy)}`, +S.gross || 0, v => save({gross: v || 0})),
      numRow("Tax deductions", +S.deductions || 0, v => save({deductions: v || 0})),
      numRow(`Employer super, all of ${fyName(S.fy)}`, +S.employer || 0, v => save({employer: v || 0})),
      slider("Super earns a year", +S.ret || 0, 0, 10, 0.5, v => v + "%", v => save({ret: v})),
      slider("Years ahead", +S.years || 20, 5, 30, 1, v => String(v), v => save({years: v})),
      h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, `${S.source ? S.source + " " : ""}Loan rate ${rate}%, from the home loan section. Last changed by ${S._by || "—"}${S._at ? " on " + dfmt(S._at) : ""}.`))));
  if (Array.isArray(S.todo) && S.todo.length) box.append(h("div", {class: "card"}, h("h2", null, "To Do"), h("table", null, h("tbody", null, S.todo.map((t, i) => h("tr", null,
    h("td", {style: "width:1%;white-space:nowrap"}, h("button", {class: "switch", role: "switch", "aria-checked": String(!!t.done), "aria-label": `Done: ${t.t}`, onclick: () => save({todo: S.todo.map((q, j) => j === i ? Object.assign({}, q, {done: !q.done}) : q)})})),
    h("td", {class: t.done ? "muted" : ""}, t.t, t.done ? " (done)" : "")))))));
  return box;
}
/* What the loan is being paid now, a month: the latest weekly payment, so a new rate shows straight away (28 Dec 2026: an average of
   three months gave a different payoff date from the long-term plan). 0 when the payments aren't weekly. */
function loanPace(){
  const l = (D.lines || []).find(x => x.key === "j_mortgage"), r = l ? (D.txns || []).filter(x => x[5] === l.id && +x[2] < 0).sort((a, b) => String(b[1]).localeCompare(String(a[1]))) : [];
  const gap = (a, b) => (Date.parse(a[1]) - Date.parse(b[1])) / 864e5, w = r.length > 2 ? gap(r[0], r[2]) : 0;
  return w >= 10 && w <= 18 ? Math.round(-r[0][2] * 52 / 12) : 0;
}
const mortNow = () => { const M = setting("mortgage"), n = loanPace(); return n ? Object.assign({}, M, {paceMonthly: n}) : M; };
function loanSection(v){
  const mortExtra = +v.extra || 0;
  const M = setting("mortgage"), loan = (D.accounts || []).find(a => a.role === "loan");
  const box = h("div");
  if (!loan) return h("div", {class: "card"}, "No home loan account to show.");
  const bal = Math.abs(+loan.bal || 0);
  const J = C.build(D, hasMine() ? "all" : "joint");
  const lastFull = [1, 2, 3].map(n => C.addM(J.W.cur, -n));
  const actualOf = key => { const l = J.lines.find(x => x.key === key); return l ? lastFull.reduce((s, m) => s + ((l.rows.find(r => r.m === m) || {}).actual || 0), 0) / 3 : 0; };
  const latest = loanPace(), joint = latest || actualOf("j_mortgage"), extraMine = actualOf("k_loan_extra");
  const now = joint + extraMine || M.paceMonthly || 0;
  const minP = C.minRepayment(M.limit, M.rate, M.term);
  const base = C.payoff(bal, M.rate, now, J.W.cur), withX = C.payoff(bal, M.rate, now + mortExtra, J.W.cur);
  const intFY = (() => { const l = J.lines.find(x => x.key === "j_mort_int"); return l ? l.rows.filter(r => C.fyOf(r.m) === C.fyOf(J.W.cur) && r.m <= J.W.cur).reduce((s, r) => s + r.actual, 0) : 0; })();
  box.append(h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, `Home loan balance as at ${dfmt(loan.balDate)} from PocketSmith · repayments are ${latest ? "the latest weekly payment over a year" : `the average of ${C.mLabel(lastFull[2])} to ${C.mLabel(lastFull[0])}`} · rate from settings`));
  box.append(h("div", {class: "tiles"},
    tile("Loan Balance", money(bal), dfmt(loan.balDate)),
    tile("Paying Each Month", money(now), extraMine ? `${money(joint)} joint + ${money(extraMine)} from my money` : latest ? "The latest weekly payment × 52 ÷ 12" : "Average of the last three months"),
    tile("Gone by", base.end ? mLong(base.end) : "Never", base.end ? `${Math.floor(base.months / 12)} years ${base.months % 12} months at this pace` : "Payments don't cover the interest"),
    tile("Interest This Year", money(intFY), "Since 1 July, from the bank")));
  const rate = h("input", {type: "number", step: "0.01", min: "0", value: M.rate, style: "width:90px", "aria-label": "Interest rate"});
  rate.addEventListener("change", () => { const v = parseFloat(rate.value); if (isFinite(v) && v > 0 && v !== M.rate) change("settingSave", {owner: "joint", key: "mortgage", value: Object.assign({}, M, {rate: v})}); });
  const ex = moneyInput(mortExtra, x => scEditSet({extra: x})); ex.disabled = !scEdit; if (!scEdit) ex.title = "Press Edit to change";
  const saved = base.months !== Infinity && withX.months !== Infinity ? base.months - withX.months : 0;
  const c = h("div", {class: "card"}, h("h2", null, "What If We Paid Extra Each Month?"),
    h("div", {class: "filters"}, h("label", null, "Extra a month ", ex), h("label", null, "Interest rate % ", rate)),
    h("p", {style: "font-size:var(--t-main)"}, mortExtra > 0 && withX.end
      ? h("span", null, `Paying ${money(mortExtra)} more a month clears the loan in `, h("b", null, mLong(withX.end)), `, ${saved} months sooner, and saves `, h("b", null, money(base.interest - withX.interest)), " of interest.")
      : `At today's pace the interest still to pay is about ${base.interest === Infinity ? "unknown" : money(base.interest)}.`),
    h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, `The bank's minimum is ${money2(minP)} a month (${money(M.limit)} limit over ${M.term} months at ${M.rate}%). Paying extra into the loan can be drawn back out (redraw), so it also works as our rainy-day money. This shows the sums, not advice; check fees or fixed-rate limits with the bank.`));
  box.append(c);
  box.append(h("div", {class: "card chart"}, h("h2", null, "Loan Balance Over Time"), loanChart(bal, M.rate, now, mortExtra),
    h("div", {class: "legend"}, h("span", null, h("i", {style: "background:var(--plan)"}), "Today's pace"), h("span", null, h("i", {style: "background:var(--action)"}), "With the extra"))));
  return box;
}
function loanChart(bal, rate, pay, extra){
  const run = p => { const out = []; let b = bal, n = 0; const i = rate / 1200; while (b > 0 && n < 480){ b = b * (1 + i) - p; n++; if (n % 3 === 0 || b <= 0) out.push({n, v: Math.max(b, 0)}); } return out; };
  const a = run(pay), e = extra > 0 ? run(pay + extra) : null;
  const W = 900, Ht = 260, pl = 56, pr = 12, pt = 12, pb = 28, maxN = Math.max(a.length ? a[a.length - 1].n : 12, 12);
  const X = n => pl + n * (W - pl - pr) / maxN, Y = v => pt + (bal - v) * (Ht - pt - pb) / bal;
  const g = s("svg", {viewBox: `0 0 ${W} ${Ht}`, role: "img", "aria-label": "Loan balance chart"});
  const step = niceStep(bal);
  for (let v = 0; v <= bal; v += step){ g.append(s("line", {x1: pl, x2: W - pr, y1: Y(v), y2: Y(v), stroke: "var(--line)", "stroke-width": .6})); g.append(s("text", {x: pl - 6, y: Y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "var(--quiet)"}, kfmt(v))); }
  const y0 = +B.W.cur.slice(0, 4), m0 = +B.W.cur.slice(5) - 1;
  for (let n = 0; n <= maxN; n++){ if ((m0 + n) % 12 === 0 && ((y0 + (m0 + n) / 12) % 2 === 0)) g.append(s("text", {x: X(n), y: Ht - 8, "text-anchor": "middle", "font-size": 11, fill: "var(--quiet)"}, String(y0 + (m0 + n) / 12))); }
  const path = arr => `M${X(0)},${Y(bal)}` + arr.map(p => `L${X(p.n).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
  g.append(s("path", {d: path(a), fill: "none", stroke: "var(--plan)", "stroke-width": 2.5}));
  if (e) g.append(s("path", {d: path(e), fill: "none", stroke: "var(--action)", "stroke-width": 2.5}));
  return g;
}

function longtermSection(v){
  const base = setting("longterm"), M = mortNow();
  if (!base.bGross) return h("div", {class: "card"}, "The long-term settings have not been set up yet.");
  const p0 = Object.assign({}, v.lt); p0.rate = p0.rate || M.rate;
  if (ltTryFor !== scId){ ltTry = {}; ltTryFor = scId; }
  const p = L.applyChoices(p0, ltTry);   // what the results show; the sliders keep showing the saved plan
  const loan = (D.accounts || []).find(a => a.role === "loan"), bal = Math.abs(+(loan && loan.bal) || 0);
  const A = (p.people || {}).a || "Person A", Bn = (p.people || {}).b || "Person B", biz = p.bizName || "Business";
  const start = B.W.cur;
  const sc = L.simulate(p, M, start, bal, "scenario"), mn = L.simulate(p, M, start, bal, "min"), pace = L.simulate(p, M, start, bal, "pace");
  const when = r => r && r.end ? `${MS[r.end.m]} ${r.end.y}` : "after 40 years";
  const months = r => r && r.end ? r.rows.length : Infinity;
  const set = (k, x) => scEditSet({lt: {[k]: x}});   // goes into the open scenario; Save keeps it
  const rail = h("div", {class: "card rail"}, h("h2", null, "Choices"),
    slider("Share of spare cash to the loan (from July)", p0.share, 0, 100, 5, v => v + "%", v => set("share", v)),
    slider("Personal money, each, a month", p0.personal, 1000, 6000, 50, money, v => set("personal", v)),
    slider("Joint expenses a month", p0.expenses, 6000, 16000, 50, money, v => set("expenses", v), "The workbook's monthly joint expenses total; the mortgage and school lines inside it are taken out so nothing counts twice."),
    slider("Extraordinary spending a year", p0.oneoff, 0, 60000, 1000, money, v => set("oneoff", v), "Trips, vet bills, repairs: anything outside the monthly lines."),
    slider("Lump sum to the loan each July", p0.lump, 0, 100000, 1000, money, v => set("lump", v)),
    slider(`${Bn} starts earning`, p0.bStart, 2027, 2032, 1, v => String(v), v => set("bStart", v)),
    slider("Overtime and penalties on training salaries", p0.bLoad, 0, 40, 5, v => v + "%", v => set("bLoad", v)),
    h("div", {class: "ctl"}, h("label", null, `Who the ${biz} income goes to`),
      h("select", {onchange: e => set("split", e.target.value)}, ...[["best", "Lowest tax each year"], ["b", "All to " + Bn], ["a", "All to " + A], ["custom", "A chosen split"]].map(([k, v]) => h("option", {value: k, selected: p0.split === k}, v))),
      h("div", {class: "note"}, "Whether income can be directed this way is a question for the accountant.")),
    p0.split === "custom" ? slider(`Share to ${Bn}`, p0.bShare, 0, 100, 5, v => v + "%", v => set("bShare", v)) : null,
    slider(`${p0.child || "Child"} moves to the dearer school in`, (p0.school || {}).switchYear, (p0.school || {}).year0 + 1, (p0.school || {}).year0 + 7, 1, v => `${v} (Year ${v - (p0.school || {}).year0})`, x => set("school", Object.assign({}, p0.school, {switchYear: x}))),
    slider("Car replacement year (far left = none)", p0.carCost > 0 ? p0.carYear : 2026, 2026, 2036, 1, v => v === 2026 ? "None" : String(v), x => { if (x === 2026) set("carCost", 0); else scEditSet({lt: {carCost: p0.carCost || 60000, carYear: x}}); }),
    slider("Car cost", p0.carCost, 0, 120000, 5000, money, v => set("carCost", v)),
    h("details", null, h("summary", null, "Starting Figures"),
      numRow(`${A}'s take-home a month`, p0.aTakeHome, v => set("aTakeHome", v)), numRow(`${biz} income a month (before tax)`, p0.biz, v => set("biz", v)),
      numRow("Joint loan repayment today", p0.fixedJoint, v => set("fixedJoint", v)), numRow(`${A}'s own top-up a month`, p0.top, v => set("top", v)),
      numRow("HECS owing now", p0.hecs, v => set("hecs", v)), numRow("HECS added each study year", p0.hecsNew, v => set("hecsNew", v))),
    h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, `Base Case last changed by ${base._by || "—"}${base._at ? " on " + dfmt(base._at) : ""}.`));
  if (!scEdit) rail.querySelectorAll("input,select").forEach(x => { x.disabled = true; x.title = "Press Edit to change"; });
  const first = sc.all[0] || {};
  const res = h("div");
  const tried = Object.keys(ltTry).length;
  if (tried) res.append(h("div", {class: "banner", id: "trying"}, `Trying ${tried} change${tried === 1 ? "" : "s"}. Nothing is saved.`, h("button", {class: "btn", onclick: () => { ltTry = {}; render(); }}, "Back to the plan")));
  res.append(h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, `From ${C.mLabel(start)}, loan balance ${money(bal)} (${dfmt(loan && loan.balDate)}), rate ${p.rate}%. Today's dollars: no inflation or pay rises. Tax: resident rates from 1 July 2026, Medicare, 2025-26 HECS; accountant to confirm. Repayments stay as they are until ${p.holdUntil ? mLong(p.holdUntil) : "now"}.`));
  res.append(h("div", {class: "tiles"},
    tile("Loan Gone", when(sc), sc.end ? `${Math.floor(months(sc) / 12)} years ${months(sc) % 12} months` : ""),
    tile("At Today's Pace", when(pace), sc.end && pace.end ? `${months(pace) - months(sc)} months later` : ""),
    tile("Interest to Pay", money(sc.interest), `Minimum only: ${money(mn.interest)}`),
    tile("Spare Cash This Month", money(first.free + 0), "After costs, personal money and the minimum repayment", first.free < 0)));
  res.append(h("div", {class: "card chart"}, h("h2", null, "Loan Balance, Year by Year"), ltChart(sc, mn, pace, p, bal),
    h("div", {class: "legend"}, h("span", null, h("i", {style: "background:var(--action)"}), "These choices"), h("span", null, h("i", {style: "background:var(--plan)"}), "Today's pace"), h("span", null, h("i", {style: "background:var(--bal);opacity:.6"}), "Minimum only"), h("span", null, "● Workbook plan"))));
  res.append(datesCard(sc, p), choicesCard(p0, M, start, bal));
  res.append(splitBox(first, p, A, Bn));
  res.append(incomeTables(sc, p, A, Bn, biz));
  return h("div", {class: "lt"}, rail, res);
}
/* Which choices matter most (KK 28 Dec 2026). The switches only try things out on this page; saving a change is still Edit and the sliders. */
let ltTry = {}, ltTryFor = null;
function choicesCard(p, M, start, bal){
  const y = (p.school || {}).end || +start.slice(0, 4) + 12, list = L.choiceEffects(p, M, start, bal, ltTry, y);
  const mon = n => n == null ? "—" : !n ? "No change" : `${Math.abs(n)} month${Math.abs(n) === 1 ? "" : "s"} ${n > 0 ? "later" : "sooner"}`;
  const signed = (v, up, down) => v == null ? "—" : Math.abs(v) < 50 ? "No change" : `${money(Math.round(Math.abs(v) / 100) * 100)} ${v > 0 ? up : down}`;
  const row = c => h("tr", null,
    h("td", null, h("button", {class: "switch", role: "switch", "aria-checked": String(c.on), "aria-label": c.name, onclick: () => { const st = Object.assign({}, ltTry); if (c.on === c.plan) st[c.id] = !c.on; else delete st[c.id]; ltTry = st; render(); }})),
    h("td", null, c.name), h("td", {class: "num"}, signed(c.worth, "better", "worse")), h("td", {class: "num"}, mon(c.months)), h("td", {class: "num hide-sm"}, signed(c.interest, "more", "less")));
  const part = (title, rows) => rows.length ? [h("tr", null, h("th", {colspan: 5, scope: "rowgroup"}, title)), ...rows.map(row)] : [];
  return h("div", {class: "card", id: "choices"}, h("h2", null, "What Each Choice Costs"),
    h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, "Each one compared with the same plan without it, biggest first. Flick a switch to see it in the figures and chart above."),
    h("div", {class: "tbl-scroll"}, h("table", null, h("thead", null, h("tr", null, h("th", null, "On"), h("th", null, "Choice"), h("th", {class: "num"}, `By End of ${y}`), h("th", {class: "num"}, "Loan Gone"), h("th", {class: "num hide-sm"}, "Interest"))),
      h("tbody", null, ...part("In the plan", list.filter(c => c.plan)), ...part("Things to try", list.filter(c => !c.plan))))),
    h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, `“By end of ${y}” is the difference in cash put aside, less the loan and HECS still owing. Savings are assumed to earn no interest.`));
}
function datesCard(sc, p){
  return h("div", {class: "card", id: "keydates"}, h("h2", null, "Key Dates"),
    h("ol", {class: "dates"}, ...L.keyDates(sc, p).map(e => h("li", {class: e.main ? "main" : null}, h("b", null, e.m == null ? String(e.y) : `${MS[e.m]} ${e.y}`), h("span", null, e.text)))));
}
/* The answer in a sentence or two, at the top of Overview and Plans (KK 28 Dec 2026). */
function headline(v){
  const b = v ? C.build(Object.assign({}, D, {plans: (D.plans || []).map(x => Object.assign({}, x, {on: planOn(x, v)}))}), side) : B, low = b.low;
  const first = b.bal.find(x => x.m >= b.W.cur && x.end < 0), out = [];
  out.push(first ? h("span", null, "Cash first falls below zero in ", h("b", null, mLong(first.m)), first.m !== low.m ? `, and is lowest in ${mLong(low.m)} at ` : ", at ", h("b", null, money(low.amount)), ".")
    : h("span", null, "Cash stays above zero for the next 12 months. It is lowest in ", h("b", null, mLong(low.m)), ", at ", h("b", null, money(low.amount)), "."));
  const lt = (v || scBase()).lt, M = mortNow(), loan = (D.accounts || []).find(a => a.role === "loan");
  if (side !== "mine" && loan && lt.bGross){
    const p = Object.assign({}, lt, {rate: lt.rate || M.rate}), bal = Math.abs(+loan.bal || 0), run = mode => L.simulate(p, M, b.W.cur, bal, mode), sc = run("scenario"), pace = run("pace");
    const at = r => r.end ? `${MS[r.end.m]} ${r.end.y}` : "after 40 years";
    out.push(h("span", null, " The home loan is gone in ", h("b", null, at(sc)), ` on the long-term plan, or ${at(pace)} at today's repayments.`));
  }
  return h("p", {class: "headline"}, ...out);
}
const scBase = () => ({lt: setting("longterm")});
function slider(label, v, min, max, step, fmt, onSet, note){
  const val = h("b", null, fmt(v));
  const r = h("input", {type: "range", min, max, step, value: v, "aria-label": label});
  r.addEventListener("input", () => { val.textContent = fmt(+r.value); });
  r.addEventListener("change", () => onSet(+r.value));
  return h("div", {class: "ctl"}, h("label", null, h("span", null, label), val), r, note ? h("div", {class: "note"}, note) : null);
}
function numRow(label, v, onSet){ return h("div", {class: "ctl"}, h("label", null, h("span", null, label), moneyInput(v, onSet))); }
function ltChart(sc, mn, pace, p, bal){
  const W = 900, Ht = 280, pl = 56, pr = 12, pt = 12, pb = 28;
  const t0 = sc.all[0] ? sc.all[0].t - 1 / 12 : 2027, t1 = Math.max(...[sc, mn, pace].map(r => r.rows.length ? r.rows[r.rows.length - 1].t : t0 + 1), t0 + 2);
  const top = Math.max(bal, ...sc.rows.map(r => r.bal)) * 1.05;
  const X = t => pl + (t - t0) * (W - pl - pr) / (t1 - t0), Y = v => pt + (top - v) * (Ht - pt - pb) / top;
  const g = s("svg", {viewBox: `0 0 ${W} ${Ht}`, role: "img", "aria-label": "Long-term loan balance"});
  const step = niceStep(top);
  for (let v = 0; v <= top; v += step){ g.append(s("line", {x1: pl, x2: W - pr, y1: Y(v), y2: Y(v), stroke: "var(--line)", "stroke-width": .6})); g.append(s("text", {x: pl - 6, y: Y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "var(--quiet)"}, kfmt(v))); }
  for (let y = Math.ceil(t0); y <= t1; y++) if ((t1 - t0) < 14 || y % 2 === 0) g.append(s("text", {x: X(y), y: Ht - 8, "text-anchor": "middle", "font-size": 11, fill: "var(--quiet)"}, String(y)));
  const path = rows => `M${X(t0)},${Y(bal)}` + rows.map(r => `L${X(r.t).toFixed(1)},${Y(r.bal).toFixed(1)}`).join("");
  g.append(s("path", {d: path(mn.rows), fill: "none", stroke: "var(--bal)", "stroke-width": 2, opacity: .6, "stroke-dasharray": "5 4"}));
  g.append(s("path", {d: path(pace.rows), fill: "none", stroke: "var(--plan)", "stroke-width": 2}));
  g.append(s("path", {d: path(sc.rows), fill: "none", stroke: "var(--action)", "stroke-width": 3}));
  for (const [y, v] of p.plan || []) if (y + 1 - 1 / 12 >= t0 && y < t1) g.append(s("circle", {cx: X(y + 1 - 1 / 12 + 1 / 12), cy: Y(v), r: 4, fill: "none", stroke: "var(--quiet)", "stroke-width": 1.5}));
  const idx = sc.rows.map((r, i) => ({i, r, v: r.bal}));
  hover(g, idx, i => X(sc.rows[i].t), Y, q => `${MS[q.r.m]} ${q.r.y}: ${money(q.v)}${q.r.carHit ? " (car)" : ""}`, W);
  return g;
}
function splitBox(r, p, A, Bn){
  if (!r || !r.moneyIn) return h("div");
  const parts = [["Home loan from joint money", r.pay - (r.top || 0), "var(--bal)"], ["Personal money", r.personal, "var(--cat-1)"], ["Joint costs and school", r.living + r.school, "var(--cat-2)"],
    ["Extraordinary", r.oneoff, "var(--cat-3)"], ["Held back for tax and HECS", r.hold, "var(--cat-4)"], ["Left over", r.left, "var(--plan)"]];
  const tot = parts.reduce((s, x) => s + Math.max(x[1], 0), 0) || 1;
  return h("div", {class: "card"}, h("h2", null, `Where This Month's Money Goes (${money(r.moneyIn)} in)`),
    h("div", {class: "bar", role: "img", "aria-label": "Monthly split"}, ...parts.map(([k, v, c]) => h("span", {title: `${k}: ${money(v)}`, style: `width:${Math.max(v, 0) / tot * 100}%;background:${c}`}))),
    h("table", null, h("tbody", null, ...parts.map(([k, v, c]) => h("tr", null, h("td", null, h("i", {style: `display:inline-block;width:10px;height:10px;background:${c};margin-right:8px`}), k), h("td", {class: "num"}, money(v)))),
      r.short ? h("tr", null, h("td", {class: "neg"}, "Short this month"), h("td", {class: "num neg"}, money(r.short))) : null)),
    !r.top ? null : h("p", {class: "muted", style: "font-size:var(--t-quiet)"}, `${A}'s own top-up of ${money(r.top)} comes from personal money, so it is counted in repayments but not in this bar.`));
}
function incomeTables(sc, p, A, Bn, biz){
  const y0 = sc.all[0] ? sc.all[0].y : 2027, rows = L.incomeByYear(sc, p, Math.max(y0, 2027), Math.max(y0, 2027) + 11);
  const tbl = (title, cols) => h("details", {class: "card"}, h("summary", null, title), h("div", {class: "tbl-scroll"}, h("table", null,
    h("thead", null, h("tr", null, ...cols.map(([k]) => h("th", {class: k === "Year" || k === "Stage" ? "" : "num"}, k)))),
    h("tbody", null, ...rows.map(r => h("tr", null, ...cols.map(([k, f]) => h("td", {class: k === "Year" || k === "Stage" ? "" : "num"}, f(r)))))))));
  return h("div", null,
    tbl("Household income by year", [["Year", r => r.y], [`${Bn} net`, r => money(r.bNet)], [`${A} net`, r => money(r.aNet)], ["Tax", r => money(r.hTax)], ["HECS repaid", r => money(r.bHecs)], ["Net", r => money(r.hNet)], ["Net a month", r => money(r.hNet / 12)]]),
    tbl(`${Bn}'s income by year`, [["Year", r => r.y], ["Stage", r => r.stage], ["Salary", r => money(r.bSalary)], [`${biz} share`, r => Math.round(r.bShare * 100) + "%"], [`${biz} $`, r => money(r.bBiz)], ["Total", r => money(r.bTotal)], ["Tax", r => money(r.bTax)], ["HECS", r => money(r.bHecs)], ["Net", r => money(r.bNet)], ["HECS left", r => money(r.hecsLeft)]]),
    tbl(`${A}'s income by year`, [["Year", r => r.y], ["Salary (before tax)", r => money(r.aSalary)], [`${biz} $`, r => money(r.aBiz)], ["Total", r => money(r.aTotal)], ["Tax", r => money(r.aTax)], ["Net", r => money(r.aNet)], ["Net a month", r => money(r.aNet / 12)]]));
}

/* ---------- start ---------- */
function start(){
  if (H.test) $("#testflag").hidden = false;
  side = localStorage.getItem("numbat-household-side"); if (!["mine", "joint", "all"].includes(side)) side = "all";
  if (localStorage.getItem("numbat-household-list") === "actual") listMode = "actual";
  document.querySelectorAll("#sides button").forEach(b => b.addEventListener("click", () => { side = b.dataset.side; localStorage.setItem("numbat-household-side", side); rebuild(); render(); }));
  $("#refresh").addEventListener("click", refreshNow);
  $("#signout").addEventListener("click", () => H.signOut());
  history.scrollRestoration = "manual"; if (!history.state || history.state.n == null) history.replaceState({n: 0}, ""); at = history.state.n; $("#back").disabled = at < 1;
  $("#back").addEventListener("click", () => history.back());
  parseRoute();
  window.addEventListener("hashchange", () => { places[at] = scrollY; const back = track(), was = route.view; parseRoute(); render(); if (back) scrollTo(0, places[at] || 0); else if (route.view !== "budget" && !(route.view === "accounts" && was === "accounts")) scrollTo(0, 0); });   // Monthly, Daily and picking an account stay where the reader is
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && D && !H.test) refresh(true); });
  window.addEventListener("online", () => refresh(true));
  refresh(true);
}
window.NumbatApp = {start, _test: {mdToHtml, htmlToMd}};
})();
