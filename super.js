/* Numbat household: super sums. What an extra before-tax contribution costs, what lands in super, and how that compares
   with putting the same real cost on the home loan. Every figure comes from the private setting "super"; this file holds
   only public Australian rules (15% contributions tax, extra 15% over the high-income line, five-year carry-forward). */
(function (root) {
"use strict";
const taxM = (typeof module !== "undefined" ? require("./longterm.js") : root.NumbatLong).taxM;
const n = v => +v || 0;
/* The room left this financial year. The year's own cap fills first (employer super included), then the oldest carry-forward.
   carry = [[financial year end, unused amount]]; an amount can be used for five years, so this year's last chance is fy - 5. */
function room(S){
  const carry = (S.carry || []).map(([y, a]) => ({y: n(y), a: n(a)})).filter(c => c.a > 0 && c.y >= S.fy - 5 && c.y < S.fy).sort((a, b) => a.y - b.y);
  const over = Math.max(0, n(S.employer) - n(S.cap)), capLeft = Math.max(0, n(S.cap) - n(S.employer));
  const total = Math.max(0, capLeft + carry.reduce((s, c) => s + c.a, 0) - over);
  const expiring = Math.max(0, carry.filter(c => c.y === S.fy - 5).reduce((s, c) => s + c.a, 0) - over);
  return {carry, capLeft, total, expiring, useExpiring: expiring > 0 ? capLeft + expiring : 0};
}
/* x = extra put in from take-home pay and claimed as a tax deduction. Claiming it lowers taxable income by as much as it raises
   contributions, so the high-income test (income + contributions) does not move; only the amount it can apply to does. */
function effect(S, x, loanRate){
  x = Math.max(0, n(x));
  const R = room(S), taxable = Math.max(0, n(S.gross) - n(S.deductions)), refund = taxM(taxable) - taxM(Math.max(0, taxable - x));
  const above = Math.max(0, taxable + n(S.employer) - n(S.highIncome || 250000)), hi = c => 0.15 * Math.min(above, c);
  const highTax = hi(n(S.employer) + x) - hi(n(S.employer)), cost = x - refund + highTax, lands = x * 0.85;
  const yrs = n(S.years) || 20, grow = r => Math.pow(1 + r / 100, yrs);
  return {x, refund, highTax, cost, lands, over: Math.max(0, x - R.total), lost: Math.max(0, R.expiring - Math.max(0, x - R.capLeft)),
    inSuper: lands * grow(n(S.ret)), onLoan: cost * grow(n(loanRate)), years: yrs,
    breakEven: cost > 0 && lands > 0 ? ((1 + n(loanRate) / 100) / Math.pow(lands / cost, 1 / yrs) - 1) * 100 : null};
}
const api = {room, effect};
if (typeof module !== "undefined") module.exports = api; else root.NumbatSuper = api;
})(typeof window !== "undefined" ? window : globalThis);
