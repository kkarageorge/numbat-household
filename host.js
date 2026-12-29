/* Numbat household: sign-in and the link to the database. The page only ever calls the hh_ database functions,
   which work out from the sign-in who is asking and send back only what that person may see. */
(function () {
"use strict";
const SB_URL = "https://kigbyxxmhxxfdqqacrfc.supabase.co";
const SB_KEY = "sb_publishable_-AiJurIhfKaOyud5vWL25Q_IIr8JYL4";   // publishable key: safe in a page
const HOME = location.origin + location.pathname;
const TEST = new URLSearchParams(location.search).get("test") === "1";
let sb = null, session = null, steps = [];

const wait = ms => new Promise(r => setTimeout(r, ms));
function friendly(e){
  const m = (e && (e.hint || e.message)) || String(e);
  if (/not_allowed/.test(m) || (e && e.code === "42501")) return "This account can't do that.";
  if (/Failed to fetch|NetworkError|network/i.test(m)) return "No connection. Check the internet and try again.";
  return m;
}
/* Call a database function. A sign-in that ran out while the app was closed is refreshed and the call retried,
   waiting a little longer each time (Platypus lesson, 15 Dec 2026). */
async function rpc(fn, args){
  try { await sb.auth.getSession(); } catch (e) {}
  let last;
  for (let t = 0; t < 4; t++){
    const {data, error} = await sb.rpc(fn, args || {});
    if (!error) return data;
    last = error;
    if (error.code === "42501" || /not_allowed|not_found|save_mismatch|bad kind|bad_split/.test(error.message || "")) break;
    try { if (t === 0) await sb.auth.refreshSession(); } catch (e) {}
    await wait(500 * (t + 1) * (t + 1));
  }
  const err = new Error(friendly(last)); err.raw = last; throw err;
}
/* Test mode: changes are run through the real functions inside a transaction that is always undone,
   and the page shows what the answer would have been. Nothing is kept. */
const api = {
  test: TEST,
  async load(){ return TEST && steps.length ? rpc("hh_test", {steps, want: "load"}) : rpc("hh_load"); },
  async write(op, fn, args){
    if (TEST){ const next = steps.concat([{op, args}]); const d = await rpc("hh_test", {steps: next, want: "load"}); steps = next; return {ok: true, data: d}; }
    await rpc(fn, fn === "hh_mark_reviewed" ? {p_line: args.line} : fn === "hh_plan_delete" ? {p_id: args.id} : {p: args});
    return {ok: true};
  },
  save: a => api.write("save", "hh_save", a),
  review: a => api.write("review", "hh_mark_reviewed", a),
  check: a => api.write("check", "hh_check_save", a),
  setLine: a => api.write("setLine", "hh_set_line", a),
  splitSave: a => api.write("splitSave", "hh_split_save", a),
  detailSave: a => api.write("detailSave", "hh_detail_save", a),
  lineSave: a => api.write("lineSave", "hh_line_save", a),
  planSave: a => api.write("planSave", "hh_plan_save", a),
  planDelete: a => api.write("planDelete", "hh_plan_delete", a),
  settingSave: a => api.write("settingSave", "hh_setting_save", a),
  email: () => session && session.user && session.user.email,
  /* true when a newer release has just been found; no answer (offline, no service worker) counts as no */
  async newVersion(){ try { const r = await navigator.serviceWorker.getRegistration(); if (!r) return false; await r.update(); return !!(r.installing || r.waiting); } catch (e){ return false; } },
  async signOut(){ await sb.auth.signOut(); location.replace(HOME + (TEST ? "?test=1" : "")); },
};
window.NumbatHost = api;

function el(tag, attrs, text){ const e = document.createElement(tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
function gate(errText){
  if (document.getElementById("gate")) return;
  document.getElementById("app").hidden = true;
  const g = el("div", {id: "gate"}), b = el("div", {class: "gate-box"});
  const logo = el("img", {src: "icons/icon.svg", alt: "", width: "56", height: "56"});
  const em = el("input", {type: "email", placeholder: "Your email", autocomplete: "email", "aria-label": "Your email"});
  const go = el("button", {type: "button", class: "btn primary"}, "Email me a sign-in link");
  const msg = el("p", {class: "msg" + (errText ? " err" : ""), role: "status"}, errText || "");
  b.append(logo, el("h1", null, "Numbat"), el("p", null, "Our cash flow. Sign in with your own email."), em, go, msg);
  g.append(b); document.body.appendChild(g);
  go.addEventListener("click", async () => {
    const v = (em.value || "").trim();
    if (!/.+@.+\..+/.test(v)){ msg.className = "msg err"; msg.textContent = "Type your email first."; return; }
    go.disabled = true; msg.className = "msg"; msg.textContent = "Sending…";
    const {error} = await sb.auth.signInWithOtp({email: v, options: {emailRedirectTo: HOME + (TEST ? "?test=1" : ""), shouldCreateUser: false}});
    go.disabled = false;
    if (error){ msg.className = "msg err"; msg.textContent = /signup|not allowed|not found/i.test(error.message) ? "That email has no access to Numbat yet." : "Could not send the link: " + error.message; }
    else msg.textContent = "Check your email and open the link on this device.";
  });
  em.addEventListener("keydown", e => { if (e.key === "Enter") go.click(); });
}
let started = false;
function boot(){
  if (!window.supabase || !window.supabase.createClient){
    document.body.insertAdjacentHTML("afterbegin", "<p class='msg err' style='padding:16px'>Could not load the sign-in library. Check the internet connection and refresh.</p>"); return;
  }
  // Own storage key: every kkarageorge.github.io site shares one browser origin, and Platypus signs in to the same project.
  sb = window.supabase.createClient(SB_URL, SB_KEY, {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce", storageKey: "numbat-household-auth"}});
  const qs = new URLSearchParams(location.search), hs = new URLSearchParams(location.hash.replace(/^#/, ""));
  const urlErr = qs.get("error_description") || hs.get("error_description");
  sb.auth.onAuthStateChange((ev, s) => {
    session = s;
    if (s){
      const g = document.getElementById("gate"); if (g) g.remove();
      if (location.search.includes("code=")) history.replaceState(null, "", HOME + (TEST ? "?test=1" : "") + location.hash);
      document.getElementById("app").hidden = false;
      if (!started){ started = true; setTimeout(() => window.NumbatApp && window.NumbatApp.start(), 0); }
    } else if (ev === "SIGNED_OUT" || ev === "INITIAL_SESSION") gate(urlErr ? "Sign-in failed: " + urlErr : "");
  });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
