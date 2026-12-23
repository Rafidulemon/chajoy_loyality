# chaJoy loyality

Digital loyalty stamp card for **ChaJoy Ice Cream and Tea** (Bangladesh). It is a single-vendor product: ChaJoy is the only brand, with 54 outlets (branches) in and around Dhaka and in Chattogram, Cumilla, Bogura and Cox's Bazar. Three apps share one backend: a mobile-first **customer** app, a **cashier** app for the counter, and a **management** web dashboard.

Next.js 15 (App Router, React 19, TypeScript strict, Tailwind 3), with route handlers as the API and PostgreSQL (Neon) through Prisma 7.

## Run it

You need **Node.js 20 or newer** (`node -v`) and a PostgreSQL database. A free [Neon](https://neon.tech) project works: use its pooled connection string for the app and its direct (unpooled) one for migrations.

```bash
cd "D:\My projects\chaJoy_loyality"
npm install                 # also runs `prisma generate`
cp .env.example .env.local  # then fill it in, see Configuration
npm run db:deploy           # applies the migrations
npm run db:seed             # outlets, and in development the staff, dummy customers and sample offers
npm run dev                 # http://localhost:3000
```

For a production build: `npm run build`, then `npm start`.

### Configuration

Everything secret lives in `.env.local` (git-ignored). The server checks it on first use and refuses to answer on a bad setup, naming the variable but never printing its value.

| Variable | What it is |
|---|---|
| `DATABASE_URL` | Pooled Postgres connection string, used by the app. |
| `DATABASE_URL_UNPOOLED` | Direct connection string, used by migrations (`prisma.config.ts`) and by the database tests. |
| `AUTH_SECRET` | 32+ random characters. Keys the code, password, QR and IP hashes. Changing it makes every existing password stop working, customers' and staff's, so treat it like a password and never change it casually. |
| `APP_ORIGIN` | The public origin, for the cross-site request check. Defaults to the origin of each request. |
| `OTP_MODE` | `sms`: a random code is sent by SMS. `fixed`: everyone uses `DEV_OTP_CODE`. **Development only**, refused in production unless `DEMO_MODE=on`. |
| `DEV_OTP_CODE` | The 6-digit code accepted in `fixed` mode. |
| `SMS_PROVIDER` | `console` prints messages on the server instead of sending them. The only provider so far, and refused in production unless `DEMO_MODE=on` (see Before going live). |
| `DEMO_MODE` | `on` marks a deployed copy as a **demo** (see "A demo deployment" below). Leave it out everywhere else. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Continue with Google" for customers. Both or none, see "Google sign-in" below. Without them the button is hidden (in development it shows, switched off). |
| `SEED_PASSWORD` | The password the seed gives the staff accounts it makes (8 or more characters). An older `SEED_STAFF_PIN` is used when this is not set. |
| `SEED_SUPER_ADMIN_PHONE`, `SEED_ADMIN_PHONE` | The mobile numbers of the first super admin and admin that the seed makes. Left out, it makes neither. |
| `CRON_SECRET` | Lets the scheduler call `/api/cron/sms` and `/api/cron/cleanup`. Without it those routes are off. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push (notifications on customers' phones). All three or none: make a pair with `npm run push:keys` and use a real contact for the subject (`mailto:` or `https://`). Without them the push switch is hidden. |
| `DB_POOL_MAX` | Connections per server instance (default 5). |
| `NEXT_PUBLIC_APP_NAME` | Shown in the page title. |

`.env.example` lists them with empty values. Generate secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

### Google sign-in

The app talks to Google itself (OAuth with PKCE), so it only needs a client from your own Google account:

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials) create a project, fill in the OAuth consent screen (External; the scopes are only `openid` and `profile`), and create an **OAuth client ID** of type *Web application*.
2. Add the authorised redirect URI `<origin>/api/auth/google/callback`: `http://localhost:3000/api/auth/google/callback` for development, and the same path on the real `https://` address. It must match `APP_ORIGIN` exactly.
3. Put the ID and secret in `.env.local` (or the host's environment) as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and restart.

Only Google's permanent id for the account and the name are read; the email address is not asked for.

### A demo deployment

Until an SMS gateway is connected, a deployed copy (Vercel counts every deployment as production) refuses to start: there is no way to send sign-in codes. To show the app to people anyway, mark the deployment as a demo. In the host's environment variables set:

| Variable | Value |
|---|---|
| `DEMO_MODE` | `on` |
| `OTP_MODE` | `fixed` |
| `DEV_OTP_CODE` | A 6-digit code of your own, shared only with the people trying the demo |
| `DATABASE_URL`, `AUTH_SECRET` | As in Configuration (`APP_ORIGIN` too, set to the site's https address) |

Then redeploy. Every page shows a "Demo version" strip, the sign-in screens say no SMS was sent, and `/` opens the customer sign-in. **Anyone who knows the code can open any customer's account with just a phone number** (staff still need their password as well), so a demo must only ever hold demo data: point it at a demo database, never at one with real customers. The database needs the migrations (`npm run db:deploy`) and, for the demo accounts below, the seed run from a development machine against it (`npm run db:seed`; the seed adds demo people only outside production). Remove `DEMO_MODE`, `OTP_MODE` and `DEV_OTP_CODE` before real customers sign up. To try a production build of the demo locally, use the `chajoy-prod-demo` entry in `.claude/launch.json` after `npm run build`.

### Accounts from the seed (development)

`npm run db:seed` adds these accounts. The customers come with a few weeks of visits, made through the same functions the API uses, so every stamp, card and voucher obeys the real rules. Everyone's password is `SEED_PASSWORD` (or the older `SEED_STAFF_PIN`) and the code is `DEV_OTP_CODE`, both from `.env.local`. Nothing is ever sent to the dummy numbers.

| Who | Number | Outlet |
|---|---|---|
| Super admin | `SEED_SUPER_ADMIN_PHONE` in `.env.local` | All. Sets their own password at the first sign-in |
| Admin | `SEED_ADMIN_PHONE` in `.env.local` | All. Sets their own password at the first sign-in |
| Branch owners Kamal, Farid, Nasrin, Habib | +880 1700-000011 to `…0014` | Mirpur 10, Mohammadpur, Uttara (BNS), Badda |
| Cashiers Rakib and Mitu | +880 1700-000021, `…0022` | Mirpur 10 |
| Cashiers Shuvo and Tania | +880 1700-000023, `…0024` | Mohammadpur |
| Cashiers Imran and Sumi | +880 1700-000025, `…0026` | Uttara (BNS) |
| Cashiers Rumi and Babul | +880 1700-000027, `…0028` | Badda |
| Customers Tanvir (has used a reward) and Nusrat | +880 1700-000101, `…0102` | Added at Mirpur 10 |
| Customers Farhana (a reward is waiting) and Rashed | +880 1700-000103, `…0104` | Added at Mohammadpur |
| Customers Tasnim (one stamp to go) and Mehedi (stopped coming) | +880 1700-000105, `…0106` | Added at Uttara (BNS) |
| Customers Arif and Sadia (no visit yet) | +880 1700-000107, `…0108` | Signed up themselves |

The two real numbers live only in `.env.local`, because this repository is public.

**Where to sign in:** customers at `/auth/login`, cashiers at `/auth/cashier`, branch owners, admins and super admins at `/auth/admin` (or at `/auth/cashier` to work the counter). Cashiers sign in with the password alone; everyone else also enters the code. A browser holds one sign-in at a time, so signing in as somebody else signs the first person out. Asking for codes is rate limited like in production (30 seconds apart, 5 an hour per number).

## The three apps

| App | Start at | Screens |
|---|---|---|
| Customer (mobile-first) | `/auth/login` | Sign-up (Google, or phone and code) → First-time setup (name, date of birth, password) → Sign-in (phone and password, or Google) → My card with a rotating QR → Card details → Rewards (vouchers) → Offers → Outlets → History → Notifications → Profile (language, theme, offer SMS, push notifications) → Penguin Run, the mini game (`/game`, from the banner on the card page) |
| Cashier | `/auth/cashier` | Scan the member QR (camera, where the browser supports it) or search by number or name, add a new customer, redeem a voucher by code → Add stamps (with undo and the daily limit) or give a reward → Customers → Today |
| Management (web) | `/auth/admin` | Dashboard → Customers (groups, search, export CSV) → Customer detail (adjust stamps, notes) → Loyalty card setup → Offers → Game & ads (poster ads in the game, its reward and rules) → SMS campaigns → Staff → Outlets (add and edit, map pin, opening hours) → Activity log (counter work and management changes) → Settings (contact and links for customers, reward validity, inactive days, undo window, staff sign-out time, counter QR poster) |

**Try the live link.** The apps are three views of one database, so you can watch them agree:

- Sign up as a customer, and sign in as Rakib at `/auth/cashier` in another browser or a private window (one browser holds one sign-in). Search the customer's number and add a stamp: the card presses a stamp in within a few seconds, with no reload. Completing a card unlocks a reward voucher on the customer side, and giving it at the counter (by customer or by typing its code) marks it used.
- `/admin/offers` plus the customer's `/offers`: publish, edit or pause an offer and the customer's offers bar follows.
- `/admin/program`: change the card name or colour, the reward items or the rules and every screen redraws. Lowering the stamps per card completes the cards of customers who already have enough (the screen shows how many first), and the cashier screen enforces the daily limit.
- `/admin/customers/…`: adjusting a customer's stamps by hand (with a reason) changes their card and is recorded in the ledger and the audit log.
- `/admin/settings`: contact number, Facebook, help, privacy and terms links (shown in the customer app's Profile and on sign-in), how long a card reward lasts, when a customer counts as inactive, the cashier's undo window and when idle staff are signed out. Saved in the `Setting` table (key `app`), with defaults until an admin saves; every change is in the activity log.
- `/admin/outlets`: add an outlet or edit one (names, addresses, map pin from a pasted Google Maps link, opening hours); the customer's Outlets page follows within a minute. The counter QR poster prints from here (`/standee?size=a5|a4`).
- `/admin/activity`: every stamp, undo, reward and new customer at the counter, and every change made in management, by day. An admin can narrow it to one outlet or one staff member; a manager or branch owner sees their own outlets and their own changes.

Every screen supports **বাংলা / English** and **light / dark** (top-right switches). Both choices are saved in cookies, so they stay the same on every page and render on the server without flicker. All layouts work from 360px phones to large desktops.

## How the backend is built

```
Browser ──► src/app/api/**/route.ts ──► src/server/domain/*  ──► Prisma ──► Postgres
            (thin handlers)             (the rules, in transactions)
```

- **Route handlers stay thin.** `publicRoute`, `customerRoute` and `staffRoute` (`src/server/http.ts`) do the same things for every endpoint: check the request origin, authenticate, check the role's permission, validate params, query and body with Zod, and turn any failure into the same JSON error (`{ error: { code, message, details }, requestId }`). The handler itself only calls a domain function.
- **Domain functions own the rules** (`src/server/domain`): stamps, vouchers, offers, customers, the program, the dashboard, SMS, staff, audit. They take the Prisma client or a transaction, so a caller can join a transaction.
- **Pure rules are shared.** `src/lib/domain` (card arithmetic, daily room, undo window, permissions, phone and time handling) has no server code, so the apps and the server agree and the rules are unit tested without a database. Request and response shapes are in `src/lib/contracts` (DTOs and Zod schemas, the error codes).
- **The apps use one client layer**, `src/lib/api`: a fetcher that turns every failure into an `ApiError` with the server's code, SWR hooks, and adapters that map DTOs onto the UI's own types. A 401 anywhere sends the person to sign in.

### Data design

- **The stamp ledger is append-only.** `StampEntry` rows are never updated or deleted (database triggers refuse it). An undo is a new row that reverses another. `Card` holds counters as a cache, and the invariant `stamps = lifetimeStamps − Σ stamps used by the card's vouchers` is checked by the tests and by `npm run db:verify`.
- **One lock per customer.** Every write that changes a card first locks that card row (`SELECT … FOR UPDATE`), after taking the program row shared, always in that order. Two cashiers stamping the same customer cannot overspend the daily limit or lose a stamp.
- **Retries are safe.** A stamp request carries an idempotency key, unique per cashier. If the connection drops after the server committed, pressing the button again returns the first result instead of stamping twice.
- **Vouchers snapshot their title and items** when issued, so changing the program never rewrites a reward a customer already holds. A voucher is redeemed by one atomic compare-and-swap update, so it works once even if two cashiers press at the same moment. "Ready", "used" and "expired" are derived, never stored.
- **The program is one row with a version.** Saving needs the version you started from, so two editors cannot overwrite each other, and every change is written to the audit log with before and after.
- **All "days" are Dhaka days** (Asia/Dhaka, UTC+6), whatever the server or phone time zone is: the daily limit, visits, "today" and the dashboard all agree.
- **Constraints live in the database too** (CHECK constraints and triggers in `prisma/migrations/…_invariants`), so a bug in the code cannot write a stamp count below zero or redeem a voucher without saying who did it.

### Penguin Run (the mini game)

The penguin from the logo runs up a Dhaka street in 3D, seen from behind (`/game` in the customer app): swipe or tap to change lanes, swipe up to jump, and pick up coins: gold ones are worth 1, green ones 5 and pink ones 10. Rickshaws, CNGs and buses drive along the road, some our way and some towards the player, and people walk across it; those and cows must be run around. Potholes and road-works boards stand still and can be jumped. Every 11 to 14 seconds a ChaJoy outlet (named after a real one) appears by the road with a lime mat across the nearest lane. Running onto the mat enters the outlet and shows a **poster ad**, full screen, for its few seconds (5 by default); watching to the end earns the ad bonus (50 coins). Running past costs the miss penalty (25 coins, never below a 0 balance). When the balance reaches the coin target (5,000,000), the customer claims the game reward: a voucher like any other, redeemed at the counter. With no poster switched on, no outlets appear.

- **Management → Game & ads** adds poster ads (a portrait picture, made small in the browser and stored in the database, at most 400 KB, served at `/api/ads/[id]/image`), pauses and deletes them, and shows how often each was shown and watched. An admin sets the reward, the coin target, the ad bonus, the miss penalty, the daily coin limit (off by default), the reward's validity, and can switch the game off (Setting key `game`, `src/lib/domain/game.ts`).
- **The server does not trust the phone.** A run is started and timed by the server; at the end it credits the coins the app reports, but never more than five a second of the run's length and never past the customer's daily limit of road coins, when an admin has set one (there is none by default). An ad bonus is paid once per view, only when the ad's full length has passed since the server started it, at most 30 times a day, and a run cannot show more ads than its length allows. The game itself lays out coins worth less than four a second (`CoinPlan` in `components/game/coins.ts`, tested against the cap), so an honest run is never cut.
- **Coins are the points.** There is no other score: coins buy the reward and rank the players. How far a run went is shown, and counts for nothing.
- **The weekly leaderboard** is on the game page: the week's top ten by coins earned (road coins and poster bonuses, less misses) and the customer's own place (`GET /api/me/game/leaderboard`). The week runs Sunday to Sunday in Dhaka, and nothing has to be reset: it is added up from the week's part of the coin ledger, so a new week starts at 0 by itself while saved coins stay. Spending coins on the reward does not lower anyone's place. Other players only ever see a first name and an initial.
- **Sounds** (jumps, lane changes, a different ring for each coin, a bump with the obstacle's own bell or horn, the start, the poster bonus, a miss and the end) are made with the Web Audio API in `components/game/sounds.ts`, with no sound files. They start with the tap on Play, stop when the app goes to the background, and are switched off with the button beside pause (or the M key), which the phone remembers.
- **Everything on the road is built in code** with three.js (`src/components/game`): no model files, and the library loads only when a run opens. When a phone cannot keep up, the game draws fewer pixels and then drops shadows. It needs WebGL and says so when a browser has none.
- **Coins are a ledger.** `CoinEntry` is append-only like the stamp ledger (run coins, ad bonuses, miss penalties, claims); the balance is its sum, and every change locks the customer's row first. `npm run db:verify` also checks no balance is below zero and every claim has its game voucher.

### Security

- **Customers sign up** by themselves, with a phone number and a 6-digit code or with Google, or a cashier adds them at the counter. Everyone then does the first-time setup once: name, date of birth (which can never be changed afterwards, and the screen says so) and a password. A Google sign-up has to confirm a phone number first. A customer who signs up by themself gets no welcome stamp; one that staff add does, when the program gives one. The database records who opened each account: `SELF`, or the staff member and the outlet.
- **Customers sign in** with the number and password, or with the Google account they linked. A forgotten password (or one never set, for customers from before passwords) is set again with a code to the number.
- **Codes** last 5 minutes, allow 5 tries, 30 seconds apart, 5 an hour per number and 20 an hour per IP, and are stored only as an HMAC. **Passwords** need 8 characters, refuse the common ones and the person's own number, and are stored with scrypt and a pepper; 5 wrong tries lock password sign-in for 15 minutes.
- **Staff** sign in with a phone number and password; everyone but cashiers also enters a one-time code. Whoever adds an account chooses its first password, and the person has to replace it before anything else opens. The 6-digit PINs from before go on working as passwords until they are changed.
- **One sign-in per browser.** Signing in as a customer ends a staff session in the same browser, and the reverse; the sign-in page says so first.
- **Sessions are opaque random tokens**, stored hashed, in `httpOnly` `SameSite=Lax` cookies (`__Host-` prefixed and `Secure` in production). Customer sessions last 90 days. Staff sessions last 12 hours and end after 30 minutes idle, or last 30 days without the idle lock when "Remember me on this device" was ticked. Switching a staff account off, changing its role or outlet, or resetting its password ends its sessions at once.
- **The member QR rotates** every 90 seconds (signed), so a screenshot of it is useless.
- **A cashier or branch owner who hits the daily limit needs a manager's password** typed by the manager; a manager or admin can override directly. Both are recorded with who approved.
- **Roles** follow the permission matrix in `src/lib/domain/permissions.ts`, enforced on every request (the apps only use it to hide what a person cannot use):

  | Role | Sees and does |
  |---|---|
  | Cashier | The counter at one outlet. Phone numbers are masked. |
  | Manager | The counter, all customers, stamp adjustments, offers, SMS and ads, and the dashboard of their own outlets. |
  | Branch owner | Only their own outlets: the dashboard and activity log (stamps given, rewards accepted), the customers registered there, and the cashier accounts, which they add, edit, switch off and reset. Can work the counter. |
  | Admin (was "Owner") | Everything at every outlet, and the accounts of cashiers, managers and branch owners. |
  | Super admin | An admin who also manages the admin accounts. |

- Logs are one JSON line each, with phone numbers masked and no passwords, codes or tokens. The development console SMS provider prints message text (codes included) on purpose, and is refused in production.

### Refreshing

No screen reloads on a timer, or when the tab gets focus or the network comes back. Each loads when it opens, after the person's own changes, and from a **Refresh** button: in the customer app's header (it reloads the wallet, notifications, history, outlets and program), on the management dashboard and on the activity log. Closing the member QR also reloads the customer's card, so a stamp just given at the counter is pressed onto the card then, with its animation and toast. A customer with push notifications switched on is told about a new stamp straight away.

Two timers remain on purpose: the member QR changes every minute (an old code stops working after 90 seconds), and the cashier app's Today screen and its list of today's customers reload themselves (every 15 and 30 seconds).

### Push notifications

A customer can turn on notifications for a browser or phone on the Profile screen. They then get a notification when a stamp lands on their card, when a card fills ("Reward unlocked!"), and for a test they ask for. They follow the customer's language, and tapping one opens the card or the rewards.

- **How it works.** The Profile switch asks the browser for permission, registers the service worker (`public/sw.js`, which only shows notifications and caches nothing), subscribes with the server's public VAPID key, and stores the subscription (`PushSubscription`). The server sends with the `web-push` library (`src/server/push.ts` behind a small `PushSender` interface) after the response to the cashier has gone out (`afterResponse`), never inside the transaction. Stamps at the counter and stamps added by hand send one; so does an admin's smaller-card change that fills customers' cards. Undoing or removing stamps sends nothing, and neither does a retried request. A message lives for an hour and a newer one of the same kind replaces it, so a phone that was off gets the latest, not a pile.
- **Safe by design.** The address a browser registers is checked against the push services browsers use (Google, Mozilla, Apple, Windows), because the server will send to it. The address and keys are never returned by the API or logged. A customer has at most five devices. A subscription is cleared on sign-out, when a different customer opens the app on the same browser, when the push service says it is gone, after five failures in a row, and when the account is erased.
- **iPhone.** Safari only allows push for an app added to the Home Screen; the app ships a manifest and icon for that, and Profile explains it where push is not available.
- **Turning it on in development.** `.env.local` has a development key pair. Chrome-family browsers refuse push in incognito or guest windows, so use a normal profile. "Send a test" on Profile checks the whole chain. The database tests use a fake sender; real delivery was verified end to end with Edge and Windows' push service.
- **Not included.** Campaign or offer pushes (offers use SMS), scheduled pushes, and pushes to people who have not signed in on that device.

### API overview

| Area | Endpoints |
|---|---|
| Public | `GET /api/health`, `/api/program`, `/api/branches`, `/api/settings`, `/api/ads/[id]/image` (poster pictures) |
| Sign-in | `POST /api/auth/login`, `/api/auth/otp/request`, `/api/auth/otp/verify`, `/api/auth/password/reset`, `GET /api/auth/google/start`, `/api/auth/google/callback` (customers); `POST /api/auth/staff/login`, `/api/auth/staff/otp` (staff); `GET /api/auth/session`; `POST /api/auth/logout` |
| Customer | `/api/me`, `/api/me/setup` (first-time setup), `/api/me/password`, `/api/me/wallet`, `/api/me/qr`, `/api/me/history`, `/api/me/notifications`, `/api/me/offers/[id]/claim`, `/api/me/delete`; push: `/api/me/push` (GET status, PUT subscribe), `/api/me/push/unsubscribe`, `/api/me/push/test`; game: `GET /api/me/game`, `POST /api/me/game/runs`, `/runs/[id]/ads`, `/runs/[id]/finish`, `/ads/[id]/complete`, `/claim`, `GET /api/me/game/leaderboard` |
| Cashier | `/api/cashier/me`, `/scan`, `/customers` (search, add), `/customers/[id]`, `/stamps`, `/stamps/[id]/undo`, `/vouchers/lookup`, `/vouchers/[id]/redeem`, `/today`; `POST /api/staff/password` (set own password), `PUT /api/staff/outlet` (stand in at another outlet) |
| Management | `/api/admin/dashboard`, `/customers` (+ `[id]`, `activity`, `adjust`, `note`, `export`), `/program` (+ `impact`), `/offers` (+ `[id]`, `status`), `/staff` (+ `[id]`, `reset-password`), `/sms` (+ `campaigns`, `send`), `/branches` (+ `[id]`), `/settings`, `/activity`, `/game` (figures, rules and reward), `/ads` (+ `[id]`) |
| Scheduler | `GET/POST /api/cron/sms` every few minutes, `GET/POST /api/cron/cleanup` daily (both need `CRON_SECRET`) |

## Project structure

```
prisma/              schema.prisma, migrations (incl. constraints and triggers), seed.ts
scripts/             verify-ledger.ts, create-admin.ts
tests/               unit/ (pure rules, helpers), db/ (the rules against a real database), setup/
src/
  app/
    auth/            the sign-in pages: login, signup and forgot-password (customers), cashier, admin
    (auth)/setup     a customer's first-time setup, and editing the profile later
    (customer)/      cards (+ cards/details), rewards (+ rewards/[id]), offers, outlets, history, notifications, profile
    cashier/         scan, customers (+ customers/[id]), today
    admin/           dashboard and all management pages
    api/             the route handlers listed above
    layout.tsx       fonts, theme + language cookies
  components/        ui.tsx primitives, loyalty-card.tsx, the three shells, offer-bar.tsx, toggles.tsx, brand.tsx, otp-input.tsx
  lib/
    api/             client, SWR provider, session, hooks and DTO adapters for each app
    contracts/       DTO types, Zod schemas, error codes shared by server and apps
    domain/          pure rules: card arithmetic, permissions, phone, time, codes
    data.ts          UI types and ChaJoy's reference data (card, outlets, offers) that the seed loads
    program.ts       reward items, card colours, and the helper that builds the live card
    wallet.tsx       the customer app's live view of their card
    i18n.tsx, theme.tsx, format.ts, hours.ts
  server/            env, db, http (route builders), auth/, crypto, sms, log, domain/
  middleware.ts      sends people with no session cookie to the right sign-in
public/brand/        chaJoy logo (light and dark wordmark), round icon and its small sizes
public/sw.js         the push service worker (shows notifications, caches nothing)
```

## Commands

```bash
npm run dev                   # development server
npm run build / npm start     # production build and server
npm run typecheck             # tsc --noEmit
npm test                      # unit tests and database tests (see Tests)
npm run db:deploy             # apply migrations (production and CI)
npm run db:migrate            # create and apply a migration while developing the schema
npm run db:seed               # outlets, and in development the staff, dummy customers and sample offers
SEED_OUTLETS=refresh npm run db:seed   # also update existing outlets' names, addresses and coordinates from src/lib/data.ts
npm run db:verify             # check every card against the ledger and vouchers
npm run db:create-admin -- --phone 01712345678 --name "Name"   # the first super admin on a new database
npm run db:studio             # browse the data
npm run push:keys             # make a VAPID key pair for web push
```

### Tests

`npm test` runs Vitest: pure-rule unit tests, and database tests that run the real domain code against Postgres. The database tests create a **throwaway schema** in the database `DATABASE_URL` points to, run the migrations in it, and drop it afterwards, so they never touch your data. They cover the stamp and voucher rules, concurrency (two cashiers at once, retries), offers, auth and rate limits, the program, SMS and the audit trail, and finish by checking the ledger invariants.

## Before going live

1. **Connect an SMS gateway.** Sign-in codes and campaigns go through one interface (`SmsProvider` in `src/server/sms.ts`); write one adapter for the contracted gateway (Alpha SMS, SSL Wireless or BulkSMSBD). Until then production refuses `SMS_PROVIDER=console`, and `OTP_MODE=fixed` and `DEV_OTP_CODE` are refused in production on purpose. The only exception is a deployment marked `DEMO_MODE=on` (see A demo deployment); take that off before going live.
2. **Create the first super admin:** `npm run db:create-admin -- --phone … --name …`. The demo seed makes no accounts in production. The first password is printed once, and they set their own when they sign in. On a database that already has an admin (the former owner), add `--promote` with that admin's number instead.
   **Set up Google sign-in** for the real address if you want it (see Google sign-in), or leave it off.
3. **Set the secrets** in the host's environment: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `AUTH_SECRET`, `APP_ORIGIN` (the HTTPS origin; the production cookies are `Secure`), `CRON_SECRET`, and, for push notifications, a new `npm run push:keys` pair with a real `VAPID_SUBJECT` (not the development keys). Push needs HTTPS.
4. **Schedule `/api/cron/sms`** every few minutes with `Authorization: Bearer <CRON_SECRET>`, from any scheduler (Vercel Cron on a plan that allows minute-level schedules, GitHub Actions, cron-job.org), so scheduled campaigns go out and half-sent ones finish. Schedule `/api/cron/cleanup` once a day too: it deletes one-time codes a day after they expire and sessions 30 days after they expire or are signed out.
5. **Run `npm run db:deploy`** on the production database, and keep Neon's backups on.
6. **Add edge rate limiting** (for example Vercel Firewall) on `/api/auth/*`. The app limits sign-in codes per number and per IP and locks an account after five wrong passwords, but a flood of requests is best stopped before it reaches the app.
7. **Set the real opening hours** in Settings: every outlet starts at 11 am to 11 pm. Outlet names, addresses and coordinates come from Google Maps (December 2026) in `src/lib/data.ts`; check them with ChaJoy, and after changing that file run the seed with `SEED_OUTLETS=refresh`.

Known limits:
- Stamp expiry (BR-06) and the minimum purchase are shown but not enforced: the cashier decides that a purchase qualifies.
- Somebody with several outlets starts at the first one and an admin at the main outlet; they pick the one they are at on top of the cashier app.
- Camera scanning needs a browser that has the `BarcodeDetector` API (Chrome on Android, for example) and otherwise falls back to searching by number.
- An outlet cannot be closed for good or made the main outlet from the app yet.
- A phone number cannot be changed from the app, for customers or staff, and neither can a date of birth. A Google account can only be linked while signing up with it.
- "Double stamp" offers are shown to customers, but the counter does not double the stamps by itself yet.
- The SMS balance is a number an admin keeps in step with the gateway account (SMS screen → Set balance); it is not read from the gateway.
- The management dashboard's customer totals count every customer, even when a manager's figures are limited to their outlets.
- Penguin Run's poster pictures live in the database (at most 400 KB each). With many posters, move them to object storage (Vercel Blob, for example) behind the same image address.
- A good player gets coins worth two to three a second from the road, so the 5,000,000-coin reward takes roughly 450 to 700 hours of running. An admin can change the goal and its reward under Management → Game & ads.
- There is no daily limit on road coins, and the server trusts the phone for them up to five a second of the run's length, so a program that only pretends to play could collect coins (at best 5,000,000 in about 280 hours) and lead the weekly leaderboard. An admin can set a daily limit in the same place.
- The game trusts the phone for which outlets were missed (it can only report fewer, which saves the customer coins); what it can credit is capped by the server.

## Brand tokens

Colours live in `src/app/globals.css` (light and `.dark`) and are exposed to Tailwind in `tailwind.config.ts`:
Primary lime `#97C334` (brand, black text on it), Dark green `#668C1F` (hover / accents), Bright yellow `#F5D900` (stamps, highlights), White `#FFFFFF` (dark-mode text), Black `#171717` (text, mascot, dark background). Rose (rewards), aqua (success) and sky stay as small functional accents. The default language is English.
Fonts: Baloo Da 2 (headings) and Hind Siliguri (body), loaded with `next/font`.

## Writing copy

Use `tx()` from `useI18n()` for inline text, `l()` for `{ bn, en }` objects, and `n()` for numbers:

```tsx
const { tx, l, n } = useI18n();
tx('Stamp দিন', 'Add stamp');      // picks by language
n(1248);                           // "১,২৪৮" in Bangla, "1,248" in English
```
