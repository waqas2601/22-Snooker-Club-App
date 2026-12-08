# CueDesk — Snooker Club Manager

CueDesk runs the day-to-day of a snooker club from one screen: live tables charged by the hour or per frame, bills with canteen items and discounts, split bills, credit (udhaar), customer profiles with prepaid balances, session history, reports and staff accounts. Amounts are in Pakistani rupees (PKR) and times are in the club's own timezone (Asia/Karachi by default).

## Features

**Tables (live floor)**
- Add, edit and remove tables. Each table has a **pricing mode**: hourly, per game, or both (staff choose when starting).
- Per-game pricing uses **game types** set in Settings (for example Frame Rs 150, 6-Ball Rs 80, Pool rack Rs 100). Staff count frames on the table card with **+1 / −1**. The card shows the price, for example "Rs 600/hr" or "Rs 150/frame".
- Live status: free, in use (running timer and running bill), paused, reserved.
- Start, pause, resume and stop a game, and move a game to another table:
  - **Hourly games:** time already played is charged at the old table's rate; from the move onwards the new table's rate applies.
  - **Per-game games:** they can only move to tables that offer per-game pricing.
- Reservations with name, phone, time and a note.
- Timers come from the server's clock, so they stay correct after a refresh, on several screens at once, and on a device whose own clock is wrong.

**Billing**
- Hourly games are charged to the second at each table's rate, with a configurable minimum charge (15 minutes by default). Per-game bills are frames × price; the time is still recorded but not charged.
- Drinks and snacks from the canteen menu can be added to a bill.
- Discounts can be a percentage or a fixed amount. Members get their discount pre-filled. Staff are capped at a limit the owner sets; managers and the owner are not.
- Payment methods: cash, card, bank transfer, EasyPaisa / JazzCash, the customer's prepaid balance, or **Pay later (credit)**.
- **Split the bill** between 2–8 people:
  - Ways to split: equally, loser pays, losing team pays, or custom amounts.
  - Each share can be paid its own way, including credit for a named customer.
  - Shares always add up to the bill to the rupee (any leftover rupees go to the first shares); a split that doesn't add up can't be saved.
  - The receipt lists every share and how it was paid.
- Each bill gets a sequential receipt number and a printable 80 mm receipt.
- The bill on screen is exactly the bill saved: the stop time is fixed when the bill opens.
- Managers can void a game with a reason. Voiding a bill reverses it automatically:
  - Prepaid payments are refunded to the balance.
  - Credit is taken off what the customer owes. If the customer had already repaid it, the repaid part goes to their prepaid balance.

**Customers**
- Profiles with phone, email, notes and a Silver or Gold membership.
- Visit history, total spent, hours played, favourite table.
- Prepaid balance with a full ledger of top-ups, charges, refunds and adjustments.
- Searchable, sortable list. Customers are archived rather than deleted, so old receipts stay correct.

**Credit (udhaar)**
- "Pay later (credit)" at checkout adds the bill (or one share of it) to a customer's outstanding balance.
- **Credit limits:**
  - Each customer can have a credit limit, and a bill that would go over it is blocked with a clear message.
  - Only managers and the owner can set or raise limits.
  - Staff can give credit only up to a limit; a customer with no limit set can get credit only from a manager or the owner.
- **Ledger:** each customer has a credit ledger of every charge, repayment, reversal and adjustment, with date, amount, receipt number and who recorded it.
- **Repayments:**
  - Partial or full, with quick buttons (Full / 75% / 50% / 25%), each with a payment method and a printable payment receipt (P-000123).
  - Managers can also write off or correct credit.
- **Outstanding credit page:** sorted by amount or age, with a total and an **overdue** marker for credit older than a configurable number of days (30 by default). There's also a dashboard card.

**Sessions history**
- Filter by date range, table, payment method (split bills match any share), pricing (hourly or per game), status, and customer / player / receipt number.
- Totals for the filtered set, and CSV export of exactly that set (managers and owner). The export includes pricing, frames counted, every payment share, the amount on credit and the split type.

**Dashboard and reports**
- Dashboard: today's income, games, tables in use, occupancy, income for the last 14 days, top customers this month, latest payments.
- Reports for any date range:
  - Income, occupancy (against opening hours), daily and monthly income charts.
  - Payment mix and a busiest-hours heatmap (weekday × hour).
  - Hourly vs per-game income, and revenue per table (time plus per-game charges).
  - Credit given, collected, reversed and written off, plus credit outstanding now and how much is overdue.
  - Top customers, best-selling extras, bills closed per staff member, split bills, discounts, voids and prepaid top-ups.
- A "day" means a business day. It starts at 6 am by default, so a game that ends at 1 am counts towards the evening it belongs to.

**Staff and settings**
- Three roles:

  | Role | Can do |
  |------|--------|
  | **Staff** | Run tables and count frames, take payments and split bills, give credit within a customer's limit, record credit repayments, add customers, take top-ups |
  | **Manager** | All of the above, plus reports, CSV export, voids, managing tables, game types and the canteen menu, credit limits and write-offs, balance adjustments, any discount |
  | **Owner** | Everything, plus staff accounts and club settings |

- Club settings: name, address, phone, receipt footer, default rate, minimum charge, staff discount limit, member discounts, credit overdue days, timezone, business-day start, and opening hours per weekday. Game types and the canteen menu have their own tabs.
- Everyone can change their own password under **My account**.

