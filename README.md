# OrdinaDeck

**OrdinaDeck** is an AI-powered freelancer business management SaaS platform built with React, TypeScript, Vite, Tailwind CSS, and Supabase. It brings together client orders, quotes, CRM, tasks, calendar, rich-text notes, income, retainers, expenses, subscriptions, time tracking, invoicing, and natural-language AI commands in one offline-capable workspace.

---

## What You Can Do in OrdinaDeck

### 1. Dashboard (`/`)
- **Daily Overview & Quick Actions**: Personalized greeting, live workspace summary (active orders, overdue tasks, outstanding balance), and one-click shortcuts for **New order**, **Add income**, and **New task**.
- **Inline AI & Voice Bar**: Type or speak multi-part updates directly from the dashboard (e.g., *"Received $500 from Upwork, renewed Figma for $15, remind me to submit the project tomorrow"*) and send them straight to the AI Command Center.
- **Financial Overview (`Week`, `Month`, `Quarter`, `Year`)**:
  - Tracks **Total earnings**, **Total expenses**, **Net profit** (with percentage change vs. the previous equal period), **Outstanding payments** (automatically deducting recorded partial/milestone payments), and **Monthly subscriptions**.
  - **Tax Set-Aside Estimator**: When an estimated tax rate is set in Settings, displays **Estimated tax set-aside** and **After-tax profit**.
  - **Multi-Currency Conversion**: Converts foreign-currency records into your base currency using your configured exchange rates.
- **Monthly Goals & Daily Pace**: Live progress bars for **Monthly revenue goal** and **Monthly billable hours goal**, showing the exact daily target needed for the remaining days of the month.
- **Charts & Operational Digests**:
  - *Income vs. Expenses* bar chart, *Earnings by Platform* breakdown, and *6-Month Profit Trend* line chart.
  - *Recent Transactions*, *Recent Orders*, *Upcoming Tasks*, *Overdue Tasks*, *Recent Notes*, and *Upcoming Renewals (14 days)*.

### 2. Orders (`/orders`)
- **Full Order Lifecycle**: Track orders across `pending`, `active`, `completed`, and `cancelled` delivery states and `unpaid`, `partial`, and `paid` payment states.
- **Live Marketplace Fee Calculator**: Automatically computes platform fees and net earnings from your marketplace presets (Fiverr, Upwork, Freelancer.com, PeoplePerHour, Direct, or custom presets), with per-order override support.
- **Automatic Income Sync**: Marking an order **paid** automatically creates (and keeps synced) a linked Income transaction for its net amount, respecting database foreign-key integrity.
- **Partial Payments & Milestones**: Record deposits and milestone payments (e.g., *50% Deposit*) inside any order's detail drawer, with optional automatic Income logging and exact remaining-balance calculation.
- **Time Tracking & Effective Hourly Rate**: Start/stop a live stopwatch or log manual minutes on any order to see total time tracked and your **effective hourly rate** (`net ÷ hours`).
- **Invoice PDF Generator**: Generate a clean, printable/PDF invoice directly from any order with customizable invoice number, client profile details, and optional platform-fee deduction toggle.
- **Brief & Deliverable Attachments**: Upload, preview/download, and remove files attached to an order via Supabase Storage (or local storage in Local mode).

### 3. Quotes & Proposals (`/quotes`)
- **Proposal Drafting**: Create client quotes with title, client name, marketplace, scope of work, gross amount, currency, estimated fee %, validity date, and status (`draft`, `sent`, `accepted`, `declined`, `converted`).
- **PDF Quote Export**: Preview and print/save any proposal as a formatted PDF.
- **1-Click Convert to Order**: Convert any quote into an active Order with one click, carrying over scope, pricing, client, and marketplace settings.

### 4. Clients Directory (`/clients`)
- **Automatic CRM Aggregation**: Automatically groups all orders and income entries by client, showing total orders, active projects, total net revenue, exact outstanding balance (with partial payments deducted), and last activity date.
- **Client Profiles**: Click any client to store and sync their **Company**, **Email**, and **Client Notes**, and inspect their full order history.

