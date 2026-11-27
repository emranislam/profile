# WorkBridge — freelance marketplace

A complete freelance marketplace: clients post jobs, freelancers send proposals, and payments are held in
**escrow per milestone** until the client approves the work. The platform keeps a service fee from each payment.

It is separate from the 10takaschool.com site in this repository and is deployed on its own.

## What it does

| Area | Features |
|------|----------|
| Accounts | Sign up as a client or a freelancer, log in, change password, admin accounts |
| Freelancers | Profile with title, overview, skills, hourly rate, country, photo, portfolio, reviews and earnings |
| Jobs | Post / edit / close fixed-price or hourly jobs, category, skills, budget, experience level; search and filters; save jobs |
| Proposals | Cover letter, bid and duration; client can shortlist, decline, message or hire; freelancer can withdraw |
| Contracts | Fixed price with milestones, or hourly with logged hours; add / request milestones; end contract |
| Escrow | Client funds a milestone from the wallet → freelancer submits work → client releases (or requests changes). Freelancer can refund. Either side can open a dispute |
| Payments | Wallet with full ledger. Deposits by card (Stripe Checkout), by bKash / Nagad / bank "send money" checked by an admin, or demo money for testing. Withdrawal requests to bKash, Nagad, bank, PayPal, Payoneer |
| Messages | Client ↔ freelancer chat per job, unread counts |
| Reviews | Both sides leave 1–5 star feedback after a contract ends |
| Notifications | Bell menu for proposals, hires, payments, messages, disputes |
| Admin panel | Stats and revenue, approve deposits, pay or reject withdrawals, resolve disputes (any split), suspend users, remove jobs |

## Run it on your computer

Needs **Node.js 22.13 or newer** (it uses Node's built-in SQLite, so there is no database server to install).

```sh
cd freelance-app
npm install
npm run build      # builds the front end into public/
npm run seed       # optional: demo users, jobs and a contract
npm start          # http://localhost:3000
```

Demo logins after `npm run seed` (password `password123` for all): `client@example.com`, `freelancer@example.com`,
`admin@example.com`, plus more freelancers (`designer@`, `writer@`, `data@example.com`) and `client2@example.com`.

Tests (14 end-to-end API tests covering the money flow, permissions and the ledger): `npm test`

## Put it online

It is one Node.js server plus one SQLite file, so any host that runs Node and has a **persistent disk** works:

- **A VPS** (DigitalOcean, Hetzner, Vultr, a Bangladeshi VPS…): install Node 22, copy the folder, `npm ci && npm run build`,
  set the environment variables, run `npm start` with a process manager (pm2 or systemd) behind nginx with HTTPS.
- **Docker** (Railway, Render, Fly.io, any VPS): `docker build -t workbridge .` and run it with a volume mounted at `/app/data`.
  On Render / Railway, add a persistent disk mounted at `/app/data`.

Copy `.env.example` and fill it in. Before going live:

1. Set `NODE_ENV=production`, `BASE_URL`, `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD`.
2. Make sure `DEMO_PAYMENTS` is off (it is off by default in production).
3. Set up at least one way to pay: `MANUAL_PAYMENT_ACCOUNTS` (bKash/Nagad numbers) and/or Stripe keys.
4. Serve it over HTTPS (login cookies are marked secure in production).
5. Back up the `data/` folder regularly — it holds every account and every balance.

## How money moves

All amounts are stored in US cents. Every balance change is written to the `transactions` ledger inside a database
transaction, so balances always equal the sum of their ledger rows (a test checks this).

1. **Deposit** → wallet balance goes up.
2. **Fund milestone** → client's balance goes down; the amount sits in escrow on the milestone.
3. **Release** → freelancer gets the amount minus the platform fee; the fee is recorded as platform revenue.
4. **Refund / dispute** → all or part goes back to the client, the rest is released to the freelancer.
5. **Withdrawal** → balance is held immediately; the admin sends the money and marks it paid, or rejects it and the money returns.

Real money arrives in *your* accounts (Stripe, bKash, bank). Users' wallet balances are what the platform owes them, shown
in the admin panel as "User wallets". Card payouts and automatic bKash payouts are not built in: withdrawals are sent by an
admin. Check local rules on holding customer money before launching.

## Code map

```
server/
  index.js        start the server
  app.js          settings (environment variables), security headers, sessions, routes
  db.js           database tables
  services.js     money movements (fund, release, refund, deposits) and notifications
  routes/         auth, people (profiles, search), jobs (+ proposals, hire), contracts (+ milestones, disputes),
                  messages, wallet (+ Stripe webhook), admin
  seed.js         demo data
client/src/
  App.jsx         layout, header, page list
  pages/          one file per screen
  ui.jsx          shared components
test/api.test.js  end-to-end API tests
```

To rename the site set `SITE_NAME`, and change the title in `client/index.html`.
