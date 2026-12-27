# Genie Flow Coverage

Source: the shared Geine Flow FigJam board and Genie Flow Super Admin Panel Specification New.docx. Original references are read-only requirements, not deployment instructions.

## Confirmed Rules

- A newly onboarded outlet requires verified business registration and owner identity before QR issuance. Existing outlets retain their current operations and require verification before a new QR is issued.
- Payable without gateways means recorded cash and bank-transfer settlements. These are bookkeeping entries, not money transfers or gateway payments.
- Verification documents and expense receipts remain private, authenticated files, with PDF/JPG/PNG content validation and a one-megabyte per-file limit in durable MongoDB storage.

## Implementation Checklist

Verification complete: client build and lint pass; all 55 API tests pass, including tenant isolation, legacy-owner compatibility, document privacy, onboarding and approval, canonical pricing, saved commission rates, expenses, support privacy, Excel validation/commit/retry, and revoked access. The new admin browser workflow and the existing workspace and finance browser suites pass both locally and against production. Desktop and mobile screenshots were checked. The server dependency audit reports zero vulnerabilities. Production deployment and live health checks passed at https://project-genie-kappa.vercel.app. Production QA records were removed after verification.

| Module | Required Flow | Implementation | Verification |
| --- | --- | --- | --- |
| Dashboard | Date range, gain/expenses/profit, wallet, owner/outlet/user counts, live sessions | Implemented | Local and live checks passed |
| Users | Create, edit, filter, CSV, block and revoke check-in | Implemented | Local and live checks passed |
| Owners | Email login, onboarding, approve/deny, deactivate, restore | Implemented | Local and live checks passed |
| Outlets | Create, edit, expenses, trainers, documents, approve/deny, verified QR | Implemented | Local and live checks passed |
| Reports | Outlet/owner/user/remittance details, percentage cut, payable, profit, date filters, CSV | Implemented | Local and live checks passed |
| Support | Partner/team requests, centralized inbox, public replies, internal remarks, status | Implemented | Local and live checks passed |
| Expenses | Platform ledger, editing/deletion audit, receipts, date filters | Implemented | Local and live checks passed |
| Membership plans | Duration, services, title, amount/MRP, imagery, outlet mapping, approval, partner enrolment | Implemented | Local and live checks passed |
| Excel import | Templates, preview, validation, duplicate detection, row errors, transactional commit | Implemented | Local and live checks passed |
| Security | Real database roles, tenant scope, disabled accounts, private files, immutable financial history | Implemented | Local and live checks passed |
| Release | Regression tests, browser flows, responsive screenshots, push and live verification | Deployed | Production browser suites and health checks passed; Git records the release |

## Operational Boundaries

Settlements are recorded bookkeeping entries; this release does not transfer money. Existing CRM subscription quotes remain review-only. Support conversations are in-app, not external SMS/email delivery. Plan imagery accepts HTTPS image URLs. Reports export CSV and provide a print view for browser PDF output. Import templates are Excel workbooks, limited to 100 rows and 1 MB with ZIP expansion checks, row validation and all-or-nothing commits. Initial account credentials are returned once and are not persisted in import results.

Commission is snapshotted on new payment invoices. Older invoices without a saved commission rate contribute zero commission rather than inferring historical charges from today's outlet percentage. Wallet balances and active sessions are current values; financial activity and registrations use the selected report date range.
