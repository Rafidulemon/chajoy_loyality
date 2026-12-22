# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

chaJoy loyality is a digital loyalty stamp card for ChaJoy Ice Cream and Tea in Bangladesh. It is a **single-vendor** product: ChaJoy is the only brand, so there is no multi-shop discovery, shop sign-up, tenant billing or per-shop data. Do not reintroduce shop IDs, categories or SaaS plan/billing screens. ChaJoy's outlets are modelled as `branches`. It is a full-stack app: Next.js 15 App Router (React 19, TypeScript strict, Tailwind 3) with route handlers as the API, PostgreSQL on Neon through Prisma 7. The README has setup, configuration, demo accounts, the API overview and the checklist for going live.

## Commands

```bash
npm install                  # also runs `prisma generate` (client goes to src/generated, git-ignored)
npm run dev                  # http://localhost:3000
npm run build                # production build (also type-checks)
npm run typecheck            # tsc --noEmit
npm test                     # Vitest: unit tests + database tests (a throwaway schema in DATABASE_URL's database)
npm run db:deploy            # apply migrations;  npm run db:migrate  while developing the schema
npm run db:seed              # outlets, default program, and in development the demo staff/customers/offers
npm run db:verify            # check every card against the ledger and vouchers
npm run db:create-owner -- --phone 01712345678 --name "Name"   # first owner on a new database
```

Requires Node 20+ and a Postgres database (`.env.local`, see `.env.example`). Secrets live only in `.env.local`: never print or commit them. The dev server needs the database, and sign-in in development uses `OTP_MODE=fixed` with `DEV_OTP_CODE`. There is no ESLint config checked in.

## Architecture

**Three apps share one codebase and one backend**, separated by route groups under `src/app/`, each with its own shell component in `src/components/`:

- Customer, mobile-first: `(auth)` (login, setup, no tab bar) and `(customer)` (cards, rewards, offers, outlets, history, notifications, profile), using `customer-shell.tsx`. The bottom/top nav is Card, Rewards, Offers, Outlets, Profile; History is reached from links on the card, rewards and profile pages.
- Cashier: `cashier/` (scan, customers, today), using `cashier-shell.tsx`. Staff sign in at `staff/login`.
- Management (ChaJoy staff), web dashboard: `(owner)/owner/*` using `owner-shell.tsx`: Dashboard, Customers, Loyalty card, Offers, Outlets, Staff, SMS, Activity log, Settings. Owner and manager only; the shell turns a cashier away and hides pages a role may not open.

**Backend layering** (`src/app/api/**/route.ts` → `src/server/domain` → Prisma). Route handlers are thin: they are built with `publicRoute` / `customerRoute` / `staffRoute` from `src/server/http.ts`, which do the origin check, authentication, the role's permission, Zod validation of params, query and body, and the uniform error JSON. All rules live in `src/server/domain/*` and take a Prisma client or a transaction. Pure rules (card arithmetic, daily room, undo window, permissions, phone, time) are in `src/lib/domain` and are shared with the apps; request/response shapes and error codes are in `src/lib/contracts`. Add an endpoint by adding a contract, a domain function (with a database test in `tests/db`), and a thin route.

**Data rules to keep** (details in the README):
- The stamp ledger (`StampEntry`) is append-only: DB triggers refuse UPDATE and DELETE; an undo is a new row. `Card` counters are a cache and must equal the ledger (`verifyLedger`, used by tests and `npm run db:verify`).
- Every write that changes a card locks it first (`lockCard`), after taking the program row shared (`getProgramLocked`), always in that order. Saving the program locks the program row, then cards in id order.
- Inside `db().$transaction` never run queries concurrently (no `Promise.all` on `tx`): there is one connection and the pg driver deprecates it. `Promise.all` is fine on `db()` outside a transaction.
- The game's coin ledger (`CoinEntry`) follows the same rules as the stamp ledger: append-only, balance = sum, lock the customer first, and every change has a test.
- Stamp requests carry an idempotency key; vouchers snapshot title and items when issued; voucher redemption is an atomic compare-and-swap; "ready/used/expired" is derived, never stored.
- All "days" are Asia/Dhaka calendar days (`src/lib/domain/time.ts`).
- Who changed something in management is recorded once, in `AuditLog` (`writeAudit`), not in `createdBy`/`updatedBy` columns. Counter work names its staff member on the ledger row. Sign-in rows (`OtpChallenge`, `Session`) are purged daily by `/api/cron/cleanup`.
- Never log secrets, codes, PINs, tokens or full phone numbers. Error messages name variables, never values.

