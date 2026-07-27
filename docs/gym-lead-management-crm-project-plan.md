# Gym Lead Management CRM - Product Validation Plan

## Document Purpose

This document captures the proposed product plan for enhancing Project Genie into a gym-focused lead management CRM. It is intended for product, operations, and stakeholder validation before implementation.

The plan covers lead capture, follow-up management, SMS and WhatsApp greetings, wallet deductions, admission conversion, invoice generation, reporting, and dashboard requirements.

## 1. Project Objective

Create a CRM system for gyms to manage leads from first enquiry through follow-up, enrollment, payment, and invoice generation.

The system should help gym users:

- Capture leads using phone and WhatsApp numbers.
- Schedule and track follow-ups.
- Send greeting messages by SMS, WhatsApp, or both.
- Deduct communication charges from wallet balance.
- Move leads through defined sales stages.
- Convert successful leads into admitted members.
- Generate invoices after admission.
- Track lead, follow-up, admission, wallet, and collection reports.

## 2. Lead Master Module

### 2.1 Add Lead

When a gym user adds a new lead, the default stage should be:

- New Lead / Fresh Lead

### Required Fields

- Phone Number
- WhatsApp Number
- Same as Phone Number checkbox
- Lead Name
- Follow-up Date
- Follow-up Time

### Optional Fields

- Email ID
- Source
- Remark

### Phone And WhatsApp Logic

- User enters the Phone Number.
- WhatsApp Number is a separate field.
- If Same as Phone Number is checked, WhatsApp Number auto-copies from Phone Number.
- If Same as Phone Number is unchecked, the gym user can enter a different WhatsApp number.

## 3. Add Lead Actions

Two lead creation actions should be available.

### Option 1: Add Lead

This action only saves the lead in the system.

### Option 2: Add Lead With Greeting Message

When selected, the system should ask the user to choose one delivery option:

- Send via SMS
- Send via WhatsApp
- Send via Both

Based on the selected option:

- SMS message is sent.
- WhatsApp message is sent.
- Or both messages are sent.

Wallet amount should be deducted according to the selected message type.

## 4. Greeting Message Template

The greeting message should be predefined initially.

Dynamic fields:

- Gym Name
- Lead Name

Example template:

```text
Hi Mr. {{Lead Name}},
Thank you for showing interest in {{Gym Name}}.
We are happy to assist you with your fitness journey.
Our team will contact you soon for further details.

Regards,
{{Gym Name}}
```

Future enhancement:

- Add a Greeting Message Template Editor so each gym can manage its own approved greeting text.

## 5. Wallet And Transaction Logic

When a greeting message is sent, wallet deductions and transaction records must be created.

### SMS Selected

- SMS charge is deducted from wallet.
- SMS transaction entry is created.

### WhatsApp Selected

- WhatsApp charge is deducted from wallet.
- WhatsApp transaction entry is created.

### Both Selected

- SMS and WhatsApp charges are deducted from wallet.
- Separate transaction entries are created for each message type.

### Low Wallet Balance

If wallet balance is too low:

- System shows an insufficient balance message.
- Message is not sent.
- Lead save behavior must be confirmed by product:
  - Option A: Save the lead without sending greeting.
  - Option B: Stop the full action until wallet is recharged.

## 6. Manage Lead Module

Manage Lead should include the following views:

- Today's Follow-up
- Upcoming Follow-up
- Overdue Follow-up
- Closed Leads
- Successful Enrolled Leads
- Disqualified Leads

## 7. Today's Follow-Up

Today's Follow-up should show leads where follow-up date is today.

Display order:

- Nearest follow-up time first.
- Later follow-ups after that.

Columns:

- Lead Name
- Phone Number
- WhatsApp Number
- Follow-up Time
- Current Stage
- Last Remark
- Status
- Action Button

## 8. Overdue Follow-Up Logic

If the follow-up time has passed and no action is taken:

- Status should show as Overdue.
- Row should be highlighted in red.
- Delay time should be shown.

Example:

