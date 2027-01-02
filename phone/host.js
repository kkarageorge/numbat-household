/* Numbat for Android: sign-in and the link to the database. Same database functions and same saved sign-in as the full site
   (../host.js); they work out who is asking and send back only what that person may see. */
(function () {
"use strict";
const SB_URL = "https://kigbyxxmhxxfdqqacrfc.supabase.co";
const SB_KEY = "sb_publishable_-AiJurIhfKaOyud5vWL25Q_IIr8JYL4";   // publishable key: safe in a page
// Sign-in comes back to the site's own address, which is the one the sign-in service already accepts. The Android app then opens this page with it.
const BACK = location.origin + location.pathname.replace(/phone\/(index\.html)?$/, "");
let sb = null, session = null, started = false;
const wait = ms => new Promise(r => setTimeout(r, ms));
function friendly(e){
  const m = (e && (e.hint || e.message)) || String(e);
  if (/no access to Numbat/i.test(m)) return m;
  if (/not_allowed/.test(m) || (e && e.code === "42501")) return "This account can't do that.";
  if (/Failed to fetch|NetworkError|network/i.test(m)) return "No connection. Check the internet and try again.";
  return m;
}
async function rpc(fn, args){
  try { await sb.auth.getSession(); } catch (e) {}   // refreshes a sign-in that ran out while the app was closed
  let last;
  for (let t = 0; t < 4; t++){
    const {data, error} = await sb.rpc(fn, args || {});
    if (!error) return data;
    last = error;
    if (error.code === "42501" || /not_allowed|not_found|bad_/.test(error.message || "")) break;
    try { if (t === 0) await sb.auth.refreshSession(); } catch (e) {}
    await wait(500 * (t + 1) * (t + 1));
  }
  const err = new Error(friendly(last)); err.raw = last; throw err;
}
window.NumbatHost = {
  load: () => rpc("hh_load"),
  setLine: p => rpc("hh_set_line", {p}), ruleSave: p => rpc("hh_rule_save", {p}), detailSave: p => rpc("hh_detail_save", {p}), settingSave: p => rpc("hh_setting_save", {p}),
  email: () => session && session.user && session.user.email,
  async signOut(){ await sb.auth.signOut(); location.replace(location.pathname); },
};
const el = (tag, attrs, text) => { const e = document.createElement(tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
function gate(errText){
  if (document.getElementById("gate")) return;
  document.getElementById("app").hidden = true;
  const g = el("div", {id: "gate"}), msg = el("p", {class: "quiet" + (errText ? " bad" : ""), role: "status"}, errText || ""), ms = el("button", {type: "button", class: "btn primary"}, "Sign in with Microsoft");
  g.append(el("img", {src: "../icons/icon.svg", alt: "", width: "56", height: "56"}), el("h1", null, "Numbat"), el("p", null, "Sign in with your Microsoft work account."), ms, msg);
  document.body.append(g);
  ms.addEventListener("click", async () => {
    ms.disabled = true; msg.className = "quiet"; msg.textContent = "Opening Microsoft sign-in…"; try { sessionStorage.numbatGo = location.hash; } catch (e) {}   // come back to the screen a link asked for
    const {error} = await sb.auth.signInWithOAuth({provider: "azure", options: {scopes: "openid email profile", redirectTo: BACK, queryParams: {prompt: "select_account"}}});
    if (error){ ms.disabled = false; msg.className = "quiet bad"; msg.textContent = "Could not open the sign-in: " + error.message; }
  });
}
function boot(){
  if (!window.supabase || !window.supabase.createClient){ document.body.textContent = "Could not load the sign-in library. Check the internet connection and open Numbat again."; return; }
  sb = window.supabase.createClient(SB_URL, SB_KEY, {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce", storageKey: "numbat-household-auth"}});
  const err = new URLSearchParams(location.search).get("error_description");
  sb.auth.onAuthStateChange((ev, s) => {
    session = s;
    if (s){
      const g = document.getElementById("gate"); if (g) g.remove();
      let to = location.hash; try { to = to || sessionStorage.numbatGo || ""; delete sessionStorage.numbatGo; } catch (e) {}
      if (location.search || to !== location.hash) history.replaceState(null, "", location.pathname + to);
      document.getElementById("app").hidden = false;
      if (!started){ started = true; setTimeout(() => window.NumbatPhone.start(), 0); }
    } else if (ev === "SIGNED_OUT" || ev === "INITIAL_SESSION") gate(err ? "Sign-in failed: " + err : "");
  });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