### 5. Tasks (`/tasks`)
- **Quick Add & Full Task Form**: Capture tasks with title, work/personal type, priority (`low`, `medium`, `high`), category, event type, due date, and datetime reminder.
- **List & Kanban Board Views**: Switch between a filterable list view (`All`, `Today`, `Upcoming`, `Overdue`, `Completed`) and a drag-and-drop 3-column Kanban board (`To do`, `In progress`, `Done`).
- **Live Task Timer**: Start/stop a timer directly on any open task and view total tracked duration on the task card.
- **Reminders**: In-app and optional browser desktop notifications for scheduled task reminders.

### 6. Calendar (`/calendar`)
- **Unified Schedule**: Automatically displays Task due dates, active Order deadlines, and active Subscription renewal dates in a monthly grid.
- **Event Type Filters & Day Agenda**: Filter by event type, click any day to inspect scheduled items, toggle task completion inline, or add new calendar events directly to a selected date.

### 7. Notes (`/notes`)
- **Rich-Text Workspace**: Split-pane note list and distraction-free editor supporting Bold, Italic, Underline, Headings, Bulleted/Numbered Lists, Blockquotes, Links, and formatting cleanup.
- **Organization & Auto-Save**: Pin important notes, categorize (`General`, `Ideas`, `Clients`, `Admin`, or custom), search full text, and auto-save changes.
- **Note Attachments**: Attach reference files or documents directly to any note.

### 8. Income (`/income`) & Recurring Retainers
- **Income Ledger**: Record client payments, filter by category/marketplace/date range, and view monthly bar charts and marketplace breakdowns. Order-linked income entries are protected so they stay in sync with their source order.
- **Recurring Retainers**: Set up weekly, monthly, quarterly, or yearly client retainers, monitor your **Monthly Retainer Run Rate**, pause/resume retainers, and click **Record payment** to log an income entry and advance the next billing date in one click.

### 9. Expenses (`/expenses`)
- **Expense Tracking**: Log one-time or recurring business expenses (`weekly`, `monthly`, `quarterly`, `yearly`) by category and payment method, with monthly trend and category breakdown charts.
- **Receipt Attachments**: Attach receipt images or PDFs directly inside any expense record.

### 10. Subscriptions (`/subscriptions`)
- **Recurring Tool Tracker**: Track software and service subscriptions with billing cycle, next billing date, reminder window, and **Monthly / Annual Run Rate**.
- **Upcoming Renewals & 1-Click Renew**: Highlight subscriptions renewing within 30 days (including overdue renewals), mark renewed in one click (advances the next billing date and logs an expense), or cancel/reactivate anytime.

### 11. AI Assistant (`/assistant`) & Voice Commands
- **Natural-Language Command Center**: Type or speak commands in **English**, **Urdu**, **Roman Urdu**, or **Hinglish** to create orders, income, expenses, subscriptions, tasks, notes, or update existing orders—plus ask financial questions (e.g., *"How much profit did I make this week?"*).
- **Human-in-the-Loop Review Cards**: The AI never saves anything automatically. Every proposed action renders as an editable **Proposal Card** with validation and ambiguity checks; confirm individually or **Confirm all valid** at once.
- **Voice Input**: Live browser speech recognition with transcript review/editing before sending.
- **1-Click Weekly Business Digest**: Generate a structured 7-day summary covering revenue, expenses, profit, billable hours, top-earning client, overdue tasks, and upcoming renewals with prioritized next actions.

### 12. Insights (`/insights`)
- **Flexible Reporting**: Analyze performance across `This month`, `30 days`, `Quarter`, `Year`, `12 months`, or a `Custom` date range (up to 10 years), compared against the previous equal-length period.
- **Deep Metrics**: Income, expenses, net profit, platform fees paid, highest-earning platform, monthly income growth, **Effective Hourly Rate**, **Estimated Tax Set-Aside & After-Tax Profit**, and subscription spend.
- **Charts, Tables & CSV Exports**: Monthly comparison charts, category/marketplace bar lists, detailed Marketplace & Monthly summary tables, **Weekly Digest** launcher, and UTF-8 BOM CSV exports (monthly, marketplaces, and transactions).

### 13. Global Command Palette (`⌘K` / `/`) & Topbar
- **Keyboard-First Launcher**: Press `⌘K` (or `Ctrl+K` or `/`) from anywhere to search orders, tasks, notes, and subscriptions, jump to any page, trigger quick-create forms, or toggle Dark/Light mode.
- **Live Timer Indicator**: Shows any running task/order timer in the top bar with one-click stop & save.
- **Notifications & Sync Status**: Live connection/sync indicator, base currency badge, and dropdown alerts for overdue tasks and upcoming subscription renewals.

