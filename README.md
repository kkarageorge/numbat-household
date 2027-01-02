# Numbat (household)

A cash flow website for two people: one shared ("Joint") side they both see and edit, and a private side ("Mine") that only its owner can see. It replaces a joint expenses spreadsheet with a view of the year, a 12-month forecast and a long-term home loan model.

**This repository holds code only.** There are no names, figures, payees or account names here. All data and settings live in a Supabase database behind sign-in. Screenshots and tests use made-up data.

## How privacy works
- People sign in with an email link. The page then calls only `hh_` database functions (Postgres `security definer`).
- Each function looks up who is calling from the sign-in email (`hh_access`) and returns only the Joint side plus that person's own side. The page never decides what someone may see, so the private side never reaches the other person's browser.
- Every `hh_` table has row-level security on and no table rights for signed-in or signed-out users. Direct table reads fail.
- A privacy test (run as a stand-in second person, a stranger and a signed-out visitor; it rolls itself back) proves this. It and the database migrations are kept privately, because they name accounts.

## Screens
This Year (are we on track: opening balance, money in and out and closing balance on All, what is left over on the other two, spending against forecast by category, goals, big bills; a month, the year to date or the full year) · Actuals & Forecasts (each line's forecast, rationale and last 12 months of transactions) · Bank Accounts (how each pay is split across the accounts) · Liquidity Check (whether any account runs short) · Long Term (when the home loan is gone, the choices that change it, income by year; Super on Mine). Old links to `#overview`, `#plans`, `#mortgage` and `#super` still work. The name for money moved out on This Year is the joint setting `year` (`moved`: `all`, `joint`, `mine`).

Add `?test=1` to the address for test mode: every change runs through the real database functions inside a transaction that is always undone, so nothing is kept.

## Files
| File | What it does |
|---|---|
| `index.html` | Page and styles (Arial, light and dark, 384 px phone to laptop) |
| `host.js` | Sign-in and calls to the database functions; test mode |
| `app.js` | The screens |
| `calc.js` | Forecast sums: months, bill matching, balance line, lowest point, allowance split, loan payoff |
| `longterm.js` | Long-term model (Australian resident tax, Medicare, HECS) |
| `super.js` | Super sums: room left, cost after tax, super against the loan |
| `sw.js`, `manifest.webmanifest`, `icons/` | Install as an app; offline shell only (data is never cached) |
| `vendor/supabase.js` | Supabase browser library, kept here so it can't change by itself |
| `tests/` | `node tests/calc.test.js`, `node tests/super.test.js`, `node tests/browser/run.js` (Playwright, made-up data) |

## Numbat for Android
The app is a thin shell (`android/`) around a phone page (`phone/`, live at `/numbat-household/phone/`), so most changes reach the phone by publishing the page. It calls the same `hh_` functions as the site, so the same privacy rules apply, and it keeps no spending data on the phone.
- **This Week** counts purchases against the weekly limits written in an account's rationale. A limit is a line such as `- 5 lunches at $20: $100` in a rationale that mentions a week or a weekend. Changing the rationale changes the limit. Each purchase goes to the item closest in price unless it is picked by hand.
- **To Check** lists purchases not sorted yet, or placed only by the bank's own category at a new shop. Marking an account "Actuals verified" confirms its purchases up to that day, so they don't show again. **This Month** compares spending with the forecast.
- Private settings on the owner's own side: `meals` (`picks`: transaction id to item name) and, optional, `ask` (`list` of `id`, `q`, `line`: questions to show in To Check).
- Links from other apps (the web page takes the same words after `phone/#`): `numbat://week` (`?w=2027-01-04` for that week, `side=joint` for the joint accounts), `numbat://check`, `numbat://month` (`?side=mine` or `joint`, `&m=2027-01`), `numbat://account?code=M205` (`&m=`), `numbat://all?q=words`. Anything else opens This Week. Back returns to the app the link came from.
- Files: `phone/week.js` (sums), `phone/app.js` (screens), `phone/host.js` (sign-in and calls). Tests: `node tests/week.test.js`, `node tests/browser/phone.js`.
- `.github/workflows/android.yml` builds the app and starts it on an emulator. On `main` it signs the app with `android/upload-key.p12`, locked by the repository secret `ANDROID_KEY_PASSWORD`, and publishes it to the release `android`, where the app finds its updates. Without the secret it only builds a test copy.

## Bills and Allocations
Every spending account is one of two types. A Bill is a committed cost: with a due month and no payment, it is late. An Allocation is money set aside: never late. Spending is compared over the year to date, and money not spent carries forward to 31 December, so Liquidity Check still keeps it. The Bills are listed by line id in the setting `bills` (joint) and `mybills` (private side); `from` is the first month money carries from. Anything not listed is an Allocation.

## Super
The strategy at the top of Long Term is the joint setting `strategy`; without it the section does not show. The words are stored, and every figure is worked out by `longterm.js` when the page opens: `title`, `lead`, `until` (last year shown), `lt` (changes to the `longterm` setting), `phases` (`from`, `to`, `name`, `text`), `routes` and `risks` (`name`, `patch`, and `plan` on the suggested route), `routesText`, `risksText`, `dates` ([when, what]), `basis`.

Rainy Day Reserve at the top of Long Term (link `#reserve`), and the card in the Loan Tool that looks ahead, need `redraw` in the joint setting `mortgage`: `amt` (what the bank showed), `bal` (the loan balance then), `at` (date) `floor` (the least to keep), `held` (a word in the loan's rows that marks money only parked there) and `paid` (the words that mark the regular repayment). Reserve = redraw less held money, less payments made since the last interest charge, up to one monthly repayment. Without `redraw` neither card shows.

An extra child is `kid: {born: year}` in any long-term settings: a year's leave and a year's delay to the second person's pay steps, child care less the subsidy, everyday costs, and school at the first child's fees. The amounts are public figures in `KID` in `longterm.js`.

The Super section on Long Term shows on Mine only. Its figures are the private setting `super` on the owner's own side: `fy`, `cap`, `balance`, `balanceAt`, `gross`, `deductions`, `employer`, `carry` ([financial year end, unused amount]), `planned`, `ret`, `years`, `source`, `todo`. Never save it as `joint`. Link: `#super`.

## Release and roll back
- Pushing to `main` publishes on GitHub Pages within a few minutes. Work on a branch and open a pull request.
- If any file in the `SHELL` list of `sw.js` changes, raise the `CACHE` number in the same commit.
- Database changes go in a new numbered migration (kept privately), applied before the page that needs them, and written so the old page still works.
- To roll back: `git revert` the commit, raise `CACHE`, push, then open the site and check. Reverting code does not undo data changes.

See `docs/maintenance.md` for the nightly job, adding a person or account, and checks to run.
