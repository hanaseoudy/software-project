# Final evaluation data (Seed List)

Scripts that prepare every row of the Seed List in `SP1_Final_Evaluation_Student_Pack.xlsx`.
D is the evaluation date (2026-12-12); all dates are relative to it.

| Script | What it does | Writes to |
|---|---|---|
| `evaluation.backup` | Exports every collection to Extended JSON files (read-only) | a local folder |
| `evaluation.seed` (part 1) | Accounts, hotels, itineraries, blog, reports, audit log; with `--with-money` also airlines, flights, rooms | database |
| `e2e/evaluation/bookings.spec.ts` (part 2) | Bookings paid with Stripe **test** cards through the deployed site, real cancellations (refunds), holds that expire, RV1 reviews | deployed site |
| `evaluation.finish` (part 3) | Tags the bookings with their Seed List IDs, moves completed stays and F6 into the past, adds REP3 and U1's notifications, checks every row | database |
| `evaluation.reapply` | Right before the slot: U4 lock, S1 inactive session, HOLD-F5, today's FX rates | database + deployed site |

## Safety rules (all scripts)

- **Dry run by default**: nothing is written without `--apply`.
- **Never delete** anything. Every record the seed creates carries `evalSeedId` (its Seed List ID). Running a script again finds its own records by that tag and restores the seeded values ("reset"); it never creates duplicates.
- If an existing record that the seed did not create uses the same key (email, airline code, hotel name, room number...), the seed **stops before writing anything** and names the record.
- `--apply` first checks every row (a full dry run) and writes nothing if any row fails.
- Part 2 only books rows that part 3 reports as `missing`, so it never pays twice.
- Payments and refunds go through the app and Stripe **test mode** only (card 4242...).
- The shared password is kept in the `--secrets` file (created on the first `--apply`, outside the repository) and is never printed.

## Order (PowerShell, from `backend/`)

```powershell
npm run build
$out = "$env:USERPROFILE\Downloads\evaluation"   # local files, never committed
New-Item -ItemType Directory -Force $out | Out-Null

# 1. Backup (read-only)
node --env-file=.env dist/evaluation/evaluation.backup.js --out "$out\backups"

# 2. Reference data: adds Luxor / LXR, keeps every official record and ID
npm run seed:reference

# 3. Part 1, currency-free rows (dry run first, then --apply)
node --env-file=.env dist/evaluation/evaluation.seed.js --date 2026-12-12 --secrets "$out\secrets.json"
node --env-file=.env dist/evaluation/evaluation.seed.js --date 2026-12-12 --secrets "$out\secrets.json" `
  --accounts-out "$out\Evaluation_Accounts.md" --ids-out "$out\ids.json" --apply

# --- money rows (the team kept USD as the platform currency) ---

# 4. Part 1 again with the money rows
node --env-file=.env dist/evaluation/evaluation.seed.js --date 2026-12-12 --secrets "$out\secrets.json" `
  --accounts-out "$out\Evaluation_Accounts.md" --ids-out "$out\ids.json" --with-money --apply

# 5. Part 3 status, then part 2 (books and pays on the deployed site)
node --env-file=.env dist/evaluation/evaluation.finish.js --date 2026-12-12 --status-out "$out\status.json"
cd ..\e2e
$env:EVAL_IDS="$out\ids.json"; $env:EVAL_STATUS="$out\status.json"; $env:EVAL_SECRETS="$out\secrets.json"
npx playwright test --config evaluation.config.ts
cd ..\backend

# 6. Part 3 --apply (moves completed stays / F6 to the past), then part 2 again (cancellations, reviews),
#    then part 3 --apply again (REP3). Repeat 5-6 until part 3 shows no TODO / PROBLEM.
node --env-file=.env dist/evaluation/evaluation.finish.js --date 2026-12-12 --status-out "$out\status.json" --apply
```

FB7 and HB3 turn Expired 10 minutes after part 2 holds them (the app's expiry job cancels their PaymentIntents).

## On the day (about 12:40 for a 13:00 slot)

```powershell
# U4 lock, today's FX rates; log in as U2 in the evaluation browser first, then the S1 session
node --env-file=.env dist/evaluation/evaluation.reapply.js --api https://<backend>/api --secrets "$out\secrets.json" --only lock,fx,session --apply
# HOLD-F5: right before FLT-S08 (holds last 10 minutes)
node --env-file=.env dist/evaluation/evaluation.reapply.js --api https://<backend>/api --secrets "$out\secrets.json" --only hold --apply
# FXF (ITN-S05), when the evaluator asks for the FX failure: on Render set FX_RATES_API_URL to
# https://127.0.0.1:9/latest and "Save and deploy"; when it is live, run:
node --env-file=.env dist/evaluation/evaluation.reapply.js --api https://<backend>/api --secrets "$out\secrets.json" --only fxfail --apply
# Open I5's budget: "cached fallback". Then set FX_RATES_API_URL back to https://api.fxratesapi.com/latest and
# "Save and deploy"; the next budget fetches fresh rates.
```

## After the evaluation (reset)

Run steps 4-6 again: the seed restores every seeded record, part 2 re-books rows that were cancelled during the
evaluation (e.g. FB3, FB5, HB4), and part 3 re-checks everything. Records created by the evaluator (new accounts,
bookings, posts) are left alone; removing them needs approval.
