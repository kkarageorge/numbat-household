// The countable half of KK's visual hierarchy rules, measured on the rendered page (29 Dec 2026). Returns a list of failures.
// Chart text sits in an SVG that scales, so sizes there are not counted.
module.exports = () => {
  const bad = [], root = getComputedStyle(document.documentElement), hex = n => { const d = document.createElement("i"); d.style.color = `var(${n})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
  const num = c => { const m = c.match(/[\d.]+/g).map(Number); return m.length > 3 ? m : [...m, 1]; }, lum = ([r, g, b]) => { const f = v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const behind = e => { for (; e; e = e.parentElement){ const c = num(getComputedStyle(e).backgroundColor); if (c[3] > 0.99) return c; } return [255, 255, 255, 1]; };
  const own = e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()), name = e => `${e.tagName.toLowerCase()}.${String(e.className).split(" ").join(".")} "${e.textContent.trim().slice(0, 24)}"`;
  const els = [...document.querySelectorAll("body *")].filter(e => !e.closest("svg,script,style,option") && own(e) && e.offsetParent), action = hex("--action"), quiet = hex("--quiet"), px = n => root.getPropertyValue(n).trim(), sizes = ["--t-main", "--t-body", "--t-quiet"].map(px);
  const allowed = ["--ink", "--quiet", "--action", "--danger", "--ok", "--on-action", "--on-ok", "--on-flag", "--card"].map(hex);
  for (const e of els){ const c = getComputedStyle(e), f = num(c.color), g = behind(e), a = lum(f), b = lum(g), off = e.closest(":disabled") || e.querySelector(":disabled");
    if (!sizes.includes(c.fontSize)) bad.push(`text size ${c.fontSize} on ${name(e)}`);
    if (!["400", "700"].includes(c.fontWeight)) bad.push(`weight ${c.fontWeight} on ${name(e)}`);
    if (!allowed.includes(c.color)) bad.push(`colour ${c.color} is not a text token on ${name(e)}`);
    if (!off && (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 4.5) bad.push(`contrast ${((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1)} on ${name(e)}`);
    if (c.color === quiet && c.fontWeight === "700") bad.push(`quiet text in bold on ${name(e)}`);
    if (c.color === action && !e.closest("a,button")) bad.push(`action colour on something that is not a link or button: ${name(e)}`); }
  for (const t of document.querySelectorAll("table")){ const n = new Set([...t.querySelectorAll("*")].filter(e => els.includes(e) && !e.closest("a,.btn.quiet")).map(e => getComputedStyle(e).color)); if (n.size > 3) bad.push(`${n.size} text colours in a table, links aside: ${[...n].join(" ")}`); }
  for (const c of document.querySelectorAll(".card")){ const m = [...c.querySelectorAll("h2")].filter(e => e.offsetParent).length; if (m > 1) bad.push(`${m} main titles in one card: ${name(c.querySelector("h2"))}`); }
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (tw.nextNode()) if (/^(null|undefined|NaN)$/.test(tw.currentNode.data.trim()) && !tw.currentNode.parentElement.closest("script,style")) bad.push(`the word "${tw.currentNode.data.trim()}" is printed on the page`);
  return [...new Set(bad)];
};
