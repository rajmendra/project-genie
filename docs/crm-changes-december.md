# CRM Product Changes - December 2026

The two-page `CRM Changes.pdf` and the ten requested changes inform this update. The uploaded HTML references remain intact; a shared `workspace-theme.css` gives the embedded screens a consistent visual treatment. The React workspace shell and overview use the same restrained layout, table styling, spacing and navigation.

## Visual Design

- Partner and Super Admin workspaces share charcoal navigation, coral primary actions, neutral work surfaces and consistent typography, tables, forms and dialogs. Uploaded HTML screens receive the same theme without changing the original files.
- Super Admin has a dedicated request inbox with live status totals, URL-linked status views, search/date filters, a partner/contact inspector and the existing approval/rejection dialog. Status tabs support keyboard navigation.
- On phones, request details follow the inbox and selecting a request brings them into view. The overview keeps member identity, remaining session time and actions visible without horizontal scrolling.

## Navigation And Gym Scope

- Wallet Master is removed from navigation. Its old URLs redirect to Account Master; existing balances and ledger data are retained there.
- Separate Branch Master and Plan Master sidebar entries are consolidated into **Gyms & requests** and **Members > Plans & packages**. Package editing remains available.
- The header includes **All gyms**. Read APIs restrict aggregation to the current account's assigned gyms. Single-gym writes require an explicit gym selection; member payment/renewal writes resolve the member's actual gym.
- Overview reports actual active members, recorded monthly collections, expenses, enquiries, seven-day collections, sessions, follow-ups and upcoming expiries. Older responses cannot overwrite the selected gym's totals.

## Product Workflows

- Gym requests are persisted as pending and reviewed in `/admin/gym-requests`. Only a database-authorized Super Admin can approve/reject. Approval atomically creates a gym and assigns it to the requesting partner, not automatically to every staff account. Rejection requires a review reason. Repeated approvals cannot create duplicate gyms.
- A separate Super Admin account is provisioned outside the public API. There is no public endpoint for promoting an account or granting this role. Existing partner and staff accounts retain their roles.
- Team permissions expose module-level view, create, edit and delete controls. Existing legacy assignments retain their earlier access until edited; newly configured action rights are checked on every API request. Delegated team managers cannot grant or manage broader access than their own.
- Member registration and lists expose payment mode. Custom dates are available after Annual in registration and renewal plan selection. End dates are validated server-side and renewals cannot overlap the previous period. Package selections still use canonical gym-specific prices/durations, preserving earlier invoice snapshots.
- Expense history and Delete Record both expose edit/delete actions. Updates validate fields and record an audit entry; deletion is soft and excludes the record from operational totals.
- Session Master removes QR values and the scan-entry interface, retains live sessions/history and gym slot settings, and adds search/type/date filtering. Existing authenticated check-in APIs remain compatible with existing integrations.
- Notifications > By Team supports manual notifications with authenticated authorship, gym scope, priority and idempotent submission. These are portal notifications, not external SMS/email delivery.
- Member, team, package/history, expense, notification, gym request, contact history, session and remittance views provide appropriate filters. Account transactions have the filters below the section heading.

## Verification And Operation

Run `npm test` in `server`. Test suites use isolated QA databases and remove their temporary collections on completion; they never drop the production database. `test/workspace-browser.mjs` serves the production client build locally or targets `GENIE_LIVE_URL`, exercising gym request approval/rejection, status views, keyboard navigation, custom-date admission/renewal, package editing, expense edit/delete, notifications, team permissions and desktop/mobile layouts. Super Admin is checked at five viewport widths. QA accounts and approved QA gyms are removed afterward.

Build the client with `npm run build` and run `npm run lint`. The existing Vercel project and production environment are used for deployment. Generated Super Admin credentials are saved only in the ignored local `artifacts` directory with owner-only file permissions, never committed or shipped in the website. Change the generated password after first sign-in.

Commercial CRM subscriptions remain review-only quotes, as before this redesign. This update does not add a payment gateway, real charges, biometric integration or external message delivery.
