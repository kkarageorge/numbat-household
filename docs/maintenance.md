# Maintenance guide

## Every night (automatic)
- The bank feed sync runs first (PocketSmith into `personal_transactions`).
- At 19:55 UTC (3:55 am Perth) the cron job `numbat-household-nightly` runs `hh_nightly()`. It re-sorts every transaction onto a line (`hh_classify`) and saves its checks in `hh_meta` under `nightly`: last sync time, transactions not sorted in the last 90 days, pending rows older than 14 days, and any account with recent transactions that Numbat does not know about.
- The page also re-sorts on open if the bank data is newer than the last sort, and shows a banner when the bank data is more than 2 days old or when transactions are not sorted.

## How transactions are sorted (first match wins)
1. Split by hand (`hh_split`): the parts add up to the bank amount and can sit on Joint or private lines. A person sees only the parts on their own sides, and only someone who can see every part can change the split. If the bank later changes the amount, the split is ignored. Otherwise, moved by hand (`hh_override`).
2. A move between two of our own accounts: equal and opposite amounts in two accounts within 3 days. If both accounts are on the same side it is not spending. If they are on different sides, each side sees it as money in or out on its transfer line.
3. Rows on the loan account.
4. Rules (`hh_rule`), lowest priority number first: payee rules, then bank category rules, then the own-transfer fallback.
5. Otherwise "Not sorted yet" for that account's side.

Only posted rows with a non-zero amount count. Pending rows from the last 14 days are shown apart and never counted.

## Common jobs
- **Add a person**: only after they have agreed to what they will see. Insert a row in `hh_access` (email in lower case, name, and the key of their own private side). Their email must also exist as a Supabase Auth user (sign-up by strangers is off): invite them from the Supabase dashboard (Authentication, Users, Invite).
- **New bank account**: add a row to `hh_account` with its side (a person's side key, or `joint`) and role (`cash`, `card`, `savings`, `loan`, `hidden`). Until then the nightly check counts it under `newAccounts`.
- **A payee keeps landing in the wrong line**: move one transaction on the Transactions screen and tick "always do this for this payee". That adds a rule at priority 50.
- **Figures in settings** (tax set aside, loan rate, long-term model): change them on the Mortgage and Long-term screens; they are stored in `hh_setting`, one row per side and key.

## Checks after any database change
1. Run the privacy test (kept with the private database files, not in this repository) in the SQL editor: every row must be `true`.
2. Run the Supabase security advisor.
3. `node tests/calc.test.js` and `node tests/browser/run.js`.

## Things not to do
- Never write to the bank feed or any bank. The app reads `personal_transactions` and writes only its own `hh_` tables.
- Never put real figures, names or payees in this repository or its screenshots.
- Only the publishable Supabase key may appear in page code.
