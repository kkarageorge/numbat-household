/* Stand-in for the Supabase library in browser tests: signed in, and every database call answers with made-up data. */
(function(){
  const WHO = (new URLSearchParams(location.search).get("who")) || "kk";
  const today = new Date(); const ymd = d => d.toISOString().slice(0, 10);
  const mAdd = (m, n) => { const [y, mo] = m.split("-").map(Number); const t = y * 12 + mo - 1 + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, "0")}`; };
  const cur = ymd(today).slice(0, 7);
  const lines = [
    [1,"joint","in","Pay","Salary A",true,"j_pay_a"],[2,"joint","in","Pay","Business income",true,"j_pay_biz"],
    [3,"joint","out","Home","Mortgage repayments",true,"j_mortgage"],[4,"joint","out","Home","Groceries",true,null],
    [5,"joint","out","Home","Council rates",true,null],[6,"joint","out","Car","Car insurance",true,null],
    [7,"joint","out","Allowances","Paid to B",true,"j_allow_b"],[8,"joint","out","Allowances","A allowance",true,"j_allow_a"],
    [9,"joint","out","Loan","Mortgage interest",false,"j_mort_int"],[10,"joint","out","Other","Not sorted yet",true,"j_unsorted"],
    [11,"joint","out","Fun","Eating out with a very long line name that goes on",true,null],
    [21,"kk","in","Transfers","From joint",true,"k_from_joint"],[24,"kk","in","Income","Salary A, my share",true,"k_share"],[22,"kk","out","Fun","Hobby shop",true,null],[23,"kk","out","Other","Not sorted yet",true,"k_unsorted"]
  ].filter(l => WHO === "kk" || l[1] === "joint").map(([id, owner, dir, grp, name, inCash, key]) => ({id, code: (owner === "joint" ? "J" : "M") + (100 + id * 5), owner, dir, grp, name, transfer: [7, 8, 21, 24].includes(id), counts: id === 24, twin: WHO !== "kk" ? null : id === 8 ? 21 : id === 21 || id === 24 ? 8 : null, essential: false, inCash, key, retired: false, rat: id === 4 ? "- Average of the last year\n  - higher at Christmas\n**Check in March**" : null, checks: id === 4 ? {actuals: {on: true, at: "2026-12-01T00:00:00Z", by: "Test", stale: false}, forecast: {on: true, at: "2026-12-01T00:00:00Z", by: "Test", stale: true}} : null}));
  const amt = {1: 10000, 2: 9000, 3: 3200, 4: 1400, 7: 3000, 8: 3000, 9: 1900, 11: 400, 21: 3000, 22: 150, 24: 500};
  const DETAILS = tx => { if (WHO !== "kk") return []; const c = tx.filter(t => t[5] === 4 && t[6] === "rule");   // made up
    return [[c[0][0], "Two blue teapots and a kettle (order TEST-1)", "gmail", true, "https://mail.example.com/1"], [c[1][0], "Garden hose", "outlook", false, null], [c[2][0], "Bad link", "gmail", true, "javascript:alert(1)"]]; };
  const budget = [], actuals = [], txns = [];
  for (let m = mAdd(cur, -24); m <= mAdd(cur, 18); m = mAdd(m, 1)){
    for (const l of lines){
      let a = amt[l.id] || 0, kind = "decided";
      if (l.id === 5){ kind = ["09","11","01","03"].includes(m.slice(5)) ? "known" : "off"; a = kind === "known" ? 450 : 0; }
      if (l.id === 6){ kind = m.endsWith("-12") ? "known" : "off"; a = kind === "known" ? 2400 : 0; }
      if (m >= mAdd(cur, -6)) budget.push([l.id, m + "-01", a, kind, null, "Set up"]);
      if (m <= cur && a && l.id !== 10 && l.id !== 23){ const f = m === cur ? 0.4 : (0.9 + ((l.id * 7 + +m.slice(5)) % 20) / 100); actuals.push([l.id, m + "-01", Math.round(a * f), 3]); }
    }
  }
  let tid = 1;
  for (let d = 0; d < 120; d++){
    const dt = new Date(today - d * 864e5), ds = ymd(dt);
    txns.push([tid++, ds, -(20 + (d * 37) % 180), ["WOOLWORTHS", "COLES", "CAFE", "PETROL", "PHARMACY"][d % 5] + " TEST " + d, 101, d % 9 === 0 ? 10 : 4, d % 9 === 0 ? "unsorted" : "rule", false]);
    if (WHO === "kk" && d % 6 === 0) txns.push([tid++, ds, -45, "HOBBY SHOP " + d, 201, 22, "rule", false]);
    if (d % 30 === 3) txns.push([tid++, ds, -3000, "ONLINE TRANSFER", 101, WHO === "kk" ? 21 : 8, "pair", true]);
  }
  if (WHO === "kk") txns.push([-7001, ymd(new Date(today - 10 * 864e5)), 480, "Pay of $10,000, less $9,520 passed on", 201, 24, "share", false]);
  for (let k = 0; k < 8; k++) txns.push([tid++, ymd(new Date(today - (2 + k * 7) * 864e5)), k ? -700 : -750, "LOAN PAYMENT", 101, 3, "rule", false]);   // weekly, just gone up
  // made-up subscriptions: one monthly with a price rise, one that stopped two months ago
  for (let k = 0; k < 12; k++){
    txns.push([tid++, ymd(new Date(today - (5 + k * 30.4) * 864e5)), k === 0 ? -22.99 : -18.99, "STREAMFLIX.COM MELBOURNE", 102, 11, "rule", false]);
    if (k >= 2) txns.push([tid++, ymd(new Date(today - (10 + k * 30.4) * 864e5)), -9.5, "CLOUDBOX STORAGE", 102, 10, "unsorted", false]);
  }
  // a made-up split purchase: $60 joint and $40 private. The second person gets only the joint part, without the total.
  const sp = {total: -100, parts: [[4, -60], [22, -40]]}, sd = ymd(today);
  txns.unshift([8001, sd, -60, "SPLIT SHOP", 102, 4, "split", false, WHO === "kk" ? sp : null]);
  if (WHO === "kk") txns.unshift([8001, sd, -40, "SPLIT SHOP", 102, 22, "split", false, sp]);
  // the loan: money parked there, and weekly payments either side of the last interest charge (one of them not for the repayment)
  for (const [d, a, t, l] of [[60, 4000, "PARKED MONEY", 99], [12, 700, "REGULAR PAYMENT", 99], [9, -2000, "INTEREST", 9], [7, 700, "REGULAR PAYMENT", 99], [3, 700, "REGULAR PAYMENT", 99], [2, 500, "EXTRA", 99]]) txns.push([tid++, ymd(new Date(today - d * 864e5)), a, t, 103, l === 99 ? null : l, "loan", l === 99]);
  const accounts = [{id: 101, label: "Joint everyday", owner: "joint", role: "cash", bal: 8200, balDate: ymd(today)}, {id: 102, label: "Joint card", owner: "joint", role: "card", bal: -1200, balDate: ymd(today)},
    {id: 103, label: "Home loan", owner: "joint", role: "loan", bal: -400000, balDate: ymd(today)}].concat(WHO === "kk" ? [{id: 201, label: "My everyday", owner: "kk", role: "cash", bal: 2500, balDate: ymd(today)}] : []);
  let plans = [{id: "p1", owner: "joint", name: "New fence", m: mAdd(cur, 3) + "-01", amount: 6000, on: true, note: ""}];
  const settings = {...(WHO === "kk" ? {super: {fy: +cur.slice(0, 4) + (+cur.slice(5) > 6 ? 1 : 0), cap: 30000, balance: 111000, balanceAt: mAdd(cur, -4) + "-28", gross: 160000, deductions: 0, employer: 20000,
    carry: [[+cur.slice(0, 4) + (+cur.slice(5) > 6 ? 1 : 0) - 5, 8000], [+cur.slice(0, 4) + (+cur.slice(5) > 6 ? 1 : 0) - 2, 4000]], planned: 0, ret: 7, years: 20, source: "Made up.", todo: [{t: "Ask about the made-up fund"}]}, goals: {list: [{name: "No hobby shop", line: 22, from: cur + "-01"}, {name: "Hobby shop limit", line: 22, limit: 1800, from: cur.slice(0, 4) + "-01-01"}, {name: "No teapots", match: "teapot", note: "Counts teapots from the made-up shop only, so others will not show here.", from: mAdd(cur, 1) + "-01"}]}} : {}), ordermine: {out: ["Not used", "Other"]}, allowance: {taxHold: 2750, jointSavings: 0, payKeys: ["j_pay_a", "j_pay_biz"], skipKeys: ["j_allow_a", "j_allow_b", "j_unsorted"], showOn: ["j_allow_a", "j_allow_b"]}, mortgage: {rate: 6, limit: 450000, term: 280, paceMonthly: 3800, redraw: {held: "parked", paid: "regular payment", amt: 30000, bal: 400500, at: ymd(new Date(today - 40 * 864e5)), floor: 20000}},
    longterm: {personal: 3000, share: 60, lump: 0, expenses: 10000, wbMortgage: 3200, wbSchool: 1000, oneoff: 0, bStart: 2029, split: "best", bShare: 50, carYear: 2029, carCost: 50000,
      aTakeHome: 10000, biz: 9000, top: 600, fixedJoint: 3200, holdUntil: "2027-07", hecs: 30000, hecsNew: 12000, hecsFrom: 2027, bLoad: 0,
      bGross: [90000, 100000, 110000, 125000, 135000, 145000, 150000, 185000, 195000, 340000], stages: ["Stage 1","Stage 2","Stage 3","Stage 4","Stage 5","Stage 6","Stage 7","Stage 8","Stage 9","Top"],
      child: "Kid", school: {now: 12000, switchYear: 2031, primary: 25000, secondary: 35000, year0: 2027, end: 2038}, people: {a: "Alex", b: "Bea"}, bizName: "Business",
      plan: [[2027, 410000], [2030, 370000], [2034, 120000], [2036, 0]], _by: "Set up", _at: ymd(today)}};
  settings.strategy = {title: "Long-Term Strategy", lead: "A made-up plan in three steps.", until: 2038, lt: {share: 100, oneoff: 5000, homeWorth: 800000, bizSchool: 2027, bizSchoolTo: 2027},
    phases: [{from: 2027, to: 2028, name: "Hold steady", text: "Made-up words."}, {from: 2029, to: 2033, name: "Clear the loan", text: "Made-up words."}, {from: 2034, to: 2038, name: "Choose what is next", text: "Made-up words."}],
    routesText: "Made-up routes.", routes: [{name: "Loan first", plan: true}, {name: "Split it", patch: {share: 50}}, {name: "Dearer home in 2031", patch: {move: {year: 2031, price: 1200000, worth: 800000, costs: 80000}}}],
    risksText: "Made-up risks.", risks: [{name: "Business pay stops in 2028", patch: {bizEnd: 2028}}, {name: "Bea starts a year later", patch: {bStart: 2030}}, {name: "An extra child in 2031", patch: {kid: {born: 2031}}}], dates: [["Feb 2027", "A made-up decision."], ["2031", "Another one."]], basis: ["Made-up figures."]};
  const history = [{l: 4, at: "2026-12-01T03:00:00Z", by: "Test", action: "Changed 1 month", total: 16800, rat: null}];
  settings.transfers = {timing: {pay: {a: 15, b: 8}}, tree: [{id: "a", name: "Pay A", type: "in", amt: 10000, when: "Mid-month", kids: [{id: "hub", zone: "Joint", name: "Alex's pay account", rest: 1, plus: "top", kids: [{id: "hold", acct: 101, pays: [6], name: "Holding", amt: 9400, when: "On pay day", kids: [{id: "day", name: "Everyday", amt: 2200, week: 3, kids: [{id: "loan", auto: true, name: "Loan", type: "end", amt: 700.55, week: 5}, {id: "card", acct: 102, name: "Card", type: "end", pays: "rest", rest: 1}, {id: "x3", name: "Kid savings", type: "end", amt: 20, week: 3}, {id: "x4", name: "Pet savings", type: "end", amt: 20, week: 3}, {id: "x5", name: "Later savings", type: "end", amt: 0, later: [["2099-01", 50]]}]}]}, {id: "stay", name: "Stays in", type: "end", rest: 1}]}]},
    {id: "b", name: "Business pay", type: "in", amt: 9000, kids: [{id: "bea", name: "Bea", rest: 1, kids: [{id: "tax", zone: "Individual", name: "Tax", type: "end", amt: 4000}, {id: "top", name: "Alex's pay account", type: "end", amt: 300, note: "Tops up the joint costs."}, {id: "beahalf", zone: "Individual", name: "Bea's half", type: "end", rest: 1}, {id: "alexhalf", zone: "Individual", name: "Alex's half", rest: 1}]}]}], holding: {acct: 101, in: "hold", out: "day", from: "hub", payDay: 15}};
  if (WHO === "kk") settings.mytransfers = {under: "alexhalf", names: {hub: "Secret pay account"}, kids: [{id: "sal", name: "Secret holding", rest: 1, kids: [{id: "walk", acct: 201, name: "Secret weekly", type: "end", amt: 500, week: 1}, {id: "left", name: "Secret left", type: "end", rest: 1}, {id: "x1", name: "Secret bills", type: "end", amt: 100, wk: 2, note: "Secret note", pays: [22]}, {id: "x2", name: "Secret savings", type: "end", amt: 100}]}]};
  settings.opening = {from: mAdd(cur, 0).slice(0, 4) + "-01", amount: 5000}; if (WHO === "kk") settings.myopening = {from: settings.opening.from, amount: 1000};
  settings.bills = {list: [3, 5, 6], from: mAdd(cur, -3)}; if (WHO === "kk") settings.mybills = {list: [], from: mAdd(cur, -3)};
  settings.checks = {list: [["actuals", "Actuals verified"], ["forecast", "Forecast verified"], ["partner", "Agreed with Bea"]]};
  window.__calls = [];
  function load(){ return {me: {name: WHO === "kk" ? "Alex" : "Bea", side: WHO, email: WHO + "@example.invalid"}, today: ymd(today), synced: new Date(today - 3600e3).toISOString(),
    accounts, lines, budget, actuals, txns, details: DETAILS(txns), pending: [[9999, ymd(today), -12.5, "PENDING CAFE", 101]], plans, history, settings, stalePending: 0}; }
  window.supabase = {createClient(){ const subs = []; return {
    auth: {onAuthStateChange(f){ setTimeout(() => f("INITIAL_SESSION", {user: {email: WHO + "@example.invalid"}}), 10); return {data: {subscription: {unsubscribe(){}}}}; },
      getSession: async () => ({data: {session: {}}}), refreshSession: async () => ({}), signOut: async () => ({}), signInWithOtp: async () => ({})},
    async rpc(fn, args){ window.__calls.push([fn, args]); await new Promise(r => setTimeout(r, 20));
      if (fn === "hh_load" || fn === "hh_test") return {data: load(), error: null};
      if (fn === "hh_plan_save"){ const p = args.p; const i = plans.findIndex(x => x.id === p.id); const row = Object.assign({}, p, {id: p.id || "p" + Date.now()}); if (i >= 0) plans[i] = row; else plans.push(row); }
      if (fn === "hh_setting_save"){ settings[args.p.key] = Object.assign({}, args.p.value); }
      if (fn === "hh_check_save"){ const p = args.p, l = lines.find(x => x.id === p.line), o = (l.checks = l.checks || {})[p.kind] || {}, at = new Date().toISOString(); l.checks[p.kind] = p.on ? {on: true, at, by: "Alex", stale: false} : Object.assign(o, {on: false, stale: false}); history.unshift({l: p.line, at, by: "Alex", action: (p.on ? "Checked: " : "Cleared: ") + p.kind, total: 0, rat: null}); }
      if (fn === "hh_save"){ for (const mm of args.p.months){ const b = budget.find(x => x[0] === args.p.line && x[1] === mm.m); if (b){ b[2] = mm.amount; b[3] = mm.kind; } } }
      return {data: {ok: true}, error: null}; }}; }};
})();
