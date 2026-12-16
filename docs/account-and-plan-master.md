# Account and Plan Master

The 26 November uploads are preserved in `client/src/templates/My Plan Master.html` and `client/src/templates/Account Master New 1.html`. `UploadedMemberScreen` retains their markup/styles, removes demo scripts/sample data and connects controls to authenticated APIs through `finance-screen-bridge.js`.

## Screen Connections

| Screen | Route | Connected behavior |
| --- | --- | --- |
| Account Master | `/account-master` | Assigned branch balances, manual recharge/activity ledger entries, transactions, date/type/search filters, CSV, daywise statistics, Team/Member links |
| Branch Master | `/branch-master` | Read-only assigned branch directory, actual managers and no financial data for directory-only staff |
| Plan / Package Master | `/plan-master` | Gym package create/edit/archive, actual enrollment counts, CRM subscription review catalogue/history |

Gym packages appear in Add Member, Billing renewal and Lead admission. The server validates the selected package against the authenticated tenant and branch, applies canonical price/calendar-month duration and saves a snapshot. Updating or archiving a package never rewrites existing admissions or invoices. Custom memberships remain available.

Account Master and the existing Wallet Master use the same wallets and transaction history. A unique partner/branch wallet index, database transactions and operation keys prevent lost balance updates, overdrafts and repeated financial submissions. Existing lead-greeting deductions also use the ledger service. Recharges and activity entries recorded through the partner console are explicitly manual bookkeeping, not payment-provider transactions.

Staff access uses current Team Master branch/module assignments, not the uploaded role simulator. Account Master permission allows finance for assigned branches; Branch Master permission alone allows only directory data. Partner-console users cannot create admin bonus/refund entries. Branch creation remains outside these screens.

## Review Boundaries

The uploaded CRM catalogue's prices/features are proposals, not approved subscriptions or integrations. Saving a CRM plan switch/renewal records a **review** quote, dates and history with zero paid amount. It does not charge a wallet, activate paid services, issue a paid invoice, configure GST, connect biometrics or send messages through an external provider. Monthly, Quarterly and Annual review quotes use the prototype's proposed discounts. Actual active member counts are used for capacity checks.

A real payment gateway, approved pricing/tax rules and verified provider callbacks are required before enabling commercial subscription activation. The current implementation intentionally does not assume these details.

## Verification

`npm test` from `server` runs 32 database tests, including wallet validation/atomicity/idempotency, scope permissions, shared wallet data, package snapshots/renewals/archive, lead admission and review-only subscriptions. It requires the existing `MONGO_URI`/`JWT_SECRET` and a transaction-capable MongoDB deployment; each test suite uses a unique temporary database and clears only that database's records.

After `npm run build` from `client`, run `node test/finance-browser.mjs` from `server`. Set `GENIE_PLAYWRIGHT_MODULE` when Playwright is installed outside normal module resolution; optionally set `GENIE_REFERENCE_DIR` to the uploaded files' directory. The script serves the production build locally, creates an isolated account/database, verifies desktop/mobile flows and saves screenshots under ignored `artifacts/finance-qa`.

Set `GENIE_LIVE_URL` to verify the deployed site with an isolated QA account using `.vercel/.env.production.local`. Only that temporary account's records are removed afterward. Production credentials are never included in the source review archive. Existing member and operations browser regression scripts remain available.

## AI-Assisted Review

For this React/Express/MongoDB CRM already hosted on Vercel, v0's full GitHub-repository import and existing Vercel-project connection are a suitable review path: https://v0.app/docs/git-import . Replit is an alternative that accepts complete GitHub repositories or ZIP source bundles: https://docs.replit.com/build/import-from-providers . Import the full application and data models, not HTML screenshots alone.

Use a preview deployment and separate test database. Configure secrets in the destination's secret/environment manager, never in uploaded source. Review role permissions, branch boundaries, admissions, renewal/payment history and financial records before approving production changes; an AI import does not establish that these workflows are correct.