**Security**
- Passwords are stored as bcrypt hashes. Logins use a signed, httpOnly cookie.
- Middleware blocks every page and API call when not signed in, and every API route re-checks the user and their role against the database. A deactivated user or a reset password signs that person out at once.
- Input is validated on both the browser and the server (zod).
- Failed logins are rate-limited, and cross-site write requests are rejected.
- There are no secrets in the code: they come from environment variables.

## Tech stack

- Next.js 14 (App Router) and React 18, written in TypeScript
- MongoDB with Mongoose
- Tailwind CSS with light and dark themes
- Recharts for charts
- `jose` (JWT), `bcryptjs` and `zod`

## Running it

You need Node.js 20+ and a MongoDB server (local or Atlas).

```bash
npm install
cp .env.example .env.local      # then edit it:
#   MONGODB_URI=mongodb://127.0.0.1:27017/cuedesk
#   AUTH_SECRET=<long random string>
#   generate one with: node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

npm run dev                     # development: http://localhost:3000
# or
npm run build && npm start      # production
```

On a brand-new database, the sign-in page turns into a **Set up your club** form that creates the first owner account.

Other scripts:

| Command | What it does |
|---|---|
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production build |

**Docker:** `docker build -t cuedesk .` then `docker run -p 3000:3000 --env-file .env.local cuedesk`. The container must be able to reach MongoDB. If you serve the production build over plain `http` on a local network rather than `localhost`, set `COOKIE_SECURE=false`.

## Demo data

The seed script fills the database with about six months of believable activity for an invented club, "Baize & Break Snooker Club, Lahore":

- **Tables:** 11, at different rates:
  - **Per-game:** Table 5, Table 6 and Pool 1.
  - **Both modes:** Table 4.
  - **Hourly:** the rest.
  - **Live floor right now:** some tables in use with timers running (one is a per-game game with frames counted, and one game was moved between tables), one paused per-game game, one reserved, the rest free.
- **Game types:** Frame Rs 150, 6-Ball Rs 80, 3-Ball Rs 50 and Pool rack Rs 100, plus 1-Ball Rs 30 switched off.
- **Games:** about 2,000 finished games over 6 months, with these patterns:
  - Busier evenings, Fridays and weekends; quiet weekday afternoons.
  - A few slow days.
  - Games of 30 minutes to 3 hours, some with a pause or a table move.
  - Canteen extras, member and occasional discounts, and a mix of payment methods.
  - About 650 per-game sessions with thousands of frames counted, and about 20 split bills.
- **Customers:** 150 with invented Pakistani names and obviously fake phone numbers (`0300-0000000` upwards). They include regulars with dozens of visits, occasional players, one-time visitors and a few who registered but haven't played. Prepaid ledgers match the balances.
- **Credit:**
  - 29 customers have a credit limit.
  - About 15 owe money right now; some have made partial repayments and about 5 are overdue.
  - The data includes about 160 repayments with payment receipts, and one credit bill that was voided and reversed.
- **Staff:** 3 accounts, one for each role.

Every total is calculated with the same billing code the app uses, so all dashboard figures agree with the underlying records.

```bash
npm run seed:demo     # remove any previous demo data, then create it fresh
npm run seed:reset    # remove demo data only (same as: npm run seed:demo -- --reset)
```

- **What gets tagged and removed:** every document the script creates carries `demo: true`, including game types and credit-ledger entries. `--reset` deletes only those documents; your real data is never touched.
- **Receipt numbers stay stable:** bill receipts (R-…) and payment receipts (P-…) continue after the highest number still on file, so re-running the seed doesn't create gaps or duplicates.
- **Your own data is protected:** if your club already has its own settings they are kept, and the script refuses to run if a real account, table or customer would clash with the demo names.
- **Games you play on demo tables are kept:** a game you start in the app on a demo table is real data, so a reset keeps it and prints a warning.
- **Re-seed just before a demo:** the live timers are set relative to the moment you run the seed.

### Demo logins

| Role | Email | Password |
|---|---|---|
| Owner | `owner@demo.club` | `Owner2026!` |
| Manager | `manager@demo.club` | `Manager2026!` |
| Staff | `staff@demo.club` | `Staff2026!` |

These accounts exist only while demo data is loaded. The sign-in page lists the demo emails as long as they exist.

## Project structure

```
scripts/seed-demo.ts         demo data (re-runnable, --reset)
src/middleware.ts            auth gate for pages and API
src/models/                  Mongoose models (users, settings, tables, customers, products, sessions, balance ledger, counters)
src/lib/billing.ts           the one billing function (hourly + per-game, discounts, exact splits, credit rules) used by the browser, the API and the seed
src/lib/money.ts             prepaid and credit movements: atomic limit checks, ledger entries, reversals on void
src/lib/credit.ts            outstanding credit and overdue ageing (oldest credit settled first)
src/lib/time.ts              timezone and business-day helpers
src/lib/reports.ts           dashboard and report aggregations
src/lib/auth.ts, jwt.ts      sessions, roles
src/app/api/…                REST routes (every route checks auth and role)
src/app/(app)/…              signed-in pages: dashboard, tables, sessions, customers, reports, staff, settings, account
src/components/…             shell, UI kit, charts
```
