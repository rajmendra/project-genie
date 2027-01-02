# Member App and Gym Onboarding

## Member Web App

- Entry: `/member/login`, separate from partner/staff login and credentials.
- Owner issues or resets access from Member Master > member details. Credentials are shown once, passwords are hashed, reset revokes existing member tokens, and first sign-in requires a password change.
- Personal memberships, available gym packages, payment receipts with download/print, attendance, profile contact editing, support requests and public replies are linked to CRM records.
- Check-in accepts the verified outlet QR link and requires an active membership at the assigned gym. Check-out ends only the signed-in member's session. No camera scanning, online checkout or native app-store package is included.
- Membership purchase/renewal requests are support requests, not completed financial transactions. Staff continue to record actual memberships/payments through the CRM.

## Gym Onboarding

- Super Admin entry: Gym request review > New Gym Onboarding; select the gym owner account. The onboarding form is removed from the partner workspace and full onboarding submission/document upload is restricted to Super Admin. Available on mobile and desktop.
- Fields: gym name, owner name, mobile, WhatsApp, email, full address, latitude, longitude, optional altitude, GST registration/GSTIN and notes.
- Browser geolocation is opt-in and may be entered manually.
- Required files: Aadhaar, PAN, owner photo and business registration/trade licence. GST certificate is required when GST registered. PDF/JPG/PNG, at most 1 MB each; photo JPG/PNG only.
- Files are stored privately in MongoDB, never public URLs. Owner and Super Admin access is authenticated; other partners and staff cannot download them.
- Super Admin downloads and verifies/rejects individual documents in Gym Request Review. All required current documents must be verified before approval.
- Approval creates an outlet pending operational approval and transfers documents to the outlet. Existing outlet approval and QR verification gates remain in place.
- Existing basic requests are retained for compatibility; the new onboarding UI submits the complete version.

## Verification

New integration tests cover member provisioning, forced password change, role separation, private profile fields, self-scoped support, token revocation, coordinate validation, document verification and document transfer. Opt-in Playwright testing exercises real member login/password change and renders all six member views and onboarding at 390px and 1440px widths. Test data lives in an isolated database and is removed afterward.