```text
Follow-up time: 6:00 PM
Current time: 8:00 PM
Status: Overdue by 2 hours
```

## 9. Follow-Up Action Page

When the user clicks Action on any lead, a follow-up page should open.

Fields:

- Stage dropdown
- Remark
- Next Follow-up Date
- Next Follow-up Time
- Submit button

## 10. Lead Stage Options

Suggested stage names:

1. New Lead
2. Contacted
3. Interested
4. Prospect - Follow-up Required
5. Did Not Pick
6. Switched Off / Out of Network
7. Not Interested
8. Disqualified
9. Admission Discussion
10. Successful Enrolled

## 11. Stage-Based Logic

### Prospect - Follow-Up Required

Use when the customer says:

- Call me after 2 days.
- I will think and confirm.
- I will make payment later.

Required fields:

- Next Follow-up Date
- Next Follow-up Time
- Remark

After submit:

- Lead moves from Today's Follow-up to Upcoming Follow-up when the next follow-up date is in the future.

### Did Not Pick

Required fields:

- Remark
- Next Follow-up Date
- Next Follow-up Time

Example remark:

```text
Customer did not answer the call.
```

### Switched Off / Out Of Network

Required fields:

- Remark
- Next Follow-up Date
- Next Follow-up Time

### Disqualified / Lead Closed

Use when:

- Customer joined another gym.
- Customer is not interested.
- Phone number is wrong.
- Lead is duplicate.
- Budget issue.

Logic:

- Next Follow-up Date is hidden.
- Next Follow-up Time is hidden.
- Lead is marked as closed.
- Lead is removed from active follow-ups.

### Successful Enrolled

If stage is Successful Enrolled:

- Next Follow-up Date is not required.
- Next Follow-up Time is not required.
- User enters a remark such as Admission Taken or Membership Taken.
- Submit button changes to Next.

After clicking Next:

- System opens the Admission / Membership Form.

## 12. Admission / Membership Form

Fields:

- Member Name
- Phone Number
- Membership Type
- Package Name
- Membership Duration
- Start Date
- End Date
- Total Amount
- Discount
- Paid Amount
- Balance Amount
- Payment Mode
- Payment Remark

Calculated fields to confirm:

- Balance Amount = Total Amount - Discount - Paid Amount
- End Date may be calculated from Start Date and Membership Duration, or entered manually.

## 13. Auto Invoice Generation

After admission form submission, the system should:

- Generate an invoice automatically.
- Create a unique invoice number.
- Save the invoice in the system.
- Allow download and print.
- Optionally share invoice by SMS or WhatsApp.

Invoice should include:

- Gym Name
- Member Name
- Phone Number
- Membership Type
- Amount Paid
- Balance Amount
- Payment Mode
- Date

Validation needed:

- Invoice numbering format.
- Whether GST/tax details are required.
- Whether invoice template must include gym logo, address, and registration details.

## 14. Reports

### Lead Report

Filters:

- Date range
- Stage
- Counselor
- Source
- Follow-up status

### Follow-Up Report

Shows:

- Today's follow-ups
- Upcoming follow-ups
- Overdue follow-ups
- Completed follow-ups

### Admission Report

Shows:

- Total admissions
- Total collection
- Pending amount
- Membership type wise report

### Wallet Report

Shows:

- SMS deductions
- WhatsApp deductions
- Recharge history
- Balance

## 15. Dashboard

Dashboard widgets:

- Total Leads
- Today's Follow-ups
- Overdue Follow-ups
- Upcoming Follow-ups
- Successful Enrollments
- Disqualified Leads
- Wallet Balance
- Today's Collection
- Monthly Collection
- Conversion Rate

## 16. Recommended Add-On Features

Recommended features for later phases:

1. Duplicate phone number detection
2. WhatsApp click-to-chat button
3. Call button
4. Lead history timeline
5. Follow-up reminder notification
6. Missed follow-up alert
7. Counselor performance report
8. Lead source tracking
9. Greeting message template editor
10. Wallet recharge module
11. Auto invoice sharing
12. Membership renewal reminder

