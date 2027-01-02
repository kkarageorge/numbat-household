/* Numbat for Android: the screens. This Week, To Check, This Month, All Spending, and one account. The sums are in week.js. */
(function () {
"use strict";
const W = window.NumbatWeek, host = () => window.NumbatHost, $ = s => document.querySelector(s), droid = window.NumbatAndroid;
let D = null, all = [], route = {v: "week", q: {}}, busy = false, loadedAt = 0, failed = "", limit = 60, toastT = null;
const MS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], DS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function h(tag, attrs, ...kids){ const e = document.createElement(tag); for (const k in attrs || {}){ const v = attrs[k]; if (v == null || v === false) continue; if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v); } e.append(...kids.flat(9).filter(x => x != null && x !== false)); return e; }
const nf0 = new Intl.NumberFormat("en-AU", {maximumFractionDigits: 0}), nf2 = new Intl.NumberFormat("en-AU", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const money = v => { const r = Math.round(v); return (r < 0 ? "-$" : "$") + nf0.format(Math.abs(r)); }, money2 = v => (v < 0 ? "-$" : "$") + nf2.format(Math.abs(v));
const dfmt = d => `${DS[W.dow(d)]} ${+d.slice(8, 10)} ${MS[+d.slice(5, 7) - 1]}`, dshort = d => `${+d.slice(8, 10)} ${MS[+d.slice(5, 7) - 1]}`, plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const line = id => D.lines.find(l => l.id === id), acct = id => (D.accounts.find(a => a.id === id) || {}).label || "Other account", sideName = o => o === "joint" ? "Joint" : "Mine", lname = id => { const l = line(id); return l ? l.name : "Not sorted yet"; };
const unsorted = l => !!l && /_unsorted$/.test(l.key || ""), detail = id => ((D.details || []).find(d => d[0] === id) || [])[1], go = (v, q) => { location.hash = v + (q ? "?" + new URLSearchParams(q) : ""); }, today = () => String(D.today).slice(0, 10);


async function refresh(){
  if (busy) return; busy = true;
  try { const d = await host().load(); D = d; all = W.purchases(D); loadedAt = Date.now(); failed = ""; }
  catch (e){ failed = e.message; }
  busy = false; render();
}
/* Show the change at once, send it, then read everything again. If it fails, the screen goes back and says so. */
async function change(fn, args, now, say, undo){
  const was = JSON.stringify(D); now(); all = W.purchases(D); render(); if (say) toast(say, undo);
  try { await host()[fn](args); await refresh(); return true; }
  catch (e){ D = JSON.parse(was); all = W.purchases(D); render(); toast("Could not save that. " + e.message); return false; }
}
function toast(text, undo){
  clearTimeout(toastT); const o = $("#toast"); if (o) o.remove();
  const close = () => { const t = $("#toast"); if (t) t.remove(); };
  document.body.append(h("div", {id: "toast", role: "status"}, undo ? h("button", {class: "btn plain", onclick: () => { close(); undo(); }}, "Undo") : null, h("span", null, text)));
  toastT = setTimeout(close, 10000);
}

/* ---------- drawer and sheet: each adds a step to the history, so the phone's Back closes it first ---------- */
let over = null;
function open(el, back){ shut(); over = {el, shade: h("div", {id: "shade", onclick: () => history.back()}), from: document.activeElement}; document.body.append(over.shade, el); document.body.style.overflow = "hidden"; if (!back) history.pushState({over: 1}, ""); const b = el.querySelector("button"); if (b) b.focus({preventScroll: true}); }
function shut(){ if (!over) return; over.el.remove(); over.shade.remove(); document.body.style.overflow = ""; if (over.from && over.from.isConnected) over.from.focus({preventScroll: true}); over = null; }
function closeThen(f){ if (!over) return f && f(); const done = () => { removeEventListener("popstate", done); if (f) setTimeout(f, 0); }; addEventListener("popstate", done); history.back(); }
addEventListener("popstate", shut); addEventListener("keydown", e => { if (e.key === "Escape" && over) history.back(); });
const X = () => h("button", {class: "ham", "aria-label": "Close", onclick: () => history.back()}, svg("M6 6l12 12M18 6L6 18"));
function svg(d, size = 26, thick = 2){ const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); for (const [k, v] of Object.entries({width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": thick, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true"})) s.setAttribute(k, v); p.setAttribute("d", d); s.append(p); return s; }

