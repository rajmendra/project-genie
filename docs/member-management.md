# Member Management and Billing

The supplied HTML files are imported directly into the existing authenticated partner panel. Their original markup and styles live in `client/src/templates/SCREEN.html`, `SCREEN1.html`, and `SCREEN2_updated-1.html`; they are not recreated as redesigned React forms.

`UploadedMemberScreen` renders each template in an automatically sized document inside the partner layout. It removes prototype scripts and sample rows, associates form labels with their controls, and connects the original controls to authenticated Genie API operations through `member-screen-bridge.js`. The original blue form, six-column blue-header table, green Edit Details button, yellow Renew button, and compact blue/green billing form are retained. Styles are isolated from the rest of the partner panel.

The Add Member template's Tailwind 3 styling is bundled locally in `member-form.generated.css`, so the live form does not load the Tailwind CDN. After changing its utility classes, regenerate that file from the project root:

```bash
npx --yes --package=tailwindcss@3.4.17 tailwindcss --input client/src/templates/tailwind-input.css --content client/src/templates/SCREEN.html --output client/src/templates/member-form.generated.css --minify
```

| Reference | Genie location | Behavior |
| --- | --- | --- |
| SCREEN.html | Member Master > Add Member | Contact and identity details, phone-to-WhatsApp copy, 1/2/3/6/12 month plans, calculated expiry, partial/full payment, due date |
| SCREEN1.html | Member Master > All Members | Saved members, contact numbers, membership dates, search and status filters, edit, renewal, CSV export |
| SCREEN2_updated-1.html | Member Master > Billing & Invoices | Separate Member ID and Member Name lookup, initial/due payments against outstanding memberships, renewal, generated invoices and payment receipts |

Members enrolled through Lead Master are registered in the same Member Master. Member creation, admission creation, invoice creation, and lead conversion share one database transaction. Renewals and payments also use transactions. Unique transaction references prevent a retried submission from charging or renewing twice.

Each renewal creates a separate admission. Existing balances remain attached to their original admissions and contribute to the member's total outstanding balance. Billing allows payment against any outstanding period. Invoices preserve the financial snapshot from when they were issued; subsequent payments generate separate receipts. Dashboard collections sum these receipts once.

## Product Rules

- Name is mandatory. Other personal/contact fields follow the optional status in SCREEN.html.
- A nonempty phone number is unique within the partner's selected branch, ignoring formatting.
- Plans use calendar months, clamped to the last day of the destination month (31 January + 1 month = 28/29 February).
- Membership end dates use the anniversary convention shown in the prototype. Renewal starts on or after that end date; overlapping periods are rejected.
- Registration can include zero or partial payment. Later payments must be positive and cannot exceed the outstanding balance.
- Expected payment date is optional and is cleared when the balance is fully paid.
- Partial payments retain the existing expected payment date unless it is explicitly changed or cleared.
- Member ID lookup is exact and case-insensitive. Name lookup matches a portion of the full name. When both are entered, both must match the same member.
- Unchecking Same as Contact Number clears the copied WhatsApp field, matching the supplied form. Editing a member restores that checkbox when both saved numbers match.
- When a renewal is booked in advance, All Members continues to display the active period's dates. The scheduled renewal remains in Membership History.
- Profile editing does not rewrite financial history. Plan changes use the renewal flow.
- Invoice download produces a standalone HTML document. Print supports the browser's PDF destination.
- Currency is INR, as in the supplied screens. No additional taxes are introduced.
- Business dates default to Asia/Dubai, matching the current partner-panel follow-up behavior.

## Verification

From `server`, run `npm test` with `MONGO_URI` and `JWT_SECRET` configured in `server/.env`. Tests use a uniquely named temporary database and clear only their own records. The database connection must support transactions.

`server/test/browser-smoke.mjs` runs the complete browser workflow against an isolated database, with the client dev server running on port 5178 and port 5001 available. Set `GENIE_BUILT_CLIENT=1` to serve and verify `client/dist` instead. Set `GENIE_PLAYWRIGHT_MODULE` to the installed Playwright module if it is outside the normal module path. Set `GENIE_REFERENCE_DIR` to the folder containing the uploaded HTML to verify the imported sources match. Screenshots and an invoice download are written under `artifacts/member-qa`, which is excluded from source control and deployment.

The existing Vercel project is `project-genie`; production variables remain configured there. `.vercelignore` excludes local environment files, dependencies, test code, and QA artifacts.

Production URL: https://project-genie-kappa.vercel.app

Verified on 11 November 2026: production build, twelve database tests, desktop/mobile browser workflow, and live login/registration/payment/renewal/invoice checks. The browser checks also cover WhatsApp reset, separate ID/name lookup, invoice print and download, and initial payment settlement. The live verification uses a temporary account that is removed with its records afterward. The existing five client lint warnings remain; there are no lint errors.

## Team Master and Session Master

The additional uploads are preserved in `client/src/templates/Team Master.html` and `client/src/templates/Session Mater.html`. The same uploaded-document renderer connects their controls through `operations-screen-bridge.js`; their prototype scripts and sample accounts/sessions are replaced with database-backed operations.

- `/team-master` supports creation, editing, deletion, designation, optional salary, actual branch assignments, module permissions, quick-reference search/filter, and password reset.
- New team accounts receive a unique Staff Code and generated initial password, shown once after creation. They use the existing login page. Passwords are hashed, resets revoke earlier staff tokens, and removed accounts cannot sign in.
- Staff see assigned branches and menu modules. The API checks current permissions on every request. Delegated Team Master users cannot grant broader access, manage a broader account, or change their own access.
- `/session-master` saves manual QR check-ins directly to Active Sessions, including when the History tab was selected. Repeated scans return the existing active session.
- Offline entries resolve an existing member in the selected branch and use the saved name. Online entries use the staff-entered app member ID/name; this is a manual check-in and does not verify an external app payment.
- QR input accepts a plain member ID, a JSON member reference, or a URL containing a member reference. Session start and end times come from the server.
- The branch's 60/90 minute default is persisted and affects new sessions. Active rows sort by ending soonest; expired rows move into same-day history. History uses completion date in `SESSION_TIME_ZONE`, then `BUSINESS_TIME_ZONE`, defaulting to `Asia/Kolkata`.
- `npm test` now runs 22 database tests. `test/operations-browser.mjs` verifies the built client or, with `GENIE_LIVE_URL`, the live site using a temporary account. `GENIE_REFERENCE_DIR` enables comparison with the uploaded HTML sources. Screenshots are stored in ignored `artifacts/operations-qa` and `artifacts/live-operations-qa` folders.