## 17. Complete Workflow

```text
Add Lead
-> New Lead / Fresh Lead
-> Optional Greeting Message via SMS, WhatsApp, or Both
-> Wallet Deduction
-> Today's Follow-up / Upcoming Follow-up
-> Follow-up Action
-> Stage Change
-> Next Follow-up OR Disqualified OR Successful Enrolled
-> Admission Form
-> Invoice Generation
-> Closed as Member
```

## 18. Suggested MVP Scope

The following scope is recommended for the first production-ready release.

### MVP Must-Have

- User authentication.
- Gym/partner profile context.
- Lead creation with phone and WhatsApp logic.
- Lead listing and filtering by follow-up status.
- Follow-up action page.
- Stage-based workflow.
- Successful enrollment flow.
- Admission form.
- Invoice generation and storage.
- Wallet balance checks before paid message sends.
- Wallet transaction history.
- Dashboard metrics.

### MVP Should-Have

- Duplicate phone number detection.
- WhatsApp click-to-chat.
- Call button.
- Lead history timeline.
- Basic reports.
- Reminder notifications.

### Post-MVP

- Custom greeting templates.
- SMS/WhatsApp provider configuration per gym or globally.
- Auto invoice sharing.
- Membership renewal reminders.
- Counselor performance reports.
- Advanced analytics.

## 19. Product Validation Checklist

Product team should confirm the following before engineering implementation.

### Lead Management

- Is Phone Number mandatory and unique per gym?
- Can the same phone number exist across different gyms?
- Should duplicate detection block saving or only warn the user?
- Are Lead Name and Follow-up Date always mandatory?
- Should Email ID remain optional?

### Follow-Up Workflow

- Are the proposed lead stages final?
- Which stages require next follow-up date and time?
- Which stages should permanently close the lead?
- Can a closed or disqualified lead be reopened?
- Should overdue status be calculated in real time or updated by scheduled job?

### Messaging

- Which SMS provider will be used?
- Which WhatsApp provider will be used?
- Are WhatsApp messages template-based and pre-approved?
- What are the SMS and WhatsApp charges?
- Should failed message sends still create wallet transactions?
- Should the lead be saved if greeting message sending fails?

### Wallet

- Who can recharge wallet?
- Is wallet per gym, per branch, or per partner?
- Should wallet support refunds or adjustments?
- What happens if one channel succeeds and the other fails when Both is selected?

### Admission And Invoice

- What membership types and packages are supported?
- Is discount a flat amount, percentage, or both?
- Are partial payments allowed?
- Is tax/GST required?
- What invoice number format should be used?
- Should invoice be editable after generation?

### Roles And Permissions

- Which user roles exist?
- Can counselors see all leads or only assigned leads?
- Who can delete leads?
- Who can view reports?
- Who can recharge wallet?

### Branch And Gym Structure

- Does one gym have multiple branches?
- Are leads branch-specific?
- Are wallet and reports branch-specific or gym-wide?
- Should dashboard metrics show selected branch or all branches?

## 20. Engineering Notes For Future Implementation

Existing Project Genie already includes:

- React client app.
- Express API server.
- MongoDB models and Mongoose setup.
- Authentication routes.
- Wallet, expense, notification, message, remittance, and session modules.

Expected new backend areas:

- Lead model
- Lead follow-up history model
- Admission/member model
- Invoice model
- Message template model
- Provider delivery log model

Expected new frontend areas:

- Lead Master page
- Add Lead form
- Manage Lead views
- Follow-up Action page
- Admission Form page
- Invoice view/download page
- Lead and admission reports
- Dashboard metric updates

## 21. Open Decisions

These decisions should be resolved before production development starts:

- Final name: Lead, Enquiry, Prospect, or Customer?
- Final stage list and stage transition rules.
- SMS and WhatsApp provider selection.
- Wallet pricing per SMS and WhatsApp message.
- Invoice format and tax requirements.
- Branch-level versus gym-level wallet and reporting.
- User roles and permissions.
- Required production deployment environment variables.