const VIEWS = [["week", "This Week"], ["check", "To Check"], ["month", "This Month"], ["all", "All Spending"]];
/* The menu all of Kostas's apps share (Kostas chose the simple list, 2 Jan 2027): one line icon per item, no headings, and the bottom rows always in view. The icons are that design's own, so the same thing looks the same in every app. */
const CAL = "M6 5.5h12a2 2 0 0 1 2 2v10.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2zM4 10h16M8 3v4M16 3v4";
const ICON = {week: CAL + "M8 15h8", month: CAL, check: "M4 7l1.7 1.7L9 5.5M4 16l1.7 1.7L9 14.5M12.5 7.5H20M12.5 16.5H20", all: "M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5", full: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6", update: "M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5", out: "M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15.5 8l4 4-4 4M19 12H10"};
const version = () => { try { return "v" + droid.version(); } catch (e) { return null; } };   // app versions before this menu can't say
function menu(){
  const n = D ? W.toCheck(D, all).length : 0, row = (tag, icon, text, side, attrs) => h(tag, {class: "it", ...attrs}, svg(ICON[icon], 24, 1.8), h("span", null, text), side ? h("em", null, side) : null);
  open(h("nav", {id: "drawer", class: "in", "aria-label": "Menu"}, h("div", {class: "dtop"}, X(), h("img", {src: "../icons/icon.svg", alt: ""}), h("span", {class: "brand"}, "Numbat")),
    h("div", {class: "dmid"}, VIEWS.map(([v, t]) => row("button", v, t, v === "check" && n ? String(n) : null, {"aria-current": route.v === v ? "page" : null, onclick: () => closeThen(() => go(v, /week|month/.test(v) && whose === "joint" && hasMine() ? {side: whose} : undefined))})), h("hr"),
      row("a", "full", "Full Numbat", null, {href: "../"})),
    h("div", {class: "dfoot"}, droid ? row("button", "update", "Check for updates", version(), {onclick: () => closeThen(() => { toast("Checking for updates…"); droid.checkForUpdates(); })}) : null,
      row("button", "out", "Sign out", null, {onclick: () => host().signOut()}))));
}

/* ---------- one purchase: what it is, which account it belongs on ---------- */
function sheet(r){
  const q = h("input", {type: "search", placeholder: "Search accounts", "aria-label": "Search accounts"}), list = h("div"), what = h("input", {type: "text", maxlength: 300, placeholder: "What was this for?", value: detail(r.id) || "", "aria-label": "Description"});
  const match = W.always(r.payee), past = match ? W.others(D, r, match) : 0; let keep = false;
  const also = h("p", {class: "quiet", hidden: true}, `${plural(past, "past purchase")} from this shop can move too. Ones you've set by hand stay.`);
  const sw = h("button", {class: "switch", role: "switch", "aria-checked": "false", onclick: () => { keep = !keep; sw.setAttribute("aria-checked", String(keep)); also.hidden = !keep || !past; }}, h("i"), h("span", null, `Always do this for ${W.shop(r.payee)}`));
  const save = async () => { const v = what.value.trim(); if (v === (detail(r.id) || "")) return; await change("detailSave", {txn: r.id, detail: v}, () => { D.details = (D.details || []).filter(d => d[0] !== r.id); if (v) D.details.push([r.id, v, "typed", true, null]); }, "Description saved"); };
  what.addEventListener("change", save);
  const pick = id => closeThen(() => move(r, id, keep ? match : null));
  const fill = () => { const s = q.value.trim().toLowerCase(), ls = D.lines.filter(l => l.dir === "out" && !l.retired && !l.transfer && !unsorted(l) && (!s || `${l.name} ${l.code || ""} ${l.grp}`.toLowerCase().includes(s))).sort((a, b) => a.name.localeCompare(b.name));
    list.replaceChildren(...[["mine", ls.filter(l => l.owner !== "joint")], ["joint", ls.filter(l => l.owner === "joint")]].filter(([, x]) => x.length).flatMap(([c, x]) => [h("div", {class: "band " + c}, c === "mine" ? "Mine" : "Joint"), ...x.map(l => h("button", {class: "row", "aria-current": l.id === r.line ? "true" : null, onclick: () => pick(l.id)}, h("span", {class: "g"}, l.name)))]));
    if (!ls.length) list.replaceChildren(h("p", {class: "quiet", style: "margin-top:12px"}, "No account with that name.")); };
  q.addEventListener("input", fill); fill();
  const l = line(r.line), lim = l && W.limits(l.rat), body = h("div", {class: "sbody"},
    h("h2", null, `${W.shop(r.payee)}, ${money2(r.spent)}`), h("p", {class: "quiet"}, `${dfmt(r.date)} · ${acct(r.acct)} · ${r.payee}`));
  if (r.pending) body.append(h("p", {style: "margin-top:12px"}, r.line ? `The bank hasn't finished this purchase. It's counted in ${lname(r.line)} for now, because that is where this shop's last one went.` : "The bank hasn't finished this purchase, and this shop is new, so it isn't counted yet."), h("p", {class: "quiet", style: "margin-top:8px"}, "You can change it once the bank posts it, usually in a day or two."));
  else {
    if (lim){ const c = W.week(D, W.weekOf(r.date).from, all).cards.find(x => x.line.id === l.id), is = c.items.find(i => i.rows.some(x => x.id === r.id)), oth = c.other.find(x => x.id === r.id);
      const meals = [...lim.items.map(i => [i.name, W.named(i.name, 1)]), ...(lim.items.some(i => /lunch/i.test(i.name)) ? [["breakfast", "Breakfast"]] : []), ["something else", "Something Else"]];
      body.append(h("h3", null, "What Was It?"), h("div", {class: "chips"}, meals.map(([k, t]) => h("button", {class: "btn", "aria-pressed": String(oth ? oth.as === k : !!is && is.name === k), onclick: () => closeThen(() => kind(r, k, t))}, t)))); }
    body.append(h("h3", null, "Description"), h("div", {style: "margin-top:8px"}, what));
    if (r.split || r.how === "split") body.append(h("p", {style: "margin-top:16px"}, "This purchase is split between accounts. ", h("a", {href: "../#transactions?q=" + encodeURIComponent(W.core(r.payee))}, "Change the split in the full Numbat")));
    else body.append(h("h3", null, "Account"), ...(match ? [sw, also] : []), h("div", {style: "margin-top:8px"}, q), list);
  }
  open(h("div", {id: "sheet", class: "in", role: "dialog", "aria-label": "Purchase"}, h("div", {class: "stop"}, X(), h("span", null, "Purchase")), body));
}
function move(r, id, match){
  const before = r.line, hand = r.how === "override", set = (l, how) => () => { const t = D.txns.find(x => x[0] === r.id); if (t){ t[5] = l; t[6] = how; } };
  const undo = match ? null : () => change("setLine", hand ? {txn: r.id, line: before} : {txn: r.id, line: null}, set(before, r.how), "Put back");
  const moved = change("setLine", {txn: r.id, line: id}, set(id, "override"), `${id === before ? "Kept in" : "Moved to"} ${lname(id)}`, undo);
  // "always" is saved as a rule on the part of the bank's text that stays the same, apart from the move itself
  return match ? moved.then(ok => ok && change("ruleSave", {txn: r.id, line: id, match}, () => {}, `${W.shop(r.payee)} will always go to ${lname(id)}`)) : moved;
}
function kind(r, k, t){
  const ids = new Set(D.txns.map(x => String(x[0]))), cur = ((D.settings || {}).meals || {}).picks || {}, picks = {...Object.fromEntries(Object.entries(cur).filter(([i]) => ids.has(i))), [r.id]: k};
  change("settingSave", {owner: D.me.side, key: "meals", value: {picks}}, () => { (D.settings = D.settings || {}).meals = {picks}; }, `Counted as ${t}`);
}
const buy = r => h("button", {class: "row", onclick: () => sheet(r)}, h("span", {class: "g"}, detail(r.id) || W.shop(r.payee), h("span", {class: "quiet"}, `${dfmt(r.date)}${detail(r.id) ? ` · ${W.shop(r.payee)}` : ""}${r.pending ? " · Pending" : ""}`)), h("span", {class: "n"}, money2(r.spent)));

/* ---------- This Week ---------- */
let opened = new Set();
/* One control for both screens: an arrow each side of the period, then whose spending, as in the full Numbat (Kostas, 2 Jan 2027). */
let whose = null;
const hasMine = () => D.lines.some(l => l.owner !== "joint"), sideNow = () => whose = hasMine() && route.q.side !== "joint" ? "mine" : "joint";
function picker(unit, label, step, last, side, to){
  return h("div", {class: "wide pick"}, h("div", {class: "nav"}, h("button", {"aria-label": unit + " before", onclick: () => step(-1)}, h("span", null, "‹")), h("h1", {"aria-live": "polite"}, label), h("button", {"aria-label": unit + " after", disabled: last, onclick: () => step(1)}, h("span", null, "›"))),
    hasMine() ? h("div", {class: "sides", role: "group", "aria-label": "Whose spending"}, [["mine", "Mine"], ["joint", "Joint"]].map(([k, t]) => h("button", {"aria-pressed": String(side === k), onclick: () => { if (k !== side) to(k); }}, h("span", null, t)))) : null);
}
const weekName = (from, cur) => { const to = W.addD(from, 6); return from === cur ? "This Week" : from === W.addD(cur, -7) ? "Last Week" : `${from.slice(0, 7) === to.slice(0, 7) ? +from.slice(8) : dshort(from)} to ${dshort(to)}${to.slice(0, 4) === cur.slice(0, 4) || to > W.addD(cur, -180) ? "" : " " + to.slice(0, 4)}`; };
function week(){
  const t = today(), cur = W.weekOf(t).from, side = sideNow(), owner = side === "mine" ? D.me.side : "joint", from = /^\d{4}-\d\d-\d\d$/.test(route.q.w || "") ? W.weekOf(route.q.w).from : cur, K = W.sided(D, W.week(D, from, all), side), now = from === cur, out = [], n = W.toCheck(D, all).length, to = (w, s) => go("week", {...(w === cur ? {} : {w}), ...(s === "joint" ? {side: s} : {})});
  out.push(picker("Week", weekName(from, cur), d => to(W.addD(from, d * 7), side), from >= cur, side, k => to(from, k)));
  if (n && now) out.push(h("div", {class: "card wide"}, h("p", null, `${plural(n, "purchase")} to check`), h("div", {class: "acts"}, h("button", {class: "btn primary", onclick: () => go("check")}, "Check now"))));
  const cards = K.cards.sort((a, b) => { const on = c => now && t >= c.from && t <= c.to ? 0 : 1; return on(a) - on(b) || (a.from < b.from ? -1 : 1); });
  for (const c of cards){
    const lead = c.items.find(i => i.left < 0) || c.items[0], done = !now || t > c.to, head = lead.left < 0 ? `${-lead.left} ${W.named(lead.name, -lead.left)} Over` : done ? "Within the Limits" : lead.left ? `${lead.left} ${W.named(lead.name, lead.left)} Left` : `No ${W.named(lead.name, 2)} Left`;
    const none = K.none.filter(g => g.lines.includes(c.line.id));
    out.push(h("section", {class: "card"}, h("p", {class: "quiet"}, c.line.name), h("h2", null, head), h("div", {class: "rows"}, c.items.map(i => {
      const id = c.line.id + i.name, on = opened.has(id);
      return [h("button", {class: "row", "aria-expanded": String(on), onclick: () => { on ? opened.delete(id) : opened.add(id); render(); }}, h("span", {class: "g"}, W.named(i.name, i.n === 1 && i.used < 2 ? 1 : 2), h("span", {class: "pips", "aria-hidden": "true"}, Array.from({length: Math.max(i.n, i.used)}, (_, k) => h("i", {class: "pip" + (k >= i.n ? " over" : k < i.used ? " on" : "")})))),
        h("span", {class: "n"}, i.left < 0 ? h("span", {class: "bad"}, `${-i.left} over`) : i.left ? `${i.left} left` : "None left", h("span", {class: "quiet", style: "display:block"}, `${i.used} of ${i.n}`))), on ? i.rows.length ? i.rows.map(buy) : h("p", {class: "quiet", style: "padding:8px 0"}, "Nothing bought yet.") : null]; }),
      c.other.map(buy), none.map(g => h("div", {class: "row"}, h("span", {class: "g"}, g.name), h("span", {class: "n" + (g.n ? " bad" : "")}, g.n ? plural(g.n, "time") : "None")))),
      h("p", {class: "quiet", style: "margin-top:8px"}, `${money(c.spent)} of ${money(c.total)}. Sorted by price; open one to correct it.`)));
  }
  const shown = new Set(cards.map(c => c.line.id)), rest = K.none.filter(g => !g.lines.some(l => shown.has(l)));
  const wk = W.weekly(D, from, all).filter(x => x.line.owner === owner);
  if (wk.length) out.push(h("section", {class: "card"}, h("h2", null, cards.length ? "Other Weekly Spending" : "Weekly Spending"), h("table", null, h("thead", null, h("tr", null, h("th", null, "Account"), h("th", {class: "num"}, "Spent"), h("th", {class: "num"}, "Left"))), h("tbody", null, wk.map(x => h("tr", null, h("td", null, h("button", {onclick: () => go("line", {id: x.line.id})}, x.line.name)), h("td", {class: "num"}, money(x.spent)), h("td", {class: "num"}, Math.round(x.left) < 0 ? h("span", {class: "bad"}, `${money(-x.left)} over`) : money(x.left)))))), h("p", {class: "quiet", style: "margin-top:8px"}, "A week's share of the monthly forecast.")));
  if (rest.length) out.push(h("section", {class: "card"}, h("h2", null, "My Goals"), h("div", {class: "rows"}, rest.map(g => h("div", {class: "row"}, h("span", {class: "g"}, g.name), h("span", {class: "n" + (g.n ? " bad" : "")}, g.n ? `${plural(g.n, "time")}, ${money(g.spent)}` : "None"))))));
  const un = K.inWeek.filter(r => r.pending && !r.line); if (un.length) out.push(h("section", {class: "card"}, h("h2", null, "Not Counted Yet"), h("p", {class: "quiet"}, "New shops the bank hasn't finished with."), h("div", {class: "rows"}, un.map(buy))));
  if (!cards.length && !wk.length && !rest.length && !un.length) out.push(h("div", {class: "card wide"}, h("p", null, `No ${side === "joint" ? "joint " : ""}accounts are tracked by the week yet.`)));
  return out;
}

/* ---------- To Check ---------- */
function check(){
  const list = W.toCheck(D, all); if (!list.length) return [h("div", {class: "card wide"}, h("h1", null, "Nothing to Check"), h("p", null, "Every purchase from the last 45 days is on an account."))];
  return [h("h1", {class: "wide"}, `${plural(list.length, "Purchase")} to Check`), ...list.slice(0, limit).map(r => h("section", {class: "card"}, h("p", {class: "quiet"}, `${dfmt(r.date)} · ${acct(r.acct)}`), h("h2", null, `${W.shop(r.payee)}, ${money2(r.spent)}`), detail(r.id) ? h("p", null, detail(r.id)) : null, h("p", null, r.why),
    h("div", {class: "acts"}, r.suggest ? h("button", {class: "btn primary", onclick: () => move(r, r.suggest)}, `${r.line === r.suggest ? "Keep in" : "Move to"} ${lname(r.suggest)}`) : null, h("button", {class: "btn" + (r.suggest ? "" : " primary"), onclick: () => sheet(r)}, r.suggest ? "Change" : "Choose an account"))))];
}

/* ---------- This Month ---------- */
function month(){
  const side = sideNow(), cur = today().slice(0, 7), m = /^\d{4}-\d\d$/.test(route.q.m || "") ? route.q.m : cur, M = W.month(D, side, m, all), openG = new Set((route.q.open || "").split("|").filter(Boolean)), y = +m.slice(0, 4), mo = +m.slice(5), dim = new Date(y, mo, 0).getDate();
  const q = o => ({side, m, ...(openG.size ? {open: [...openG].join("|")} : {}), ...o}), to = k => { const t = y * 12 + mo - 1 + k; go("month", q({m: `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, "0")}`})); };
  const any = M.groups.some(g => openG.has(g.name)), toggle = g => { const s = new Set(openG); s.has(g) ? s.delete(g) : s.add(g); history.replaceState(history.state, "", "#month?" + new URLSearchParams(q({open: [...s].join("|")}))); parse(); render(); };
  const cells = x => [h("td", {class: "num"}, money(x.spent)), h("td", {class: "num"}, money(x.fc)), h("td", {class: "num"}, Math.round(x.left) < 0 ? h("span", {class: "bad"}, `${money(-x.left)} over`) : money(x.left))];
  const back = (+cur.slice(0, 4) - y) * 12 + +cur.slice(5) - mo;
  return [picker("Month", back === 0 ? "This Month" : back === 1 ? "Last Month" : `${MS[mo - 1]} ${y}`, to, back <= 0, side, k => go("month", {side: k, m})),
    h("section", {class: "card wide"}, h("h2", null, Math.round(M.left) < 0 ? `${money(-M.left)} Over the Forecast` : `${money(M.left)} Left of ${money(M.fc)}`), h("p", {class: "quiet"}, m === cur ? `${money(M.spent)} spent by day ${+today().slice(8)} of ${dim}` : `${money(M.spent)} spent`), h("div", {class: "bar" + (M.left < 0 ? " over" : ""), "aria-hidden": "true"}, h("i", {style: `width:${M.fc ? Math.min(100, Math.max(0, M.spent / M.fc * 100)) : M.spent ? 100 : 0}%`})),
      M.groups.length ? h("table", null, h("thead", null, h("tr", null, h("th", null, "Account"), h("th", {class: "num"}, "Spent"), h("th", {class: "num"}, "Forecast"), h("th", {class: "num"}, "Left"))), h("tbody", null, M.groups.map(g => { const on = openG.has(g.name); return [h("tr", {class: any ? "lvl" : null}, h("td", null, h("button", {"aria-expanded": String(on), onclick: () => toggle(g.name)}, h("span", {class: "arr", "aria-hidden": "true"}, on ? "▾" : "▸"), g.name)), cells(g)), ...(on ? g.lines.map(x => h("tr", {class: "item"}, h("td", null, h("button", {onclick: () => go("line", {id: x.line.id, m})}, x.line.name)), cells(x))) : [])]; }),
        h("tr", {class: "sum"}, h("td", null, "Total"), cells(M)))) : h("p", {style: "margin-top:10px"}, "Nothing spent or forecast this month."))];
}

/* ---------- One account ---------- */
function ratHtml(t){ const out = h("div", {class: "rat"}); let ul = null; const rich = s => s.split("**").map((x, i) => i % 2 ? h("b", null, x) : x);
  for (const ln of String(t).split("\n")){ const m = /^(\s*)[-*•]\s+(.*)/.exec(ln); if (m){ if (!ul) out.append(ul = h("ul")); ul.append(h("li", m[1].length > 1 ? {style: "margin-left:40px"} : null, rich(m[2]))); } else { ul = null; if (ln.trim()) out.append(h("p", null, rich(ln))); } } return out; }
function account(){
  const l = route.q.code ? D.lines.find(x => (x.code || "").toUpperCase() === route.q.code.toUpperCase()) : line(+route.q.id); if (!l) return [h("div", {class: "card wide"}, h("h1", null, "That Account Isn't Here"), h("p", null, "Pick one from This Month."))];
  const m = /^\d{4}-\d\d$/.test(route.q.m || "") ? route.q.m : today().slice(0, 7), side = l.owner === "joint" ? "joint" : "mine", year = m.slice(0, 4), one = k => { for (const g of W.month(D, side, k, all).groups) for (const x of g.lines) if (x.line.id === l.id) return x; return {spent: 0, fc: 0, left: 0}; };
  const x = one(m), ytd = Array.from({length: +m.slice(5)}, (_, i) => one(`${year}-${String(i + 1).padStart(2, "0")}`)).reduce((s, v) => ({spent: s.spent + v.spent, fc: s.fc + v.fc}), {spent: 0, fc: 0}), rows = all.filter(r => r.line === l.id);
  return [h("section", {class: "card"}, h("p", {class: "quiet"}, `${l.name} · ${sideName(l.owner)} · ${MS[+m.slice(5) - 1]} ${year}`), h("h1", null, Math.round(x.left) < 0 ? `${money(-x.left)} Over` : `${money(x.left)} Left of ${money(x.fc)}`), h("p", null, `${money(x.spent)} spent this month. Since January, ${money(ytd.spent)} of ${money(ytd.fc)}.`), l.rat ? [h("h3", {style: "margin-top:16px"}, "Rationale"), ratHtml(l.rat)] : null),
    h("section", {class: "card"}, h("h2", null, "Purchases"), rows.length ? h("div", {class: "rows"}, rows.slice(0, limit).map(buy)) : h("p", null, "Nothing on this account yet."), rows.length > limit ? h("button", {class: "btn", onclick: () => { limit += 100; render(); }}, "Show more") : null)];
}

/* ---------- All Spending ---------- */
let term = "";
function everything(){
  const list = h("div", {class: "rows"}), more = h("button", {class: "btn", onclick: () => { limit += 100; fill(); }}, "Show more"), s = h("input", {type: "search", value: term, placeholder: "Search shop, account or amount", "aria-label": "Search spending"});
  const fill = () => { const t = term.trim().toLowerCase().replace(/^\$/, ""), f = all.filter(r => !t || `${r.payee} ${W.shop(r.payee)} ${detail(r.id) || ""} ${lname(r.line)} ${nf2.format(r.spent)} ${r.spent}`.toLowerCase().includes(t));
    list.replaceChildren(...f.slice(0, limit).map(r => { const b = buy(r); b.querySelector(".quiet").textContent += ` · ${r.line ? lname(r.line) : "Not counted yet"}`; return b; })); if (!f.length) list.append(h("p", null, "Nothing found.")); more.hidden = f.length <= limit; };
  s.addEventListener("input", () => { term = s.value; limit = 60; fill(); }); fill();
  return [h("h1", {class: "wide"}, "All Spending"), h("section", {class: "card wide"}, s, list, more)];
}

// "account" with a code (M205) is the address other apps link to; it is the same screen as "line" with an id
function parse(){ let [v, q] = location.hash.slice(1).split("?"); if (v === "account") v = "line"; route = {v: ["week", "check", "month", "all", "line"].includes(v) ? v : "week", q: Object.fromEntries(new URLSearchParams(q || ""))}; if (route.v === "all" && route.q.q != null) term = route.q.q; }
function render(){
  const m = $("#main"); if (!D){ m.replaceChildren(h("div", {class: "card wide" + (failed ? " err" : "")}, h("p", null, failed || "Loading your spending…"), failed ? h("div", {class: "acts"}, h("button", {class: "btn primary", onclick: () => { failed = ""; render(); refresh(); }}, "Try again"), h("button", {class: "btn", onclick: () => host().signOut()}, "Sign out")) : null)); return; }
  const typing = document.activeElement && m.contains(document.activeElement) && document.activeElement.type === "search" && route.v === "all"; if (typing) return;
  $("#where").textContent = ({line: "Account", week: "By Week", month: "By Month"})[route.v] || VIEWS.find(x => x[0] === route.v)[1];
  const top = [], age = (Date.now() - Date.parse(D.synced)) / 36e5; if (failed) top.push(h("div", {class: "card wide err", role: "alert"}, h("p", null, failed + " Showing what was loaded earlier."), h("div", {class: "acts"}, h("button", {class: "btn", onclick: refresh}, "Try again")))); else if (age > 48) top.push(h("div", {class: "card wide err"}, h("p", null, `The bank feed last came in ${Math.floor(age / 24)} days ago, so newer purchases are missing.`)));
  m.replaceChildren(...top, ...({week, check, month, all: everything, line: account}[route.v])().flat().filter(Boolean), h("p", {class: "quiet wide"}, `Bank feed as at ${new Date(D.synced).toLocaleString("en-AU", {weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit"})}`));
}
let prev = "";
addEventListener("hashchange", () => { parse(); limit = 60; if (D) render(); if (prev !== route.v) scrollTo(0, 0); prev = route.v; });
document.addEventListener("visibilitychange", () => { if (!document.hidden && D && Date.now() - loadedAt > 60e3) refresh(); });
addEventListener("online", () => { if (D || failed) refresh(); });
/* A swipe in from the left edge opens the menu. */
let sx = null; addEventListener("touchstart", e => { sx = !over && e.touches[0].clientX < 32 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, {passive: true}); addEventListener("touchend", e => { if (sx && e.changedTouches[0].clientX - sx[0] > 60 && Math.abs(e.changedTouches[0].clientY - sx[1]) < 50) menu(); sx = null; }, {passive: true});
window.numbatUpdate = st => { const t = {newer: "A newer version is ready.", current: "You have the latest version.", error: "Could not check for updates. Try again later."}[st]; if (t) toast(t); };
$("#menu").addEventListener("click", menu);
window.NumbatPhone = {start(){ parse(); prev = route.v; render(); refresh(); }};
})();
