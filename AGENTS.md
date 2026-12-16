# AGENTS.md

Shared guidance for AI coding agents (Codex, Claude Code and others) working in this repository. `CLAUDE.md` only imports this file, so edit the rules here.

커피 주유소 (Coffee Station): a React Native app (`frontend/`), an Express 5 + MySQL API (`backend/`) and Python mock review jobs (`ai-jobs/`). Docs, UI text, code comments and commit messages are in Korean.

## Commands

**`npm run dev` (root or `backend/`) is not just a server start.** It can fill in missing or placeholder values in `.env`, install dependencies, start or create a local MySQL container, back up and migrate the local DB, seed Haengsin data, and enable the local test owner login (code `DEVOWN`). It refuses production and remote databases. Ask the user before running it. The `dev:mvp*` commands skip that setup and leave `.env` alone, but every server start also runs the order maintenance sweep, which can update orders in the configured DB and call KakaoPay. Options are in `docs/development-startup.md`.

Backend (`backend/`):

```powershell
npm run dev                                   # full local setup, then tsx watch on port 8080
npm run dev:mvp                               # mock catalog, no DB setup, no external AI
npm run dev:mvp:db                            # queries an already prepared MySQL, no external AI
npm run dev:mvp:claude                        # same DB, real Claude calls
npm run smoke:mvp                             # against a running dev:mvp server
npm run typecheck
npm test                                      # tsc build, then node --test tests/*.cjs
npm run build; node --test tests/quota.cjs    # single file: tests load dist/, so build first
node --test --test-name-pattern "..." tests/quota.cjs
```

`npm run dev:watch` skips the launcher, but `server.ts` still prepares the DB in development unless `DEV_DB_AUTO_SETUP=false`.

Frontend (`frontend/`, Node >= 22.11):

```powershell
npm start                                     # Metro
npm run android                               # debug build, installed as com.coffeestation.dev
npm run typecheck
npm run lint
npm test                                      # if files time out under load: npx jest --maxWorkers=2
npx jest __tests__/ownerInvite.test.tsx       # single file; -t "name" for one test
npm run build:android:apk                     # needs production.apiBaseUrl (HTTPS) and release signing
```

The emulator reaches the host backend at `http://10.0.2.2:8080`. A USB device needs `adb reverse tcp:8080 tcp:8080` and `http://127.0.0.1:8080` saved in the app settings.