**Auth.** Customers: phone + 6-digit code. Staff: phone + 6-digit PIN, and managers and owners add a one-time code. Sessions are opaque tokens (stored hashed) in httpOnly cookies `cj_c` / `cj_s` (`__Host-` prefixed in production). `src/middleware.ts` only checks the cookie exists; every API call checks the session for real, and a 401 sends the app to sign-in (`src/lib/api/client.ts`). Code requests are rate limited (30 s apart, 5 an hour per number), so a script should keep its session. `OTP_MODE=fixed` and `SMS_PROVIDER=console` are development only and refused in production, except on a deployment marked `DEMO_MODE=on` (a demo with demo data only: the server then requires `OTP_MODE=fixed`, `components/demo-ribbon.tsx` shows a "Demo version" strip on every page, `useDemo()` from `components/providers.tsx` tells pages, and `/` shows the app chooser). Never weaken these checks beyond that switch.

**Push notifications** (web push, customer app only). Switch on the Profile screen (`usePush` in `src/lib/api/push.ts`, browser helpers in `src/lib/push.ts`), service worker `public/sw.js` (shows notifications, caches nothing, keep it dependency-free), subscriptions in `PushSubscription`, server code in `src/server/push.ts` (a `PushSender` interface over `web-push`; null when the VAPID keys are not set, which switches the feature off) and `src/server/domain/push.ts`. Message text and the endpoint allowlist are pure code in `src/lib/domain/push.ts`. Pushes are side effects: send them with `afterResponse(name, task)` (`src/server/background.ts`) from the route after the response, never inside a transaction, and never fail the request because of them. Tests inject a fake sender with `setPushSenderForTests`. A subscription belongs to the customer who turned it on; keep the sign-out, shared-phone and erase clean-ups working. Chrome-family browsers refuse push in incognito, so browser tests need a persistent profile.

**Language and theme are cookie-backed and server-rendered.** `app/layout.tsx` reads the `chajoy-lang` (default `en`) and `chajoy-theme` (default `light`) cookies and sets `<html lang>` and the `dark` class on the server, so there is no flash. `components/providers.tsx` passes those initial values into `ThemeProvider` (`lib/theme.tsx`) and `I18nProvider` (`lib/i18n.tsx`). Their setters write the cookie and update `<html>` client-side. Do not move this to localStorage or a client-only effect.

**Bilingual copy is mandatory.** Every user-facing string must exist in Bangla and English. In Bangla write স্ট্যাম্প and রিওয়ার্ড in Bangla script, never the English words "Stamp" or "Reward" (acronyms such as QR, SMS and OTP stay as they are). Get helpers from `useI18n()` (client components only):
- `tx('বাংলা', 'English')` for inline copy.
- `l(text)` for `{ bn, en }` objects (the `Text` type) coming from data.
- `n(value)` for numbers. It groups digits and converts to Bangla digits in `bn` mode, so never render raw numbers.
Dates and times go through `src/lib/format.ts` (always Dhaka time). Server error codes become friendly bilingual text in `src/lib/api/messages.ts`.

