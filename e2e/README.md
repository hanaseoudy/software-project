# Playwright requirement tests

Browser tests for the requirements in `docs/requirments/Final_ SP1_Reviewed_Requirements.xlsx`.
Every test title starts with its requirement ID (for example `FLT-22: ...`).

## Setup

```powershell
cd e2e
npm install
npx playwright install chromium
copy .env.example .env   # then fill in TEST accounts only
```

`E2E_BASE_URL` can be the local frontend or the deployed site.

## Run

```powershell
npm test                                   # everything
npx playwright test tests/flights.spec.ts  # one module
npx playwright test --grep "HTL-18"        # one requirement
npm run report                             # open the HTML report
npm run coverage                           # requirement IDs without a test
```

## Test data

The tests use the website and API like real users; they never connect to the database.
On the first run they create their own data, named "E2E ...": an airline, a hotel, their moderators,
flights and rooms (`support/world.ts`, cached in `.auth/world.json` for 12 hours).
Bookings are paid with Stripe test cards. Posts and itineraries a test creates are deleted at the end.

## Not covered

- ITN requirements: waiting for the itinerary pages.
- Emails (ACC-02, ACC-07, GEN-01-B): need a test inbox; only what the site shows is checked.
- A Completed stay or flight can't be created by a test (dates in the past), so HTL-23 and HTL-26 are partly checked.
