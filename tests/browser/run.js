// Browser check with made-up data. Run: node tests/browser/run.js  (serves this folder, swaps the Supabase library for the stand-in)
const {chromium} = require("playwright"); const http = require("http"); const fs = require("fs"); const path = require("path");
const root = path.resolve(__dirname, "../.."); const out = process.argv[2] || "/tmp/numbat-shots";
fs.mkdirSync(out, {recursive: true});
const types = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  if (p === "/vendor/supabase.js") p = "/tests/browser/fake-supabase.js";
  const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, {"content-type": types[path.extname(f)] || "text/plain"}); fs.createReadStream(f).pipe(r); }).listen(8765);
(async () => {
  const b = await chromium.launch(); const errors = []; let fails = 0;
  const views = ["overview", "spending?line=4", "spending?line=7", "transactions", "subscriptions", "plans", "mortgage", "longterm"];
  for (const [w, hgt] of [[384, 800], [720, 900], [1360, 900]]) for (const scheme of ["light", "dark"]) for (const who of ["kk", "b"]) {
    if (who === "b" && (scheme === "dark" || w === 720)) continue;
    const ctx = await b.newContext({viewport: {width: w, height: hgt}, colorScheme: scheme}); const pg = await ctx.newPage();
    pg.on("pageerror", e => errors.push(`${w} ${scheme} ${who}: ${e.message}`));
    pg.on("console", m => { if (m.type() === "error") errors.push(`${w} ${scheme} ${who} console: ${m.text()}`); });
    for (const v of views) {
      await pg.goto(`http://localhost:8765/?who=${who}#${v}`); await pg.waitForFunction(() => document.querySelector("main .card, main .tiles"), null, {timeout: 5000});
      await pg.waitForTimeout(150);
      const sw = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (sw > 1) { fails++; console.log(`SIDEWAYS SCROLL ${sw}px at ${w} ${scheme} ${who} ${v}`); }
      if (scheme === "light" || w === 1360) await pg.screenshot({path: `${out}/${who}-${w}-${scheme}-${v.replace(/\W+/g, "_")}.png`, fullPage: w !== 1360});
    }
    if (who === "b") { const txt = await pg.evaluate(() => document.body.innerText); if (/My everyday|Hobby shop|HOBBY SHOP/.test(txt)) { fails++; console.log("PRIVACY: private data visible to the second person"); } const sides = await pg.isVisible("#sides"); if (sides) { fails++; console.log("PRIVACY: side buttons shown to the second person"); } }
    await ctx.close();
  }
  // interactions at desktop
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
  await pg.goto("http://localhost:8765/?who=kk#subscriptions"); await pg.waitForSelector("main table");
  { const txt = await pg.textContent("main"); if (!/STREAMFLIX/.test(txt) || !/Up from \$18\.99/.test(txt)) { fails++; console.log("subscriptions: STREAMFLIX or its price rise missing"); }
    await pg.click("main tr:has-text('STREAMFLIX') button:has-text('Hide')"); await pg.waitForSelector("details:has-text('hidden as not a subscription')");
    const after = await pg.textContent("main table tbody"); if (/STREAMFLIX/.test(after)) { fails++; console.log("subscriptions: hide did not work"); } else console.log("subscriptions: found, price rise flagged, hide works"); }
  await pg.goto("http://localhost:8765/?who=kk#plans"); await pg.waitForSelector(".switch");
  const before = await pg.textContent(".tiles .tile .val"); await pg.click(".switch"); await pg.waitForTimeout(300);
  const after = await pg.textContent(".tiles .tile .val"); console.log("lowest point with plan on/off:", before, "->", after);
  await pg.goto("http://localhost:8765/?who=kk#mortgage"); await pg.waitForSelector("input.money");
  await pg.fill("input.money", "500"); await pg.keyboard.press("Tab"); await pg.waitForTimeout(200);
  console.log("mortgage what-if:", (await pg.textContent("main .card p")).slice(0, 160));
  await pg.goto("http://localhost:8765/?test=1&who=kk#overview"); await pg.waitForSelector(".tiles");
  if (!(await pg.isVisible("#testflag"))) { fails++; console.log("TEST MODE: no label"); }
  await ctx.close(); await b.close(); srv.close();
  console.log(errors.length ? "ERRORS:\n" + [...new Set(errors)].join("\n") : "no page errors"); console.log(fails ? `${fails} FAILED` : "all checks passed");
  process.exit(fails || errors.length ? 1 : 0);
})();