**Client data layer** is `src/lib/api`: `client.ts` (fetch wrapper, `ApiError` with the server's code, global 401 handler), `provider.tsx` (SWR config), `session.ts`, and per-app hooks (`cashier.ts`, `admin-customers.ts`, `admin-config.ts`, `program.ts`, `branches.ts`, `history.ts`, `notifications.ts`). `adapters.ts` maps DTOs onto the UI types in `src/lib/data.ts` (`Customer`, `Voucher`, `Offer`, `Branch`, `HistoryItem`…), so screens never see the raw API shapes. Do not scatter `fetch` calls through pages. `src/lib/data.ts` holds only those UI types and ChaJoy's reference data (starting card, ChaJoy's 54 outlets from Google Maps, five sample offers), which `prisma/seed.ts` loads; it is not a source of customer data.

**Owner settings** (contact number and links for customers, card reward validity, inactive-after days, undo window, staff idle sign-out) live in `Setting` key `app`, typed and defaulted in `src/lib/domain/settings.ts`. Read them on the server with `readSettings(tx)` (`src/server/domain/settings.ts`), never hard-code those numbers; the apps read the public part with `usePublicSettings()` and management the whole set with `useAdminSettings()` (`src/lib/api/settings.ts`).

**The loyalty program** (stamps per card, reward items, daily limit, minimum purchase, expiry, welcome bonus, card colour) is one row in the database, served at `GET /api/program` and edited by the owner (`/owner/program`, optimistic `version`). Read the live card with `useProgram()` from `lib/api/program.ts` (ChaJoy's base card with the program applied, built by `buildShop` in `lib/program.ts`) and never hard-code 10 stamps. Saving a smaller `total` completes the cards of customers who already have enough stamps (the screen warns first, from `/api/admin/program/impact`). The daily limit is enforced by the server on every stamp; the cashier screen reacts to its answer.

**Penguin Run (the mini game, `/game`):** the canvas engine is `src/components/game/engine.ts` (no React, no network), the full-screen run with the poster ad break and results is `components/game/penguin-run.tsx`, the home screen is `app/(customer)/game/page.tsx`, and the card page shows `GameBanner`. Rules shared with the server (settings in Setting key `game`, defaults, and the caps: three coins a second, the daily road-coin limit, an ad needs its full length, at most 30 ad bonuses a day, outlets at least 8 s apart) are in `src/lib/domain/game.ts`; the server side is `src/server/domain/game.ts` (runs, ad views, claims, `verifyCoins`) and `admin-ads.ts` (poster ads and figures; pictures are checked by their bytes and kept in `Ad.image`). The coin ledger `CoinEntry` is append-only (trigger) and the balance is its sum: lock the customer row (`lockCoins`) before any change, never store a balance. Ads are poster ads only (a portrait picture plus a headline), managed under Management → Game & ads (`ads.manage` for managers, `game.manage` owner only for the reward and rules). Routes that carry a picture raise the body limit with `maxBody` in the route spec; leave the 64 KB default everywhere else.

**Refreshing:** nothing polls for news. SWR's reload on focus and on reconnect is off for every app (`provider.tsx`), and hooks set no `refreshInterval`, except the member QR (`useMemberQr`, rotates every minute, must stay) and the cashier app's Today screen and today's-customers list. Screens load when opened, after the person's own changes, and from a Refresh button: the customer header (`useWallet().refresh`, which reloads every customer key), the management dashboard and the activity log (`RefreshButton` in `components/owner-feedback.tsx`). Closing the member QR reloads the wallet. `lib/wallet.tsx` (`WalletProvider` in the customer layout, `useWallet()`, `useCardView()` for the stamp-press animation) derives the animation and the reward toast from the difference between one wallet and the next. Do not add timers back without being asked.

**Styling:** colour tokens are CSS variables in `app/globals.css` (light and `.dark`), exposed to Tailwind in `tailwind.config.ts` (for example `bg-surface`, `text-muted`, `border-line`, `bg-aqua`). Use the tokens, not raw hex, so dark mode works. Fonts (Baloo Da 2 for `font-display`, Hind Siliguri for body) are loaded in the root layout via `next/font`. Shared primitives (Button, Card, Badge, Switch, Segmented, Stepper, Field) are in `components/ui.tsx`; use `cn()` from `lib/cn.ts` to merge classes.

**Brand:** the customer app keeps to the logo's palette: lime `#97C334`, sunny yellow `#F5D900`, black `#171717`, white, with pink `#FF8A9A` and light lime `#C5E47D` as accents (no sky blue or aqua). `components/brand.tsx` has `BrandLogo` (black lettering in light mode, white in dark, rebuilt from the lime logo, which does not read on the pale background), `BrandIcon` (round badge) and `BrandPenguin` (the mascot alone, `public/brand/chajoy-penguin.png`). Use `EmptyState` (`components/empty-state.tsx`) for empty lists and `PenguinLoader` (`components/penguin-loader.tsx`) for loading, not grey blocks. The member QR opens full screen from `ShowQrButton` (`components/qr-sheet.tsx`).

**Offer bar:** `components/offer-bar.tsx` is the glossy announcement slider under the customer header (mounted in `customer-shell.tsx`). It rotates through the offers the customer can still use, links each one to `/offers#<id>`, is hidden on the Offers page, and can be dismissed until the next reload. Keep its text dark (`#171717`) on the lime gradient.

**Conventions:** import with the `@/*` alias (maps to `src/*`). Pages that use hooks or interactivity are client components (`'use client'`). Server-only modules start with `import 'server-only'`. Layouts must hold up from 360px phones to wide desktops, so check narrow widths when changing UI.

**Testing:** `npm test` needs `DATABASE_URL`; the database tests create and drop their own schema, so they never touch real data, but they do take a minute or two against Neon. Every ledger or voucher change needs a test, and the suites end by asserting the ledger invariants. The browser flows (customer, cashier, management) were exercised end to end with Playwright against the dev server; there is no checked-in browser test suite.
