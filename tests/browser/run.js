// Browser check with made-up data. Run: node tests/browser/run.js  (serves this folder, swaps the Supabase library for the stand-in)
const {chromium} = require("playwright"); const http = require("http"); const fs = require("fs"); const path = require("path");
const root = path.resolve(__dirname, "../.."); const out = process.argv[2] || "/tmp/numbat-shots";
fs.mkdirSync(out, {recursive: true});
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json"};
const uiCheck = require("./ui-check.js"); const seen = new Set();
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  if (p === "/vendor/supabase.js") p = "/tests/browser/fake-supabase.js";
  const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, {"content-type": types[path.extname(f)] || "text/plain"}); fs.createReadStream(f).pipe(r); }).listen(8765);
// 1 Jan 2027: the checks below name months, so they failed once the calendar moved on. Both the page and this script now run as at this day.
const DAY = Date.parse("2026-12-30T05:00:00Z") - Date.now();
const clock = `(() => { const R = Date; globalThis.Date = class extends R { constructor(...a){ if (a.length) super(...a); else super(R.now() + ${DAY}); } static now(){ return R.now() + ${DAY}; } }; })()`; eval(clock);
(async () => {
  const b = await chromium.launch(); const fresh = b.newContext.bind(b); b.newContext = async o => { const c = await fresh(o); await c.addInitScript(clock); return c; }; const errors = []; let fails = 0; const jobs = [];   // each job has its own browser context, so they run side by side
  const views = ["year", "year?p=year", "year?y=" + (new Date().getFullYear() + 1), "budget", "budget?line=4", "spending?line=7", "transactions", "longterm", "super", "transfers", "accounts", "accounts?g=day"];
  for (const [w, hgt] of [[384, 800], [720, 900], [1360, 900]]) for (const scheme of ["light", "dark"]) for (const who of ["kk", "b"]) {
    if (who === "b" && (scheme === "dark" || w === 720)) continue;
    jobs.push(async () => {
    const ctx = await b.newContext({viewport: {width: w, height: hgt}, colorScheme: scheme}); const pg = await ctx.newPage();
    pg.on("pageerror", e => errors.push(`${w} ${scheme} ${who}: ${e.message}`));
    pg.on("console", m => { if (m.type() === "error") errors.push(`${w} ${scheme} ${who} console: ${m.text()}`); });
    for (const v of views) {
      await pg.goto(`http://localhost:8765/?who=${who}#${v}`); await pg.waitForFunction(() => document.querySelector("main .card, main .tiles"), null, {timeout: 5000});
      await pg.waitForTimeout(150);
      const sw = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (sw > 1) { fails++; console.log(`SIDEWAYS SCROLL ${sw}px at ${w} ${scheme} ${who} ${v}`); }
      for (const m of await pg.evaluate(uiCheck)){ const k = v + m; if (seen.has(k)) continue; seen.add(k); fails++; console.log(`HIERARCHY ${v} ${w} ${scheme}: ${m}`); }
      if (w === 1360 && /^(budget|spending)/.test(v)) { const g = await pg.evaluate(() => { const d = document.querySelector(".detail"), r = e => e.getBoundingClientRect(); return {over: document.documentElement.scrollHeight - innerHeight, out: r(document.querySelector("#signout")).bottom <= innerHeight, lap: r(d).bottom <= r(document.querySelector("footer")).top + 1, inner: !/line=/.test(location.hash) || d.scrollHeight > d.clientHeight}; });
        if (g.over > 0 || !g.out || !g.lap || !g.inner) { fails++; console.log(`PAGE SCROLL at ${w} ${who} ${v}: ${JSON.stringify(g)}`); } }
      if (/^budget/.test(v)) { const wrapped = await pg.evaluate(() => { const ns = [...document.querySelectorAll(".list button.ln .nm")].filter(n => n.offsetParent); if (!ns.length) return 0; const b = ns[0].closest("button"), old = ns[0].textContent, h0 = b.offsetHeight; ns[0].textContent = "A very long account name that cannot fit in the column ".repeat(4); const bad = b.offsetHeight !== h0 || ns[0].scrollWidth <= ns[0].clientWidth; ns[0].textContent = old; return bad ? 1 : 0; });
        if (wrapped) { fails++; console.log(`NAME WRAPS at ${w} ${who} ${v}`); } }
      if (scheme === "light" || w === 1360) await pg.screenshot({path: `${out}/${who}-${w}-${scheme}-${v.replace(/\W+/g, "_")}.png`, fullPage: w !== 1360});
    }
    if (who === "b") { const txt = await pg.evaluate(() => document.body.innerText); if (/My everyday|Hobby shop|HOBBY SHOP/.test(txt)) { fails++; console.log("PRIVACY: private data visible to the second person"); } const sides = await pg.isVisible("#sides"); if (sides) { fails++; console.log("PRIVACY: side buttons shown to the second person"); } }
    await ctx.close();
    });
  }
  // interactions at desktop (first in the queue, as it is the longest)
  jobs.unshift(async () => {
  const ctx = await b.newContext({viewport: {width: 1360, height: 900}}); const pg = await ctx.newPage();
  pg.on("pageerror", e => errors.push("interact: " + e.message));
  await pg.goto("http://localhost:8765/?who=kk#spending?line=4"); await pg.waitForSelector("input.money");
  const inp = pg.locator("tr.cur input.money"); await inp.click(); await inp.fill("1600"); await pg.keyboard.press("Tab"); await pg.waitForTimeout(300);
  const calls = await pg.evaluate(() => window.__calls.filter(c => c[0] === "hh_save"));
  if (!calls.length || calls[0][1].p.months[0].amount !== 1600) { fails++; console.log("SAVE: forecast edit not sent", JSON.stringify(calls)); }
  if (!(await pg.textContent("#stamp")).includes("Saved")) { fails++; console.log("SAVE: no Saved stamp"); }
  await pg.click(".rte"); await pg.keyboard.press("End"); await pg.keyboard.type(" more");
  await pg.click("h2"); await pg.waitForTimeout(300);
  const rat = await pg.evaluate(() => window.__calls.filter(c => c[0] === "hh_save" && "rat" in c[1].p).map(c => c[1].p.rat));
  console.log("rationale saved as:", JSON.stringify(rat));
  { const bad = m => { fails++; console.log("MONTHS:", m); }, trs = () => pg.locator(".detail table").first().locator("tbody tr").allTextContents();
    const r0 = await trs(); if (r0.length !== 15 || !/^▸ \w+ \d+ – /.test(r0[0]) || !/^Next 12 Months/.test(r0[14])) bad(JSON.stringify(r0));
    if (r0.some(x => /FY\d/.test(x))) bad("financial years still showing");
    const tile = await pg.locator(".detail .tile:has-text('Next 12 Months') .val").textContent(), tot = await pg.locator(".detail tr.tot td").nth(1).textContent(), side = await pg.locator(".list button.ln[aria-current=true] .num").textContent();
    if (tile !== tot || tile !== side) bad(`tile ${tile}, total ${tot} and list ${side} differ`);
    await pg.click(".foldrow"); if ((await trs()).length !== 21) bad("earlier months did not open"); await pg.click(".foldrow"); console.log("months: 12 ahead open, earlier folded, totals agree"); }
  { const bad = m => { fails++; console.log("CHECKS:", m); }, box = k => pg.locator(`.check:has([data-check=${k}])`), mark = () => pg.evaluate(() => [...document.querySelectorAll(".list button.ln[aria-current=true] .ci")].map(e => e.className.replace("ci", "").trim() || "no").join());
    if (await pg.locator(".check").count() !== 3 || !/Not yet/.test(await box("partner").textContent()) || !/changed since/.test(await box("forecast").textContent()) || await mark() !== "on,stale,no") bad("start " + await mark());
    await pg.locator("[data-check=partner]").click(); await pg.waitForTimeout(300); if (!/Last .* by Alex/.test(await box("partner").textContent()) || await mark() !== "on,stale,on") bad("tick not shown"); await pg.screenshot({path: `${out}/checks.png`});
    await pg.locator("[data-check=partner]").click(); await pg.waitForTimeout(300); const hold = async ms => { await pg.locator("[data-check=partner]").hover(); await pg.mouse.down(); await pg.waitForTimeout(ms); if (ms > 300 && ms < 700) await pg.screenshot({path: `${out}/checks-hold.png`}); await pg.mouse.move(5, 5); await pg.mouse.up(); await pg.waitForTimeout(300); };
    await hold(400); if (await mark() !== "on,stale,on") bad("a short hold unverified it"); await hold(1000); if (!/Unverified. Last .* by Alex/.test(await box("partner").textContent()) || await mark() !== "on,stale,no") bad("untick loses the last tick");
    if (await pg.evaluate(() => window.__calls.filter(c => c[0] === "hh_check_save").length) !== 3) bad("calls"); await pg.locator(".hist summary").click(); if (!/Cleared: partner.*Checked: partner.*Checked: partner/s.test(await pg.textContent(".hist"))) bad("not in the history"); else console.log("checks: press, press again, clear, last time and history work"); }
  { await pg.goto("http://localhost:8765/?who=kk#budget?line=22"); await pg.waitForSelector(".check"); if (await pg.locator(".check").count() !== 2 || await pg.locator("[data-check=partner]").count()) { fails++; console.log("CHECKS: a private account asks for agreement"); } await pg.screenshot({path: `${out}/checks-mine.png`}); await pg.goto("http://localhost:8765/?who=kk#spending?line=4"); await pg.waitForSelector(".check"); }
  { const bad = m => { fails++; console.log("ACTUALS:", m); }, cur = () => pg.locator(".list button.ln[aria-current=true] .num").textContent(), tile = n => pg.locator(`.detail .tile:has-text('${n}') .val`).textContent();
    const sub = () => pg.locator(".list .own-sub").first().textContent();
    await pg.click(".modes button:has-text('Actuals')"); if (await cur() !== await tile("Last 12 months") || !/^last 12 months/.test(await sub())) bad("list does not show the last 12 months");
    await pg.screenshot({path: `${out}/actuals.png`});
    await pg.reload(); await pg.waitForSelector(".list .modes"); if (!/^last 12 months/.test(await sub())) bad("choice not remembered");
    const n = async x => +(await x).replace(/[^\d]/g, ""), act = await n(cur());
    await pg.click(".modes button:has-text('Yearly Forecast')"); const yr = await n(cur()), dy = await n(pg.locator(".list .dir .num").last().textContent()); await pg.click(".modes button:has-text('Monthly Forecast')");
    if (!yr || !act || await cur() !== await tile("Next 12 Months") || Math.abs(await n(cur()) - yr / 12) > 0.51 || Math.abs(await n(pg.locator(".list .dir .num").last().textContent()) - dy / 12) > 0.51 || !/^average month/.test(await sub())) bad("monthly forecast is not a twelfth of the year"); await pg.screenshot({path: `${out}/monthly.png`});
    await pg.click(".modes button:has-text('Yearly Forecast')"); if (await cur() !== await tile("Next 12 Months")) bad("list does not go back to the forecast"); else console.log("actuals: switch works both ways and is remembered"); }
  { const bad = m => { fails++; console.log("TRANSFERS:", m); }; await pg.goto("http://localhost:8765/?who=kk#transfers"); await pg.waitForSelector(".org"); const org = () => pg.innerText(".org"), sd = async b => { await pg.locator("#sides button", {hasText: b}).first().click(); await pg.waitForTimeout(100); };
    await sd("All"); if (!/Secret weekly/.test(await org()) || !/\$19,000/.test(await org())) bad("All: " + await org()); if (await pg.evaluate(() => { const o = document.querySelector(".org"); return o.scrollWidth - o.clientWidth; }) > 1) bad("chart too wide");
    if (await pg.evaluate(() => [...document.querySelectorAll(".org ul")].some(u => { const r = [...u.children].map(l => l.querySelector(".ob").getBoundingClientRect()); return r.some((x, i) => i && x.left < r[i - 1].right); }))) bad("boxes overlap");
    { const jl = await pg.evaluate(() => { const o = document.querySelector(".org"), t = [...o.querySelectorAll(".ob .on")].map(x => x.textContent); return {n: o.querySelectorAll("svg.jl path").length, dup: t.length - new Set(t).size}; });
      if (jl.n !== 1 || jl.dup) bad("joining line " + JSON.stringify(jl)); }
    { const z = await pg.evaluate(() => { const r = e => e.getBoundingClientRect(), zs = [...document.querySelectorAll(".org .zone")], box = t => r([...document.querySelectorAll(".org .ob")].find(b => b.querySelector(".on").textContent === t)), inside = (b, a) => b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom;
        return {t: zs.map(e => e.textContent).join(), ok: zs.length === 2 && inside(box("Loan"), r(zs[0])) && inside(box("Tax"), r(zs[1])) && inside(box("Secret bills"), r(zs[1])) && r(zs[0]).right <= r(zs[1]).left && !inside(box("Business pay"), r(zs[1]))}; }); if (z.t !== "Joint,Individual" || !z.ok) bad("zones " + JSON.stringify(z)); }
    if (!/\$50 a week/.test(await org())) bad("weekly tag missing");
    const tipOf = async t => { await pg.locator(".org .ob.has", {hasText: t}).first().focus(); return (await pg.locator(".tip").isVisible()) ? pg.innerText(".tip") : ""; };
    if (!/Secret note[\s\S]*Hobby shop/.test(await tipOf("Secret bills")) || !/Groceries/.test(await tipOf("Card"))) bad("tooltip"); { const b = await pg.locator(".tip").boundingBox(), v = pg.viewportSize(); if (b.x < 0 || b.y < 0 || b.x + b.width > v.width || b.y + b.height > v.height) bad("tooltip off screen"); } await pg.keyboard.press("Escape"); if (await pg.locator(".tip").isVisible()) bad("tooltip stays");
    { const c = (await tipOf("Secret pay account")).replace(/\s+/g, " "); if (!/Comes from Pay A \$10,000 Business pay|Comes from Pay A \$10,000 Bea \$300/.test(c)) bad("split in the tooltip: " + c); }
    { const tip = pg.locator(".tip"), box = pg.locator(".org .ob.has", {hasText: "Card"}).first(), open = () => tip.isVisible(); await box.click(); await pg.mouse.move(5, 5); await pg.waitForTimeout(60); if (!await open()) bad("click does not keep the note open");
      const gap = async () => (await tip.boundingBox()).y - (await box.boundingBox()).y, g0 = await gap(); await pg.evaluate(() => scrollBy(0, 80)); await pg.waitForTimeout(60); if (!await open() || Math.abs(await gap() - g0) > 1) bad("kept note does not move with the page");
      if (!await pg.locator(".tip a[href^='#budget?line=']").count()) bad("no links in the box list"); await pg.locator(".tip .tpx").click(); await pg.waitForTimeout(80); { const st = await pg.evaluate(() => { const t = document.querySelector(".tip"); return {open: !t.hidden, pin: t.classList.contains("pin"), says: t.querySelector(".tpn")?.textContent, under: document.querySelector(".ob:hover .on")?.textContent}; }); if (st.open && (st.pin || st.under !== st.says)) bad("× does not close " + JSON.stringify(st)); } /* the box now under the pointer may show its own hover note */ await box.click(); await pg.mouse.click(5, 300); if (await open()) bad("click elsewhere does not close"); await box.click(); await pg.keyboard.press("Escape"); if (await open()) bad("Escape does not close"); await pg.evaluate(() => scrollTo(0, 0)); await pg.mouse.move(5, 5); }
    if (!/Later savings\s+\$0/.test(await org())) bad("an account that starts later is not shown at $0"); await pg.screenshot({path: `${out}/transfers.png`, fullPage: true}); await sd("Joint"); if (/Secret/.test(await pg.innerText("main"))) bad("private accounts on Joint"); await sd("Mine"); if (!/^My share of pay/.test(await org()) || /Business/.test(await org())) bad("Mine: " + await org());
    { const np = () => pg.innerText(".mxs"); const m = await np(); if (!/Secret left\s+\$150/.test(m) || /Secret weekly|Tax|Card|Pay A/.test(m)) bad("next pays, Mine: " + m); await sd("All"); const a = await np();
      if (!/Pay A\s+Est\. \w{3} \d+ \w+/.test(a) || !/Tax\s+\$4,000/.test(a) || /Alex's half|Loan|Every Week|Kid savings|Secret weekly/.test(a) || !/Joint[\s\S]*Individual|Individual[\s\S]*Joint/.test(a)) bad("next pays, All: " + a);
      if (await pg.locator("main input.money").count()) bad("old list of steps still there"); await sd("Joint"); if (/Secret/.test(await np()) || !/Alex's half/.test(await np())) bad("next pays, Joint: " + await np()); }
    await pg.click("[aria-label='Period after']"); if (await pg.locator("[aria-label='Period before']").isDisabled()) bad("month did not move"); await sd("All");
    await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=b#transfers"); await pg.waitForSelector(".org"); if (/Secret/.test(await pg.innerText("body"))) bad("PRIVACY"); await pg.goto("about:blank"); console.log("transfers: chart, sides, next pays and privacy work"); }
  { const bad = m => { fails++; console.log("ACCOUNTS:", m); }, txt = () => pg.innerText("main"), sd = async b => { await pg.locator("#sides button", {hasText: b}).first().click(); await pg.waitForTimeout(100); };
    await pg.goto("http://localhost:8765/?who=kk#accounts"); await pg.waitForSelector(".acct"); await sd("All"); if (!/Secret weekly/.test(await txt())) bad("own account missing on All"); await pg.screenshot({path: `${out}/accounts.png`, fullPage: true});
    if (await pg.locator(".acct .picked").count() || !/All Accounts, Next 12 Months/.test(await txt()) || !/Month by Month/.test(await txt()) || !/Money In/.test(await txt())) bad("an account is picked on arrival, or no combined chart"); if (await pg.locator(".chart svg rect").count() < 12) bad("no monthly bars");
    { const n = () => pg.locator(".bymonth tbody tr").count(), n0 = await n(); await pg.getByText("Expand all").click(); await pg.waitForTimeout(100); const n1 = await n(); if (!(n1 > n0) || !/Groceries/.test(await pg.innerText(".bymonth"))) bad("the rows do not expand: " + n0 + " " + n1); await pg.screenshot({path: `${out}/accounts-open.png`, fullPage: true}); { // the lowest level showing is always the white one: closed, only Money In / Out are headings; one category open makes every category a heading
        const look = () => pg.evaluate(() => [...document.querySelectorAll(".grid tbody tr")].map(r => ({t: r.cells[0].innerText.trim(), fold: !!r.querySelector(".foldrow"), deep: !!r.querySelector("[aria-expanded]") && r.cells[0].className !== "d0", hd: r.classList.contains("hd"), w: getComputedStyle(r.cells[1]).fontWeight})));
        if ((await look()).some(r => r.fold !== r.hd)) bad("open: a heading is not marked, or a leaf is"); await pg.getByText("Collapse all").click(); await pg.waitForTimeout(100); await pg.locator(".bymonth .foldrow", {hasText: "Money Out"}).evaluate(e => { let r = e.closest("tr").nextElementSibling; while (r && (r.querySelector("[aria-expanded=true]") || !r.querySelector(".foldrow"))) r = r.nextElementSibling; r.querySelector(".foldrow").click(); }); await pg.waitForTimeout(100);
        const L = await look(); if (!L.some(r => r.hd && r.deep) || L.some(r => r.hd !== (r.w === "700") && r.t !== "Closing Balance")) bad("headings: " + JSON.stringify(L)); await pg.screenshot({path: `${out}/accounts-one-open.png`, fullPage: true}); await pg.getByText("Expand all").click(); await pg.waitForTimeout(100); }
      await pg.getByText("Collapse all").click(); await pg.waitForTimeout(100); if (await n() !== n0) bad("the rows do not collapse"); await pg.locator(".bymonth .foldrow", {hasText: "Money Out"}).click(); await pg.waitForTimeout(100); if (await n() >= n0) bad("Money Out does not fold"); await pg.locator(".bymonth .foldrow", {hasText: "Money Out"}).click(); }
    { await pg.screenshot({path: `${out}/accounts-monthly.png`, fullPage: true}); { const c = await pg.locator(".acctd svg").boundingBox(), px = c.x + c.width * (56 + 832 * 3.5 / 13) / 900, hit = () => pg.mouse.click(px, c.y + c.height / 2), cols = () => pg.locator(".bymonth thead a").allInnerTexts(); await hit(); await pg.waitForTimeout(100);
        const sum = (await pg.locator(".sum > div:not(.lowest)").allInnerTexts()).map(t => +t.split("\n").pop().replace(/[$,]/g, "")); if (sum.length !== 4 || sum[0] + sum[1] - sum[2] !== sum[3]) bad("the month's sum does not add up: " + sum); if (!/Minimum Balance Risk/.test(await pg.innerText(".sum .lowest")) || await pg.locator(".lowest a").count() !== 1) bad("no warning for the lowest balance"); if (!/March 2027/.test(await pg.innerText(".onem")) || await pg.locator(".chart rect.on").count() !== 1) bad("a bar does not cut the table to its month: " + await cols()); await pg.screenshot({path: `${out}/accounts-month.png`, fullPage: true}); { const v = pg.viewportSize(); await pg.setViewportSize({width: 384, height: 800}); await pg.waitForTimeout(200); await pg.locator(".onem").screenshot({path: `${out}/accounts-month-phone.png`}); if (await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth)) bad("the single month scrolls sideways on a phone"); await pg.setViewportSize(v); await pg.waitForTimeout(200); } await pg.locator(".acctd svg").scrollIntoViewIfNeeded(); await pg.getByText("Show all months").click(); await pg.waitForTimeout(100); if ((await cols()).length !== 13) bad("the months do not come back"); }
      { await pg.locator(".lowday").nth(1).click(); await pg.waitForSelector(".moves .picked"); const d = await pg.evaluate(() => new Date(+document.querySelector(".moves .picked").dataset.t).toISOString().slice(0, 7)); if (d !== "2027-02") bad("a red dot opens the wrong days: " + d); await pg.getByRole("button", {name: "Monthly"}).click(); await pg.waitForSelector(".bymonth"); }
      await pg.locator(".bymonth a").nth(3).click(); await pg.waitForSelector(".moves .picked"); const d = await pg.evaluate(() => new Date(+document.querySelector(".moves .picked").dataset.t).toISOString().slice(0, 7)); if (d !== "2027-03") bad("a month opens the wrong days: " + d); if (!await pg.evaluate(() => { const r = document.querySelector(".moves .picked").getBoundingClientRect(); return r.top > 0 && r.bottom <= innerHeight; })) bad("the opened days are off the screen"); if (await pg.locator(".chart svg path").count() < 1 || !/What Comes Next/.test(await txt()) || !/Debit\s+Credit/.test(await txt())) bad("no daily chart or moves"); } await pg.locator(".acct .lnk", {hasText: "Card"}).click(); await pg.waitForTimeout(100); if (!/Card, Next 12 Months/.test(await txt())) bad("picking an account"); await pg.screenshot({path: `${out}/accounts-picked.png`, fullPage: true});
    { const c = await pg.locator(".acctd svg").boundingBox(); await pg.mouse.click(c.x + c.width * 0.7, c.y + c.height / 2); await pg.waitForTimeout(100);
      const v = await pg.evaluate(() => { const b = document.querySelector(".moves"), p = [...b.querySelectorAll(".picked")], r = p[0] && p[0].getBoundingClientRect(), o = b.getBoundingClientRect(); return {n: p.length, d: p[0] && +p[0].dataset.t, inBox: r && r.top >= o.top && r.bottom <= o.bottom + 1, seen: r && r.top > 0 && r.bottom <= innerHeight, all: [...b.querySelectorAll("tr[data-t]")].map(x => +x.dataset.t)}; });
      const frac = (c.width * 0.7 * 900 / c.width - 56) / (900 - 68), t0 = Date.parse("2026-12-29"), want = t0 + frac * (Date.parse("2027-12-31") - t0), off = x => Math.abs(x - want);
      if (!v.n || !v.inBox || !v.seen || off(v.d) > Math.min(...v.all.map(off)) + 2 * 864e5) bad("chart click: " + JSON.stringify({...v, all: v.all.length})); }
    { const l = pg.locator(".acctd td a").first(), name = await l.innerText(), h0 = await pg.evaluate(() => location.hash); await l.scrollIntoViewIfNeeded(); const y = await pg.evaluate(() => scrollY); await l.click(); await pg.waitForSelector(".detail h2"); if (!(await pg.innerText(".detail h2")).includes(name)) bad("link opens the wrong account"); await pg.click("#back"); await pg.waitForSelector(".acct"); if (await pg.evaluate(() => location.hash) !== h0 || Math.abs(await pg.evaluate(() => scrollY) - y) > 2) bad("Back does not return to the same place"); }
    { const g = await pg.locator(".acct .band").allInnerTexts(); if (g.join() !== "Joint,Mine") bad("groups: " + g); if (await pg.locator(".acct td.chk [aria-label=Fine]").count() < 1 || !/a month more than it gets/.test(await txt())) bad("no tick or comment"); }
    if (/Home loan/.test(await txt()) || !/Joint card at the bank/.test(await txt())) bad("plan names, or an account outside the plan showing"); await pg.getByText("Show 1 account not in the plan").click(); if (!/Home loan/.test(await txt())) bad("hidden accounts do not open"); await pg.getByText("Hide accounts not in the plan").click();
    await sd("Joint"); if (/My everyday|Secret/.test(await txt())) bad("PRIVACY on Joint"); await sd("Mine"); if (/Joint everyday/.test(await txt())) bad("joint account on Mine");
    await pg.setViewportSize({width: 384, height: 800}); await sd("All"); if (await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) bad("sideways scroll on a phone"); await pg.screenshot({path: `${out}/accounts-phone.png`, fullPage: true}); await pg.setViewportSize({width: 1360, height: 900});
    await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=b#accounts"); await pg.waitForSelector(".acct"); if (/My everyday|Secret/.test(await pg.innerText("body"))) bad("PRIVACY"); await pg.goto("about:blank"); console.log("accounts: balances, warnings, sides and privacy work"); }
  { const bad = m => { fails++; console.log("YEAR:", m); }, wait = () => pg.waitForTimeout(120), sd = async b => { await pg.locator("#sides button", {hasText: b}).first().click(); await wait(); }, seg = async t => { await pg.locator(".ypick .sides button", {hasText: t}).click(); await wait(); };
    await pg.goto("http://localhost:8765/?who=kk#overview"); await pg.waitForSelector("#yearsum");   // the old address still opens it
    const n = {}; for (const b of ["All", "Joint", "Mine"]){ await sd(b); n[b] = await pg.locator(".goals tbody tr").count(); }
    const txt = await pg.innerText(".goals"); if (n.All !== 3 || n.Joint || n.Mine !== 3 || !/ left/.test(txt) || !/times?, \$/.test(txt) || !/Starts/.test(txt)) bad("goals " + JSON.stringify(n) + txt);
    for (const b of ["All", "Joint", "Mine"]) for (const t of ["Year to Date", "Full Year"]){ await sd(b); await seg(t);   // the sum across the top adds up, and so do the categories
      const v = await pg.evaluate(() => { const m = e => +e.childNodes[1].data.replace(/[$,]/g, ""), f = [...document.querySelectorAll(".sum > div")].map(m), tot = [...document.querySelectorAll(".yt .tot td")][1].textContent; const o = document.querySelector("#opening") ? f.shift() : null; return {gap: (o || 0) + f[0] - f.slice(1, -1).reduce((a, b) => a + b, 0) - f[f.length - 1], n: f.length, open: o != null, tot: +tot.replace(/[$,]/g, "") - f[1]}; });
      if (Math.abs(v.gap) > 2 || v.tot || v.n < 3 || v.open !== (b === "All")) bad(`${b} ${t}: ` + JSON.stringify(v)); }
    await sd("All"); await seg("Year to Date"); const f0 = pg.locator(".yt .foldrow"); if (await pg.locator(".yt tr.hd").count()) bad("a heading before anything is open"); await f0.first().click(); await wait();
    if (!(await pg.locator(".yt tr.leaf a").count()) || await pg.locator(".yt tr.hd").count() < 2) bad("an open category must make its level headings, with linked accounts below");
    await pg.locator(".yt tr.leaf a").first().click(); await pg.waitForSelector(".detail"); await pg.click("#back"); await pg.waitForSelector(".yt tr.leaf"); await f0.first().click(); await wait();
    const box = await pg.locator(".ygrid svg").first().boundingBox(); await pg.mouse.click(box.x + box.width * 0.12, box.y + box.height * 0.5); await wait(); if (!/January/.test(await pg.locator(".ygrid h2").first().textContent()) || !/p=\d{4}-01/.test(pg.url())) bad("a click on a bar should pick its month");
    await pg.goto("http://localhost:8765/?who=kk#year"); await wait(); await pg.click("[aria-label='Year after']"); await wait(); if (await pg.locator(".yt th").count() !== 2 || !/Forecast/.test(await pg.innerText(".yt thead"))) bad("next year should show the forecast only");
    await pg.goto("http://localhost:8765/?who=kk#year"); await wait(); if (!/ runs short |hasn't been paid/.test(await pg.locator("#todo").count() ? await pg.innerText("#todo") : " runs short ")) bad("to do"); await pg.screenshot({path: `${out}/year.png`, fullPage: true});
    await pg.setViewportSize({width: 384, height: 800}); await wait(); await pg.screenshot({path: `${out}/year-phone.png`, fullPage: true}); if (await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) bad("sideways scroll on a phone"); await pg.setViewportSize({width: 1360, height: 900});
    if (await pg.locator("nav.tabs a").count() !== 5) bad("tabs"); await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=b#year"); await pg.waitForSelector("#yearsum"); if (await pg.locator(".goals").count() || /Hobby|hobby/.test(await pg.innerText("body"))) bad("PRIVACY"); console.log("this year: sums, spans, levels, goals and privacy work"); }
  { const bad = m => { fails++; console.log("SUPER:", m); }; await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#super"); await pg.waitForSelector(".sctab");
    for (const [b, want] of [["Joint", 0], ["All", 0], ["Mine", 1]]){ await pg.locator("#sides button", {hasText: b}).first().click(); await pg.waitForTimeout(100); const got = await pg.locator("#super").count(); if (got !== want) bad(`on ${b}: ${got}`); }
    const T = n => pg.locator("#super + div .tile .val").nth(n).textContent(); if (await T(1) !== "$22,000" || await T(2) !== "$8,000") bad("room " + await T(1) + ", lost " + await T(2));
    await pg.click("#super + div button:has-text('Use the room that ends')"); await pg.waitForTimeout(200); if (await T(2) !== "$0" || await T(3) !== "$10,980") bad("use what ends: lost " + await T(2) + ", cost " + await T(3));
    const sent = await pg.evaluate(() => window.__calls.filter(c => c[0] === "hh_setting_save").pop()[1].p); if (sent.owner !== "kk" || sent.key !== "super" || sent.value.planned !== 18000) bad("saved " + JSON.stringify(sent));
    const inp = pg.locator("#super + div input.money").first(); await inp.fill("30000"); await pg.keyboard.press("Tab"); await pg.waitForTimeout(200); if (!/\$8,000 over the room left/.test(await pg.innerText("#super + div"))) bad("no warning over the cap");
    await pg.click("#super + div button:has-text('Use the room that ends')"); await pg.waitForTimeout(200); await pg.locator("#super").scrollIntoViewIfNeeded(); await pg.screenshot({path: `${out}/super.png`, fullPage: true});
    await pg.setViewportSize({width: 384, height: 800}); await pg.waitForTimeout(150); if (await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) bad("sideways scroll on a phone"); await pg.locator("#super + div").screenshot({path: `${out}/super-phone.png`}); await pg.setViewportSize({width: 1360, height: 900});
    await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=b#super"); await pg.waitForSelector(".sctab"); if (await pg.locator("#super").count() || /111,000|made-up fund/.test(await pg.innerText("body"))) bad("PRIVACY: second person sees super");
    await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#longterm"); await pg.waitForSelector(".sctab"); await pg.locator("#sides button", {hasText: "All"}).first().click(); console.log("super: Mine only, room, cap warning and save work"); }
  { const bad = m => { fails++; console.log("STRATEGY:", m); }; await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#longterm"); await pg.waitForSelector("#strategy"); const row = (id, n) => pg.locator(`#${id} tr:has-text('${n}') td`).allTextContents();
    const plan = await row("routes", "Loan first"), same = await row("risks", "Nothing changes"), stop = await row("risks", "Business pay stops"), move = await row("routes", "Dearer home"); if (plan.slice(1).join() !== same.slice(1).join()) bad("the plan differs between the two tables");
    if (!/^\w{3} 20\d\d$/.test(plan[1]) || !/^-\$/.test(stop[2]) || stop.slice(1).join() === same.slice(1).join() || move[1] === plan[1]) bad(JSON.stringify([plan, stop, move])); if (/NaN|undefined/.test(await pg.innerText("#strategy"))) bad("a figure is missing");
    const kid = await row("risks", "An extra child"); if (kid.slice(1).join() === same.slice(1).join()) bad("the extra child changes nothing"); if (await pg.locator("input[aria-label^='Extra child born']").count() !== 1) bad("no extra child slider");
    await pg.locator("#strategy").screenshot({path: `${out}/strategy.png`}); console.log("strategy: routes and risks worked out from one plan"); }
  { const bad = m => { fails++; console.log("RESERVE:", m); }; await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#reserve"); await pg.waitForSelector("#reservecard"); if (await pg.evaluate(() => { const t = document.getElementById("reserve").getBoundingClientRect().top, b = document.querySelector("header.top").getBoundingClientRect().bottom; return t < b || t > b + 60; })) bad("the link does not land on the heading"); const t0 = await pg.textContent("#redraw h2"), card = () => pg.innerText("#reservecard");
    const sum = async () => (await pg.locator("#reservecard .sum > div").allTextContents()).map(x => +x.replace(/^\D+/, "").replace(/,/g, "")), a = await sum();
    if (a[1] !== 4000 || a[2] !== 1400 || Math.abs(a[0] - a[1] - a[2] - a[3]) > 100) bad("the sum is wrong: " + a); if (/NaN|undefined/.test(await card() + await pg.innerText("#redraw"))) bad("a figure is missing");
    await pg.locator("#reservecard").screenshot({path: `${out}/reserve.png`}); await pg.locator("#redraw").screenshot({path: `${out}/redraw.png`}); await pg.screenshot({path: `${out}/reserve-page.png`});
    await pg.locator("#choices tr:has-text('Replacing the car') .switch").click(); await pg.waitForTimeout(100); if (await pg.innerText("#redraw .sum") === "" || await sum().then(b => b.join()) !== a.join()) bad("a choice changed today's reserve"); await pg.click("#trying button");
    await pg.click("#reservecard summary"); const box = pg.locator("#reservecard input.money").nth(0); await box.fill("25500"); await box.press("Enter"); await pg.waitForTimeout(400); const v = await pg.evaluate(() => window.__calls.filter(c => c[0] === "hh_setting_save").pop()[1].p), r = v.value.redraw;
    if (v.key !== "mortgage" || v.owner !== "joint" || r.amt !== 25500 || r.floor !== 20000 || r.held !== "parked" || v.value.limit !== 450000 || v.value.rate !== 6 || v.value.paceMonthly !== undefined && v.value.paceMonthly === 0) bad("saving a reading lost something: " + JSON.stringify(v)); if ((await sum()).join() !== "25500,4000,1400,20100") bad("the new reading does not show: " + await sum());
    await pg.setViewportSize({width: 384, height: 800}); await pg.waitForTimeout(150); if (await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) bad("sideways scroll on a phone"); await pg.locator("#reservecard").screenshot({path: `${out}/reserve-phone.png`}); await pg.setViewportSize({width: 1360, height: 900}); console.log("reserve: held money, payments ahead and a new reading work"); }
  { const bad = m => { fails++; console.log("CHOICES:", m); }; await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#longterm"); await pg.waitForSelector("#choices");
    const gone = () => pg.locator("#loan h2").textContent(), calls = () => pg.evaluate(() => window.__calls.length), g0 = await gone(), c0 = await calls();
    if (!/^The Home Loan Is Gone in \w+ \d{4} at Today's Repayments, or \w+ \d{4} with These Choices$/.test(await gone()) || !/not decisions: 60% of spare cash/.test(await pg.textContent("#rests"))) bad("no answer in the title: " + await gone()); if (await pg.locator("#keydates li.main").count() !== 1) bad("loan missing from the key dates");
    if (!/\$3,250$/.test(await pg.locator("#loan .figs > div").nth(1).textContent())) bad("latest weekly payment not used");
    const car = pg.locator("#choices tr:has-text('Replacing the car') .switch"); await car.click(); await pg.waitForTimeout(100);
    if (await gone() === g0 || !(await pg.locator("#trying").count()) || /Car replaced/.test(await pg.textContent("#keydates"))) bad("switching the car off changed nothing");
    await pg.locator("#choices").screenshot({path: `${out}/choices.png`}); await pg.screenshot({path: `${out}/choices-page.png`, fullPage: true});
    await pg.click("#trying button"); await pg.waitForTimeout(100); if (await gone() !== g0 || await pg.locator("#trying").count()) bad("did not go back to the plan"); if (await calls() !== c0) bad("trying something out saved something");
    await pg.setViewportSize({width: 384, height: 800}); await pg.waitForTimeout(150); if (await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) bad("sideways scroll on a phone"); await pg.locator("#choices").screenshot({path: `${out}/choices-phone.png`}); await pg.locator("#keydates").screenshot({path: `${out}/dates-phone.png`}); await pg.setViewportSize({width: 1360, height: 900});
    console.log("choices: effects, switches and key dates work, nothing saved"); }
  await pg.goto("http://localhost:8765/?who=kk#subscriptions"); await pg.waitForSelector("#yearsum"); if (/Subscriptions|Cash Check|Monthly Transfers|Overview|Plans/.test(await pg.innerText("header"))) { fails++; console.log("TABS: an old tab name is still there"); }   // KK 30 Dec 2026: tab removed, an old link opens This Year
  await pg.goto("http://localhost:8765/?who=kk#plans"); await pg.waitForSelector(".sctab");   // the old address
  { const rng = n => pg.locator(`.rail input[type=range][aria-label^="${n}"]`), put = async (n, v) => { await rng(n).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event("change")); }, v); await pg.waitForTimeout(150); }, title = () => pg.textContent("#loan h2");
    if (!(await rng("Extra a month").isDisabled())) { fails++; console.log("LONG TERM: the choices should need Edit first"); }
    await pg.click(".scacts button:has-text('Edit')"); const t0 = await title(); await put("Extra a month", 1500); const t1 = await title(); await put("Interest rate", 5); const t2 = await title();
    if (t0 === t1 || t1 === t2) { fails++; console.log("LONG TERM: a choice did not change the answer", t0, t1, t2); }
    await pg.click(".scacts button:has-text('Save')"); await pg.waitForTimeout(300);
    const saved = await pg.evaluate(() => Object.fromEntries(window.__calls.filter(c => c[0] === "hh_setting_save").map(c => [c[1].p.key, c[1].p.value])));
    if (!saved.mortgage || saved.mortgage.rate !== 5 || !saved.longterm || saved.longterm.top !== 1500 || "rate" in saved.longterm) { fails++; console.log("LONG TERM: rate and extra not saved where they belong", JSON.stringify(saved)); }
    await pg.click(".scacts button:has-text('Duplicate')"); await pg.waitForSelector(".scacts input");
    await pg.fill(".scacts input", "Pay off by 2035"); await pg.click(".scacts button:has-text('Save')"); await pg.waitForSelector(".sctab:has-text('Pay off by 2035')");
    console.log("scenario tabs:", (await pg.locator(".sctab").allTextContents()).join(" | "));
    await pg.click(".scacts button:has-text('Delete')"); await pg.click(".scacts button:has-text('Yes, delete')"); await pg.waitForTimeout(300);
    if ((await pg.locator(".sctab").count()) !== 1) { fails++; console.log("PLANS: delete did not remove the scenario"); } else console.log("scenarios: edit, save, duplicate, rename, delete work"); }
  await pg.goto("http://localhost:8765/?who=kk#spending"); await pg.waitForSelector(".fold.own-h");
  { const bad = m => { fails++; console.log("SPENDING LIST:", m); }, ln = () => pg.locator(".list button.ln").count(), grp = pg.locator(".fold.grp-h");
    await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#spending"); await pg.waitForSelector(".fold.grp-h");
    if (await pg.locator(".fold.grp-h[aria-expanded=true]").count()) bad("categories should start closed");
    if (await pg.locator(".list button.ln").first().getAttribute("aria-current") !== "true" || !(await pg.locator(".detail h2").isVisible())) bad("should open on the first account");
    await pg.setViewportSize({width: 384, height: 800}); if (!(await pg.locator(".list").isVisible()) || await pg.locator(".detail").isVisible()) bad("a phone should show the list first"); await pg.setViewportSize({width: 1360, height: 900});
    const names = await pg.evaluate(() => { const out = []; let cur = []; for (const e of document.querySelector(".list").children){ if (e.matches(".dir")){ out.push(cur); cur = []; } if (e.matches(".grp-h")) cur.push(e.children[0].lastChild.textContent); } out.push(cur); return out; });
    const mi = names.map(a => a.length > 0).lastIndexOf(true), mineOut = names.splice(mi, 1)[0] || []; if (mineOut.join() !== "Other,Fun") bad("Mine's saved category order not used " + JSON.stringify(mineOut));
    if (names.some(a => a.join() !== [...a].sort((x, y) => x.localeCompare(y)).join())) bad("categories not A to Z " + JSON.stringify(names));
    if (names.some(a => a.length === 1)) bad("a lone category still has a heading"); const n0 = await ln(); if (!n0) bad("lines of a lone category should show");
    const sums = await pg.evaluate(() => { const v = e => +e.lastElementChild.textContent.replace(/[$,]/g, ""), d = [...document.querySelectorAll(".list .dir")].map(v); return [v(document.querySelector(".own-h")), d[0] - d[1]]; });
    if (sums[0] !== 163800) bad("Joint net should leave out information-only interest, got " + sums[0]);
    if (Math.abs(sums[0] - sums[1]) > 1) bad("net is not in less out " + sums);
    await grp.first().click(); await pg.waitForTimeout(100); const n1 = await ln(); if (n1 <= n0) bad("category did not open");
    await grp.first().click(); await pg.waitForTimeout(100); if (await ln() !== n0) bad("category did not close");
    await pg.locator(".fold.own-h").first().click(); await pg.waitForTimeout(100); if (await ln() >= n0) bad("Joint did not fold");
    await pg.goto("http://localhost:8765/?who=kk#spending?line=4"); await pg.waitForSelector(".list button.ln[aria-current=true]");
    await pg.locator(".fold.grp-h[aria-expanded=true]").first().click(); await pg.waitForTimeout(100); if (await pg.locator(".list button.ln[aria-current=true]").count()) bad("the picked line's category can't be closed");
    if ((await pg.textContent("nav.tabs a[aria-current=page]")) !== "Actuals & Forecasts") bad("an old Spending link should open Actuals & Forecasts");
    if (!/^J120Groceries/.test(await pg.textContent(".detail h2"))) bad("line heading has no ID: " + await pg.textContent(".detail h2"));
    { const secs = await pg.evaluate(() => [...document.querySelectorAll(".list .dir")].map(d => d.textContent)); if (secs.filter(t => /^Transfersmoved, last 12 months$/.test(t)).length !== 2) bad("transfers section " + JSON.stringify(secs));
      await pg.goto("http://localhost:8765/?who=kk#budget?line=21"); await pg.waitForSelector(".xfernote"); if (!/J140 A allowance on Joint/.test(await pg.textContent(".xfernote"))) bad("other half: " + await pg.textContent(".xfernote")); if (await pg.locator(".detail input.money").count()) bad("a transfer still has a budget to fill in"); }
    // bill or allocation: shown, switched and saved per side; transfers and inflows have none
    { const sw = pg.locator(".typesw button[aria-pressed=true]"), saved = () => pg.evaluate(() => window.__calls.filter(c => c[0] === "hh_setting_save").map(c => c[1].p).pop());
      await pg.goto("http://localhost:8765/?who=kk#budget?line=5"); await pg.waitForSelector(".typesw"); if (await sw.textContent() !== "Bill") bad("rates should be a bill");
      await pg.click(".typesw button:has-text('Allocation')"); await pg.waitForTimeout(300); let v = await saved(); if (v.key !== "bills" || v.owner !== "joint" || v.value.list.join() !== "3,6" || "_by" in v.value || await sw.textContent() !== "Allocation") bad("switch to allocation " + JSON.stringify(v));
      await pg.goto("http://localhost:8765/?who=kk#budget?line=22"); await pg.waitForSelector(".typesw"); await pg.click(".typesw button:has-text('Bill')"); await pg.waitForTimeout(300); v = await saved(); if (v.key !== "mybills" || v.owner !== "kk" || v.value.list.join() !== "22") bad("a private account's type must stay on its own side " + JSON.stringify(v));
      await pg.goto("http://localhost:8765/?who=kk#budget?line=1"); await pg.waitForSelector(".detail .register"); if (await pg.locator(".typesw").count()) bad("income has no type"); console.log("bills and allocations: switch, save and sides work"); }
    // a share of pay is a transfer that counts: in Mine's inflows and net, with a budget, and only worked-out rows behind it
    await pg.goto("http://localhost:8765/?who=kk#budget?line=24"); await pg.waitForSelector(".detail .register");
    if (!(await pg.locator(".detail input.money").count())) bad("a share of pay has no budget to fill in");
    if (await pg.locator(".detail .register button:has-text('Change')").count()) bad("a worked-out row can be changed");
    { const mine = await pg.evaluate(() => { const a = [...document.querySelectorAll(".list > *")], i = a.findIndex(e => e.classList.contains("own-h") && /Mine/.test(e.textContent)); return a.slice(i).map(e => e.textContent); });
      if (!mine.some(t => /Cash Inflows\$6,000/.test(t)) || !/\$4,200/.test(mine[0])) bad("Mine should count the share of pay " + JSON.stringify(mine.slice(0, 6))); }
    await pg.goto("http://localhost:8765/?who=kk#transactions?q=passed on"); await pg.waitForSelector("main .filters"); if (await pg.locator("main table tbody tr").count()) bad("a worked-out row is listed as a bank transaction");
    await pg.goto("http://localhost:8765/?who=kk#transactions?q=j120"); await pg.waitForSelector("main table tbody tr");
    if (!/^[1-9]/.test(await pg.evaluate(() => [...document.querySelectorAll("main p")].map(p => p.textContent).find(t => /transactions? ·/.test(t)) || ""))) bad("searching a line ID finds nothing");
    if (!(await pg.locator("main table select option", {hasText: "J120 Groceries"}).count())) bad("pickers have no IDs");
    console.log("spending list: closed at first, A to Z, totals agree, opens and closes"); }
  await pg.goto("http://localhost:8765/?who=kk#transactions?q=woolworths"); await pg.waitForSelector("main table");
  { const bad = m => { fails++; console.log("SPLIT:", m); };
    await pg.locator("main button:has-text('Split')").first().click(); await pg.waitForSelector(".spliteditor");
    const save = pg.locator(".spliteditor button:has-text('Save split')");
    if (!(await save.isDisabled())) bad("can save with nothing entered");
    const total = parseFloat((await pg.textContent(".spliteditor strong")).replace(/[^\d.]/g, ""));
    await pg.locator(".splitpart input").first().fill("5.10");
    const rest = parseFloat(await pg.locator(".splitpart input").nth(1).inputValue());
    if (Math.abs(rest - (total - 5.1)) > 0.001) bad(`rest not filled in: ${rest} of ${total}`);
    await pg.locator(".splitpart select").first().selectOption("4"); await pg.locator(".splitpart select").nth(1).selectOption("4");
    if (!(await save.isDisabled())) bad("two parts on one line allowed");
    await pg.locator(".splitpart select").nth(1).selectOption("22");
    await pg.locator(".splitpart input").nth(1).fill("1"); if (!(await save.isDisabled())) bad("wrong total allowed");
    await pg.locator(".splitpart input").nth(1).fill(String(rest)); await save.click(); await pg.waitForTimeout(300);
    const c = await pg.evaluate(() => window.__calls.filter(x => x[0] === "hh_split_save").map(x => x[1].p));
    if (c.length !== 1 || c[0].parts.length !== 2 || c[0].parts[0].amount !== 5.1 || c[0].parts[1].line !== 22) bad("save sent " + JSON.stringify(c));
    await pg.goto("http://localhost:8765/?who=kk#transactions?q=split shop"); await pg.waitForSelector("button:has-text('Edit split')");
    await pg.locator("button:has-text('Edit split')").first().click();
    if (await pg.locator(".splitpart").count() !== 2 || await pg.locator(".spliteditor").count() !== 1) bad("edit did not open the two parts once");
    await pg.click(".spliteditor button:has-text('Undo the split')"); await pg.waitForTimeout(200);
    if (!(await pg.evaluate(() => window.__calls.some(x => x[0] === "hh_set_line" && x[1].p.txn === 8001 && x[1].p.line === null)))) bad("undo not sent");
    await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=b#transactions?q=split shop"); await pg.waitForSelector("main table");
    const t = await pg.textContent("main table"); if (!/Part of a split purchase/.test(t) || /Edit split|100\.00|40\.00/.test(t)) bad("second person sees too much: " + t.slice(0, 200));
    for (const w of [384, 720]) { await pg.setViewportSize({width: w, height: 800}); await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#transactions?q=split shop"); await pg.locator("button:has-text('Edit split')").first().click(); await pg.waitForTimeout(150);
      const sw = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (sw > 1) bad(`sideways scroll ${sw}px at ${w}`);
      if (await pg.evaluate(() => [...document.querySelectorAll(".spliteditor input, .spliteditor button")].some(e => e.getBoundingClientRect().right > innerWidth - 8))) bad(`editor cut off at ${w}`);
      await pg.screenshot({path: `${out}/split-${w}.png`}); }
    await pg.setViewportSize({width: 1360, height: 900}); await pg.waitForTimeout(100); await pg.screenshot({path: `${out}/split-1360.png`});
    console.log("split: rest filled in, wrong totals refused, edit, undo and the second person's view checked"); }
  await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#spending?line=4"); await pg.waitForSelector(".register table");
  { const bad = m => { fails++; console.log("REGISTER:", m); }, reg = pg.locator(".register");
    const head = await reg.locator("p").first().textContent(), n = +head.match(/^\d+/)[0], rows = () => reg.locator("tbody tr").count();
    if (await rows() !== 50) bad("should start with 50 rows, has " + await rows());
    { const col = async i => (await reg.locator(`tbody tr td:nth-child(${i})`).allTextContents()), amt = async () => (await col(4)).map(t => Math.abs(+t.replace(/[^\d.]/g, ""))), press = k => reg.locator(`[data-sort=${k}]`).click(), ok = (a, f) => a.every((x, i) => !i || f(a[i - 1], x));
      const first = (await col(1))[0]; await press("amt"); const big = await amt(); if (!ok(big, (a, b) => a >= b)) bad("amount: biggest is not first");
      await press("amt"); const small = await amt(); if (!ok(small, (a, b) => a <= b) || small[0] >= big[0]) bad("amount does not reverse, or sorts only the rows on screen");
      await press("payee"); const p = await reg.locator("tbody td.payee").evaluateAll(x => x.map(e => (e.querySelector(".bought") || e).textContent.toLowerCase())); if (!ok(p, (a, b) => a.localeCompare(b, "en", {numeric: true}) <= 0)) bad("payee is not A to Z");
      await pg.screenshot({path: `${out}/register-sorted.png`});
      if (await reg.locator("th[aria-sort=ascending]").count() !== 1) bad("the sorted heading is not marked");
      await press("date"); if ((await col(1))[0] !== first) bad("date does not go back to newest first"); }
    await reg.locator("button:has-text('Show more')").click(); if (await rows() !== n) bad(`says ${n}, shows ${await rows()}`);
    if (/HOBBY SHOP/.test(await reg.textContent())) bad("another line's transactions are showing");
    if (!(await pg.evaluate(() => document.querySelector(".detail .card").lastElementChild.classList.contains("register")))) bad("not at the bottom");
    await reg.locator("button:has-text('Change')").nth(1).click();
    await reg.locator("tbody select[aria-label=Line]").first().selectOption("11"); await pg.waitForTimeout(300);
    if (!(await pg.evaluate(() => window.__calls.some(x => x[0] === "hh_set_line" && x[1].p.line === 11)))) bad("moving a transaction was not sent");
    if (!(await reg.locator("button:has-text('Split')").count())) await reg.locator("button:has-text('Change')").nth(1).click();
    await reg.locator("button:has-text('Split')").first().click(); if (await reg.locator(".spliteditor").count() !== 1) bad("split did not open"); await pg.click(".spliteditor button:has-text('Cancel')");
    for (const w of [384, 720, 1360]) { await pg.setViewportSize({width: w, height: 900}); await reg.scrollIntoViewIfNeeded(); await pg.evaluate(() => document.querySelector(".register").scrollIntoView()); await pg.waitForTimeout(100); await pg.screenshot({path: `${out}/register-${w}.png`}); 
      const cut = await pg.evaluate(() => { const c = document.querySelector(".detail").getBoundingClientRect(), x = document.querySelector(".register table").getBoundingClientRect(); return Math.round(x.right - c.right); }); if (cut > 0) bad(`table runs ${cut}px past the card at ${w}`); }
    await pg.setViewportSize({width: 1360, height: 900});
    console.log("register:", head); }
  await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#budget?line=4"); await pg.waitForSelector(".register table");
  { const bad = m => { fails++; console.log("DETAILS:", m); }, reg = pg.locator(".register"), t = await reg.textContent();
    if (!/Two blue teapots/.test(t) || !/Likely match/.test(t)) bad("descriptions missing from the register");
    if (await reg.locator("td.payee a").count() !== 1 || await reg.locator("a[href^=javascript]").count()) bad("only the https email link should show");
    await reg.locator("button:has-text('Change')").first().click();
    await reg.locator(".detailbox input").fill("Birthday cake"); await reg.locator(".detailbox input").press("Tab"); await pg.waitForTimeout(300);
    if (!(await pg.evaluate(() => window.__calls.some(x => x[0] === "hh_detail_save" && x[1].p.detail === "Birthday cake")))) bad("typed description not sent");
    await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#transactions?q=teapots"); await pg.waitForSelector("main table");
    if (await pg.locator("main table tbody tr").count() !== 1) bad("search does not find the description");
    await pg.locator("button:has-text('Edit description')").click(); if (await pg.locator(".detailbox input").count() !== 1) bad("description box did not open");
    await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=b#transactions"); await pg.waitForSelector("main .filters");
    if (/teapots/.test(await pg.textContent("main"))) bad("second person sees a description");
    for (const w of [384, 720, 1360]) { await pg.setViewportSize({width: w, height: 900}); await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#transactions"); await pg.waitForSelector("main .filters");
      if (await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) bad("sideways scroll at " + w); await pg.screenshot({path: `${out}/details-${w}.png`}); }
    console.log("descriptions: register, search, typing and privacy checked"); }
  await pg.goto("about:blank"); await pg.goto("http://localhost:8765/?who=kk#budget?line=4"); await pg.waitForSelector(".register table");
  { const bad = m => { fails++; console.log("REFRESH:", m); };
    const loads = () => pg.evaluate(() => window.__calls.filter(x => x[0] === "hh_load").length), was = await loads();
    await pg.click("#refresh"); await pg.waitForFunction(() => /Updated/.test(document.querySelector("#stamp").textContent), null, {timeout: 4000}).catch(() => bad("no Updated stamp"));
    if (await loads() !== was + 1) bad(`loaded ${await loads() - was} times`);
    await pg.waitForFunction(() => !document.querySelector("#refresh").disabled); if (!/line=4/.test(pg.url()) || !(await pg.locator(".register table").count())) bad("lost its place");
    for (const w of [384, 720, 1360]) { await pg.setViewportSize({width: w, height: 900}); await pg.waitForTimeout(100);
      const g = await pg.evaluate(() => { const r = document.querySelector("#refresh").getBoundingClientRect(), s = document.querySelector("#sides").getBoundingClientRect(); return {right: r.right <= innerWidth, side: document.documentElement.scrollWidth - innerWidth, row: Math.abs((r.top + r.bottom) - (s.top + s.bottom)) < 12}; });
      if (!g.right || g.side > 1 || !g.row) bad(`layout at ${w}: ${JSON.stringify(g)}`); await pg.screenshot({path: `${out}/refresh-${w}.png`, clip: {x: 0, y: 0, width: w, height: 200}}); }
    console.log("refresh: loads once, keeps its place, fits the bar"); }
  await pg.goto("http://localhost:8765/?test=1&who=kk#overview"); await pg.waitForSelector("#yearsum");
  if (!(await pg.isVisible("#testflag"))) { fails++; console.log("TEST MODE: no label"); }
  await ctx.close();
  });
  await Promise.all([1, 2, 3, 4].map(async () => { while (jobs.length) await jobs.shift()(); }));
  await b.close(); srv.close();
  console.log(errors.length ? "ERRORS:\n" + [...new Set(errors)].join("\n") : "no page errors"); console.log(fails ? `${fails} FAILED` : "all checks passed");
  process.exit(fails || errors.length ? 1 : 0);
})();