ai-jobs (`ai-jobs/`, Python 3.11+, after installing `requirements.txt`):

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p 'test_*.py'
```

### MySQL tests

`npm test` skips real-MySQL tests unless their variable is set: `QUOTA_TEST_PORT`, `COMMUNITY_TEST_DB`, `MIGRATION_TEST_DB`, `DEV_BOOTSTRAP_TEST`, `MENU_BOARD_TEST_DB`, `COMMERCE_TEST_DB`, `MEETUP_TEST_DB`, `OWNER_INVITE_TEST_DB`, `OWNER_MANAGEMENT_TEST_DB`, `PURCHASE_TEST_DB`, `COACH_TEST_DB`, `COUPON_TEST_DB`. Run them only against an isolated test DB, never the app DB; each expects its own DB name pattern (for example `coffee_coach_test_<n>`), and `OWNER_INVITE_TEST_DB` also needs `JWT_SECRET`. CI (`backend-tests.yml`) covers the first six; it does not run the last six, nor any frontend check.

## Configuration

- One root `.env` serves both apps; `.env.example` lists names only. Do not read, edit or commit `.env`.
- Production secrets are filled into `process.env` by `backend/scripts/start-with-secrets.cjs` from AWS Secrets Manager (`COFFEE_SECRETS_ID`, read with the EC2 instance role) before the server loads. Add a new secret both to its allowlist and to the secret, and to `requiredServerKeys` if an enabled feature needs it; allowlisted keys missing from the secret are blanked, never taken from `.env`. `production-db-with-secrets.cjs` runs the DB tool with only `DB_PASSWORD` from the secret. See `docs/secrets-manager.md`.
- Backend: add new settings to `loadSettings` in `src/config/env.ts` instead of reading `process.env` in feature code (the existing OCR, KakaoPay and `DEV_OWNER_*` reads are exceptions). With `NODE_ENV=test` the `.env` file is not loaded.
- Frontend: `babel.config.js` allowlists the few `.env` values that may enter the bundle. Server secrets must never be added there. Server addresses come from `config/app-environments.json`.
- `EXTRACTION_MODE` (`mock` | `claude`) selects natural-language extraction (`claude` needs `ANTHROPIC_API_KEY`; the old value `gemini` is mapped to `claude` when the key is set; without it development falls back to `mock` with a warning and production refuses to start). All Claude calls go through `src/common/llm.ts` (structured JSON output, server-side validation; tests replace `llm.extract`/`llm.json`); `MVP_CATALOG_MODE` (`mock` | `mysql-seed`) selects the catalog. Product recommendation search requires `mysql-seed`. It serves DEMO rows and owner-verified OWNER rows: never present DEMO prices as verified.

## Backend architecture

- New features go in `src/modules/<feature>/` with `router.ts` (default export), registered in `app.ts` above `notFound`/`errorHandler`. Do not add routers to `src/routes/` (legacy).
- **Registration order in `app.ts` matters.** `/api/owner`, `/api/cafes`, `/api/users` and `/auth` are each shared by several routers, and the first match wins, so check for path overlap. The owner and receipt routers are registered before the global 1 MB `express.json` because they parse their own bodies with other limits; a new route with large uploads must do the same.
- Paths start with `/api/`, except `/health`, `/stores` and `/auth`, which the app already calls without it.
- Success is `res.json(ok(data))` → `{ success, data, message }`. Expected failures throw `new AppError(status, message)`; Express 5 forwards async errors, so handlers do not need try/catch to respond. Status codes: 400 input, 401 auth, 404, 409 state conflict, 422 unsupported condition, 429 limit, 503 DB or external service unavailable.
- **Auth** (`modules/auth`): `POST /auth/kakao/start` issues a single-use `state`/`flowToken` (5 minutes) that `POST /auth/kakao` must return with the code. Access tokens carry a `sessionId`; refresh tokens are stored only as hashes and rotated within the session. `requireAuth` checks the token **and** the DB (active user, unrevoked session), so logout also invalidates outstanding access tokens. Read `authOf(res).userId`; for optional login use `authenticatedUser(req, false)`. Call `assertAccessTokenSigner()` before consuming a login flow or rotating a token. Go through the `userStore` object so tests can stub its methods.
- **Commerce** (`modules/commerce`): time deals, orders and KakaoPay. Read `docs/deals-orders-kakaopay.md` before changing it. The rules that must hold:
  - The server computes the amount. An order's `expectedTotal` is compared with it before stock is reserved, and a difference is a 409. Creation is idempotent per request key, and deal edits check `revision`.
  - Status goes `PENDING_PAYMENT → PAID → ACCEPTED → READY → PICKED_UP`, or ends in `CANCELLED`/`FAILED`. Approve, cancel and owner transitions run under `withOrder` (a per-order MySQL lock), and the payment state is saved before each provider request that changes a payment.
  - A lost provider response is reconciled by looking up the stored TID; do not start a new payment or assume success. While a result is unknown the order stays open. After payment, stock is restored only once the full refund is confirmed.
  - `startOrderMaintenance` (every 15 s from `server.ts`) expires unpaid orders, refunds unaccepted ones and reconciles unfinished payments.
  - New payments always use KakaoPay. `PAYMENT_MODE` is ignored (including old `mock` values); without `KAKAOPAY_*` settings payment is unavailable (503, `paymentAvailable: false`). Never add a fake success path. Existing `MOCK-` TIDs retain cleanup-only cancel/refund handling without provider calls. Tests stub `paymentGateway`.
- **Owner features**: `ownerInvites` (codes, `cafes.owner_id` linking, and the local-only `/auth/dev/owner` login), `ownerManagement` (menus, statistics, price requests), `commerce` (deals, orders) and `menuBoard` (OCR scan, diff, bulk apply, plus `/me` and `/dashboard`). Every query must be limited to the cafe owned by the logged-in account. The development owner must stay unusable outside loopback development.
- **OCR** (`menuBoard/ocr.ts`, `routes/receipts.ts`): real CLOVA calls are paid. Local development uses the shared directory from `config/ocrUsage.ts`; explicit production demo mode uses login, per-user MySQL quota and `ocr_monthly_budget` shared across receipt/menu-board calls. Reserve before sending, never retry, and do not refund uncertain attempts. `CLOVA_OCR_CALL_LIMIT` defaults to 0. See `docs/production-demo.md`.
- **Personal records**: `purchases` (manual entries, or OCR entries that are verified only through a confirmed receipt) and `caffeine` (intakes) accept batches with an idempotency key. Dates and months are computed in Korean time. The app calls `caffeine` through `frontend/src/api/caffeine.ts`, mainly from `CaffeineScreen`. Adult reference 400 mg is a server constant, and intakes with unknown caffeine are counted separately, never as 0.
- **Receipt rewards and coupons** (`modules/coupons`): `POST /api/receipts/scan` leaves a `PENDING` `receipts` row and returns its `id` only for a signed-in user whose receipt has store, payment time and total from OCR (within 30 days); otherwise it returns `verificationNote`. Saving a purchase batch with `source: "ocr"` + `receiptId` confirms it; every third confirmed receipt of a user issues one 1,000 KRW coupon in the same transaction (`issue_key` `RECEIPT:<userId>:<n>`, UNIQUE), and the app shows the progress as 3 stamps. The optional `receiptCafeId` is the store the user confirmed. It grants review eligibility and owner credit only when it is one of the scan's `storeCandidates`, proven by `receiptCafeProof` (the HMAC the scan returned, `modules/receipts/storeProof.ts`). Only candidates with evidence are signed (`storeProofCafeIds` in `menuMatching.ts`): the confirmed store, or if none, stores matching the OCR road address or the full store name; same-brand branches are display-only; any other store is rejected with 400. Omitting it retains the OCR match; `null` unlinks it, and a store found by free search is kept only as the name in the purchase history. Reviews and owner statistics read receipts through `verifiedReceiptFrom` (`modules/receipts/verifiedCafe.ts`), which also excludes receipts whose purchase cafe differs from the link. `confirmed_hash` UNIQUE blocks reuse across accounts. Coupons apply to regular menu orders only; time deals reject `couponId` with 422. Verification uses OCR values. Coupons expire after 30 days and expiry is computed on read. See `docs/api.md`.
- **Recommendations** (`modules/recommendations`): three flows share one router. The product flow is `/search` and `/chat/prepare` → `/chat/confirm` (`productSearch`, `productChat`); `/mvp/*` is the development demo (`midterm*`); `/`, `/prepare`, `/confirm` are the older mock paths (`service`). In the product flow the model only extracts conditions; the server decides SQL, prices, cafes and ranking, and the user must confirm extracted conditions (a signed proposal) before searching. `productReasons` (Claude-chosen reasons) exists but is not wired to the router, although `docs/api.md` still describes it.
- Production demo flags default off and require a DB CA. Only product recommendation routes may be explicitly enabled; legacy/MVP recommendation routes and mock review summaries remain blocked. Product chat and caffeine preview use separate user-key namespaces in `MysqlQuotaStore`. The caffeine coach calls `searchProducts` directly, so its menu candidates use the same guard through `recommendations/availability.ts`. Keep authentication, proposal ownership, quotas and the production guards intact.
- **Transactions**: use `transaction()` from `config/transaction.ts`. It destroys the connection when rollback fails.
- **Tests** are `tests/*.cjs` with `node:test`. Set `process.env.NODE_ENV = 'test'` at the top before requiring `../dist/...`. Default tests stub `pool.query` and `fetch`.
- API changes must also update `docs/api.md` or the feature's own doc in `docs/`.

### Database changes

- `sql/schema.sql` is for new databases; changes to existing ones go in `sql/migrations/`. Never edit an applied migration.
- **File numbers do not define the order**: 001, 002, 007, 008 and 010 each have two files, some are historical (004 must not be applied to new databases), and 005 needs `scripts/migrate-auth.cjs` (`npm run db:community`), not just its SQL.
- The real order is the manifest in `backend/scripts/prepare-development-db.cjs`, recorded in the `app_migrations` table. A new migration must be registered there, with tests for both an empty and an existing DB, and described in `sql/migrations/README.md`.
- Automatic development seeds only add missing rows and preserve OWNER prices, members and reviews. Production never runs automatic setup. Only the explicitly approved `production-db.cjs --refresh-haengsin` procedure may refresh confirmed team seed data, retaining IDs and refusing owner-linked/modified/protected data. See `docs/production-demo.md`; do not bypass the development remote-DB guard.

## Frontend architecture

- **HTTP**: everything goes through `apiFetch` in `src/api/client.ts` (base URL, token, envelope unwrapping, 20 s timeout, `ApiError` with status). Screens use either `api`/`useResource` from `src/app/api.ts` or typed functions in `src/api/endpoints/`. Screens also call APIs that have no backend yet (such as `/api/coupons`); check `backend/src/app.ts` before assuming one exists.
- **Cache**: `useResource` keys are `['coffee-api', baseUrl, account, path, query]`. After writing menu prices, invalidate related paths as `refreshMenuPrices` in `endpoints/menuBoard.ts` does.
- **Mocking**: mocks in `src/api/mocks/` are switched by `env.useMockApi` (`src/utils/env.ts`; on in dev unless `USE_MOCK_API=false`, always off in release). Owner invite calls use mocks only for preview sessions; a real service session always calls the server. Mark unagreed endpoints `// TODO(백엔드 협의)`.
- **Two session stores**: `authStore` owns the login (memory only, numeric user ID; the app does not call the refresh API). `sessionStore` is a read-only view derived from it with string IDs, which most screens use. Preview tokens starting with `mock` produce no `sessionStore` user, and `apiFetch` blocks their writes and private reads under `/api/`, apart from development recommendation POSTs and local receipt scans.
- **Two preference stores**: `preferenceStore` (onboarding) and `personalStore`. Both the onboarding and settings screens save through `integration/ParkPreferencesRoute`, which rolls back the first store if the second fails; `ParkStateBridge` mirrors on startup. State is published only after storage succeeds.
- **Purchases** exist both on the server and locally in `personalStore`; only `local-` manual, unverified records are editable.
- **Navigation**: `src/navigation/RootNavigator.tsx` uses one native stack; the logged-in group is keyed by `sessionRevision`, so a new login remounts it. `__tests__/parkNavigation.test.tsx` asserts the route lists, so update it when adding a screen. The bottom tab bar is a custom component, not a tab navigator. The owner-invite deep link (`coffeestation://owner/invite?code=`) is handled by `OwnerInviteLinkBridge` with `navigationRef`, not by React Navigation linking.
- **Orders**: while an order creation response is uncertain, `OrderScreen` freezes the original quote and inputs and retries with the same request key. A price change needs a new quote and renewed consent.
- **UI**: reuse the components and `tokens` in `src/app/ui.tsx`; no hardcoded colors. Shared domain types are in `src/app/domain.ts`.
- **Menu boards**: a menu option is identified by name + size + temperature (`HOT`, `ICE`, or `null` for unconfirmed). Keep temperature through scan, review, registration and diff, and never guess an unrecognized size, temperature or price unit: the owner confirms it.
- Tests use react-test-renderer, in `__tests__/` and beside some screens. AsyncStorage and WebView are mocked in `jest.setup.js`.

## Git workflow

- PRs always target `develop`; `main` is only for releases and demos. Branches: `feature/<issue>-<name>`, `fix/<issue>-<name>`, `docs/<name>`, `chore/<name>`. Commits: `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `test:` followed by a Korean description.
- Stage files individually (no `git add .`) and confirm `.env` is not staged.
- Fill in `.github/PULL_REQUEST_TEMPLATE.md` and tick only checks that were actually performed. Mock tests do not count as verification of real MySQL, Claude, Kakao, CLOVA or devices; report those separately.