### 14. Settings (`/settings`) & Help (`/help`)
- **Workspace & Account**: Update display name, change password, or sign out (preserving unsynced offline changes).
- **Preferences**: Base currency (`USD`, `EUR`, `GBP`, `PKR`, `INR`, `AED`, `CAD`, `AUD`), **Multi-Currency Conversion** toggle with customizable exchange rates, **Monthly Revenue & Hours Goals**, **Estimated Tax Rate (%)**, Light/Dark theme, Voice recognition language, and Marketplace fee presets.
- **Data Export & Backups**: Export Orders, Income, Expenses, Subscriptions, Tasks, or Notes individually as CSV, or download a full JSON workspace backup.
- **Help & Support (`/help`)**: One-click AI command examples, FAQ, troubleshooting guide, and copyable diagnostics.

---

## Operating Modes

- **Local Mode** (no Supabase keys configured): No sign-in required; all data is stored locally in the browser (`localStorage`), with optional sample data loader for testing.
- **Cloud Mode** (Supabase configured): Email/password authentication with password recovery, Postgres database protected by Row Level Security (RLS), private Supabase Storage for attachments, IndexedDB offline caching + sync queue, and server-side AI command edge function.

---

## Setup & Deployment

### 1. Environment Variables
```bash
cp .env.example .env.local
```
Fill in `.env.local`:
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (from Supabase Project Settings → API).
- `GEMINI_API_KEY`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` for the AI command server/function.
- **Never** expose `service_role` keys or `GEMINI_API_KEY` in any `VITE_` client variable.

### 2. Supabase Database & Storage Migrations
Apply all migrations in `supabase/migrations/` in order using the Supabase CLI (`supabase link --project-ref <ref>` then `supabase db push`) or by running them in the Supabase SQL Editor:
1. `20261201000000_init.sql` — Core tables (`profiles`, `user_preferences`, `marketplace_settings`, `clients`, `categories`, `income_transactions`, `expense_transactions`, `orders`, `subscriptions`, `tasks`, `notes`, `notifications`, `ai_conversations`, `ai_messages`), RLS policies, triggers, and `orders_income_fk`.
2. `20261203000000_task_event_type.sql` — `event_type` column on `tasks`.
3. `20261204000000_workspace_extras.sql` — `client_profiles`, `time_logs`, `retainers`, and tax/currency columns on `user_preferences`.
4. `20261205000000_milestones_quotes_goals_attachments.sql` — `order_payments`, `quotes`, `attachments`, goal columns on `user_preferences`, and the private `attachments` Storage bucket + RLS policies.

In **Authentication → Providers**, keep Email enabled, set your Site URL, and add `http://localhost:5173` as a redirect URL for local development.

### 3. Run Locally
```bash
npm install
npm run dev:ai   # Optional: local AI command server
npm run dev      # Start Vite dev server
```

### 4. Deploy AI Edge Function (Production)
```bash
supabase secrets set GEMINI_API_KEY=... ALLOWED_ORIGIN=https://your-app.example
supabase functions deploy ai-command
```
Set `VITE_AI_ENDPOINT=https://<ref>.supabase.co/functions/v1/ai-command` when building the frontend.

---

## Offline & Sync Architecture

- **Precached App Shell (PWA)**: Static assets are precached by the Vite PWA service worker (`npm run build && npm run preview` to test offline installability locally).
- **IndexedDB Cache & Dependency-Safe Queue**: Cloud records are cached per user in IndexedDB. Offline edits are queued locally and synced sequentially on reconnect—automatically ordering parent `income` inserts before dependent `orders` inserts/updates so `orders_income_fk` is always satisfied.
- **Conflict Resolution**: If a record is modified both offline and in the cloud, OrdinaDeck surfaces both versions so you can choose **Keep device version** or **Use cloud version**.

---

## Testing

```bash
npm test      # Unit & integration tests (DB roundtrip runs if local Postgres is available)
npm run build # TypeScript check (tsc -b) + production Vite bundle
npm run test:db # Supabase RLS test suite
```
