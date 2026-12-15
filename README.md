# OrdinaDeck

**OrdinaDeck** is an AI-powered freelance business workspace that brings orders, quotes, client portals, tasks, time tracking, income, retainers, expenses, subscriptions, tax & payout analytics, and Telegram/WhatsApp automation into a single offline-first web app.

Whether you work on Fiverr, Upwork, Freelancer.com, PeoplePerHour, or with direct clients, OrdinaDeck lets you manage your entire freelance business from the web app, by voice, or directly from Telegram & WhatsApp.

---

## Table of Contents

1. [Who OrdinaDeck Is For](#who-ordinadeck-is-for)
2. [Key Highlights](#key-highlights)
3. [Complete User Guide](#complete-user-guide)
   - [Dashboard, Forecast & Bank Take-Home](#1-dashboard-forecast--bank-take-home)
   - [AI Assistant & Voice Commands](#2-ai-assistant--voice-commands)
   - [Orders, Overdue Tracking, Time Billing & Client Portal](#3-orders-overdue-tracking-time-billing--client-portal)
   - [Quotes & Client Acceptance Portal](#4-quotes--client-acceptance-portal)
   - [Clients CRM](#5-clients-crm)
   - [Tasks & Time Tracking](#6-tasks--time-tracking)
   - [Calendar](#7-calendar)
   - [Notes](#8-notes)
   - [Income & Recurring Auto-Retainers](#9-income--recurring-auto-retainers)
   - [Expenses & AI Receipt Scanner](#10-expenses--ai-receipt-scanner)
   - [Subscriptions](#11-subscriptions)
   - [Insights, Client Analytics, Tax PDF & Weekly Digest](#12-insights-client-analytics-tax-pdf--weekly-digest)
   - [Command Palette, Shortcuts & Undo](#13-command-palette-shortcuts--undo)
   - [Telegram Bot Integration (`@OrdinaDeck_bot`)](#14-telegram-bot-integration-ordinadeck_bot)
   - [WhatsApp & Email Notifications](#15-whatsapp--email-notifications)
   - [Settings, Security & Logged-in Devices](#16-settings-security--logged-in-devices)
4. [Offline-First Sync & Privacy](#offline-first-sync--privacy)
5. [Tech Stack & Project Structure](#tech-stack--project-structure)
6. [Setup & Deployment Guide](#setup--deployment-guide)

---

## Who OrdinaDeck Is For

OrdinaDeck is built for solo freelancers, agencies, and independent consultants who want:
- One place to track client orders, platform fees, withdrawal fees, FX spreads, and exact **local bank take-home payouts** (e.g., USD → PKR).
- Shareable client portals for **invoices/orders** and **1-click quote acceptance** that auto-creates active orders.
- Fast natural-language and voice logging (supporting **English, Urdu, Roman Urdu, and Hinglish**).
- Multi-currency totals with live FX rates, per-payment tax reserve tracking, and annual Tax Summary PDFs.
- Remote business control and automated reminders via **Telegram** and **WhatsApp**.
- Full data ownership with offline IndexedDB caching, Supabase Row Level Security (RLS), and one-click CSV/JSON exports.

---

## Key Highlights

- **15+ Integrated Modules:** Dashboard, AI Assistant, Orders, Quotes, Clients, Tasks, Calendar, Notes, Income, Expenses, Subscriptions, Insights, Settings, Help, and Command Palette.
- **True Bank Take-Home Calculator:** Factors in marketplace commissions, withdrawal %/fixed fees, and bank FX spread to show exact local-currency payouts per order in **Recent orders** and **Orders**.
- **Quote Portal with 1-Click Client Acceptance:** Share a quote link (`/share?qt=...`); when your client clicks **Accept & Start Order**, OrdinaDeck creates an active order and notifies you in real time.
- **AI Receipt Scanner & Smart Follow-Ups:** Upload a receipt photo to auto-extract amount, date, category, and method via Gemini Vision, or generate polite/firm payment follow-up drafts.
- **Recurring Auto-Retainers:** Automatically creates due retainer orders & invoices across missed periods with database-level duplicate protection.
- **Two-Way Telegram Bot (`@OrdinaDeck_bot`) & WhatsApp Agent:** Log records, query live business numbers, and receive due-task, renewal, and Monday weekly digests.
- **PWA & Offline-First:** Works offline via IndexedDB (`Dexie`) and automatically syncs when reconnected.

---

## Complete User Guide

### 1. Dashboard, Forecast & Bank Take-Home
Your daily command center at `/`:
- **Weekly Summary Card:** Dismissible weekly snapshot showing last 7 days' revenue, expenses, profit, tracked hours, and overdue count with 1-click **AI summary** and **WhatsApp** buttons.
- **Onboarding Checklist:** Guided setup checklist for new users (profile, first order, goal, Telegram).
- **KPI Overview & Profit Forecast:** Live net earnings, expenses, profit, outstanding payments, plus a **Month-End Profit Forecast** chart against your monthly revenue target.
- **Recent Orders with Local Payout:** Shows **Deductions & Net** (Gross, Platform Fee, Net) and **Local Payout** (final bank take-home in your base currency after withdrawal fees and FX spread).
- **Customizable Widgets:** Click **Customize widgets** to drag/reorder or hide dashboard sections.

### 2. AI Assistant & Voice Commands
Available at `/assistant` (and via voice microphone):
- **Natural-Language Logging:** Type or speak commands like *"Received $500 from Upwork for website development, renewed Figma for $15, and remind me to submit the project tomorrow"*. OrdinaDeck parses multiple actions in one message.
- **Human-in-the-Loop Confirmation:** Proposed records are shown as review cards—nothing is saved until you confirm.
- **Multilingual Voice Recognition:** Supports **English, Urdu (اردو), Roman Urdu, and Hinglish** (configurable in Settings → Preferences).
- **Live Business Queries:** Ask *"How is my business this month?"* or *"What are my active orders?"* and the app computes real totals from your stored records.

### 3. Orders, Overdue Tracking, Time Billing & Client Portal
Available at `/orders`:
- **Marketplace Fee & Bank Take-Home:** Automatically computes platform fees, net payout, and estimated local bank take-home (`≈ PKR ... bank`), plus an **Est. bank take-home** summary card.
- **Overdue Invoices & Overdue Delivery Tabs:** Separate tabs and dismissible daily warning banners for unpaid overdue invoices (`Overdue Invoices`) and past-due incomplete orders (`Overdue Delivery`), synced with the Topbar Notifications Bell.
- **Time Tracking → Direct Billing:** Bill tracked task/order hours at your hourly rate straight into an order or invoice.
- **AI Follow-Up Drafts:** Generate friendly, firm, or final payment reminder drafts on unpaid/overdue orders.
- **Partial Payments, Invoice PDF & Client Portal:** Track milestones/partial payments, export branded PDFs, and share read-only `/share` portal links showing order progress, payment balance, and files.

### 4. Quotes & Client Acceptance Portal
Available at `/quotes`:
- Draft client proposals with scope, amount, currency, fee %, and validity date.
- **Shareable Quote Portal Link:** Every quote gets a unique `shareToken` link (`/share?qt=...`). Copy it directly from the table, preview modal, or creation toast, or send it via **WhatsApp**.
- **Client 1-Click Accept & Auto-Order:** When the client clicks **Accept & Start Order** on the shared page, the quote is marked `converted`, an **Active Order** is created automatically (via `accept_shared_quote` RPC in cloud mode or local storage fallback), and you receive an instant sound/toast/browser/Bell notification.

### 5. Clients CRM
Available at `/clients`:
- Store client names, emails, phone/WhatsApp numbers, company, marketplace, and notes.
- View each client's linked orders, total billed value, and open one-click WhatsApp chats.

### 6. Tasks & Time Tracking
Available at `/tasks`:
- Organize work and personal tasks with priority (`low`, `medium`, `high`), due dates, reminders, categories, and event types.
- **Time Tracking & Effective Hourly Rate:** Start/stop live timers (visible in the Topbar) to calculate your true effective hourly rate in Insights and bill hours directly.

### 7. Calendar
Available at `/calendar`:
- Unified schedule view showing order due dates, task deadlines, and upcoming subscription renewals on an interactive monthly/daily calendar.

### 8. Notes
Available at `/notes`:
- Capture client briefs, meeting notes, and project checklists with category filtering, search, and file attachments.

### 9. Income & Recurring Auto-Retainers
Available at `/income`:
- Log incoming payments with amount, currency, payer/source, marketplace, category, and payment date.
- **Recurring Auto-Retainers:** Enable `autoCreateOrder` on active retainers to automatically generate due orders & invoices (including missed-period catch-up) with database-level idempotency (`orders_retainer_due_uidx`).

### 10. Expenses & AI Receipt Scanner
Available at `/expenses`:
- Record business expenses by category, payment method, date, and recurring flag.
- **AI Receipt Scanner:** Upload a receipt photo (automatically resized/compressed client-side) to auto-fill amount, currency, category, date, and payment method via Gemini Vision, plus an offline regex parser fallback (`parseReceipt`).

### 11. Subscriptions
Available at `/subscriptions`:
- Track recurring tools (Figma, Adobe, Hosting, AI tools) with billing cycles (`weekly`, `monthly`, `quarterly`, `yearly`), next billing date, and active/cancelled status.
- Triggers renewal alerts 3 days before billing.

### 12. Insights, Client Analytics, Tax PDF & Weekly Digest
Available at `/insights`:
- **Revenue, Profit & Marketplace AOV:** Deep breakdown of revenue, expenses, net profit, platform fee impact, and average order value per marketplace.
- **Client Insights:** Top clients, repeat-client rate, top-client concentration (`topShare`), and dormant repeat-client alerts (60+ days inactive).
- **Tax Reserve & Annual Tax PDF:** View per-payment/profit tax set-asides and print a clean annual **Tax Summary PDF**.
- **Weekly Digest:** Generate an AI weekly summary or send it on WhatsApp/Email.

### 13. Command Palette, Shortcuts & Undo
- Press `⌘K` (Mac), `Ctrl+K` (Windows/Linux), or `/` anywhere to open the Command Palette, jump between pages, or search records.
- **Undo Delete Toast:** Deleting records shows an **Undo** toast to restore accidental deletions immediately.

### 14. Telegram Bot Integration (`@OrdinaDeck_bot`)
Control OrdinaDeck and receive alerts directly on Telegram:
1. Open Telegram and search **`@OrdinaDeck_bot`** (or click **Open @OrdinaDeck_bot** in **Settings → Telegram & Alerts**).
2. Tap **Start** (or send `/start`) to receive **Your Telegram Chat ID**.
3. Paste that ID into **Settings → Telegram & Alerts → Telegram Chat ID** and keep **Active** checked.

### 15. WhatsApp & Email Notifications
- **Instant `wa.me` & WhatsApp Agent:** Send order/invoice/quote links to clients via `wa.me`, or connect your personal WhatsApp AI Agent for scheduled reminders and Monday weekly summaries.
- **Email Notifications (EmailJS / Resend):** Configurable task, renewal, and Monday weekly digest emails with automatic retry backoff (`digestRetry.ts`).

### 16. Settings, Security & Logged-in Devices
Available at `/settings`:
- **Profile & Avatar:** Edit display name and upload/crop your profile avatar.
- **Password & Security (2-Step Verification):** Verify current password before updating, with strength meter and remote sign-out for other devices.
- **Logged-in Devices & Location:** View active sessions and revoke any device remotely.
- **Currency & Bank Take-Home Deductions:** Configure base currency, live FX rates, withdrawal fee %, fixed payout fee, and FX spread %.
- **Data Export & Restore:** Export CSVs, download a full JSON backup, or restore from JSON.

---

## Offline-First Sync & Privacy

- **Local Mode:** Works immediately without an account—all data stays in your browser's IndexedDB.
- **Cloud Mode (Supabase):** Records are cached locally for instant speed and offline resilience, then synced automatically when online.
- **Row Level Security (RLS):** Every table enforces strict `user_id = auth.uid()` policies. Shared quote portals use scoped `SECURITY DEFINER` RPCs (`get_shared_quote`, `accept_shared_quote`) so unauthenticated clients only see/accept the specific shared quote.
- **Server-Side AI Keys:** `GEMINI_API_KEY` stays strictly in Supabase Secrets / server environment and never reaches the browser.

---

## Tech Stack & Project Structure

- **Frontend:** React 18, TypeScript, Vite 5.4, Tailwind CSS, Radix UI, Framer Motion, Recharts, Lucide Icons, Sonner
- **Offline Storage:** Dexie (IndexedDB) + `vite-plugin-pwa`
- **Backend & Auth:** Supabase (PostgreSQL, Auth, Storage, Realtime, Edge Functions)
- **AI Engine:** Google Gemini API (`ai-command`, `telegram-webhook`, `whatsapp-webhook`)

```text
OrdinaDeck/
├── src/
│   ├── ai/                  # AI client, receipt scanner, follow-up drafter, query engine
│   ├── auth/                # AuthProvider (with VITE_SITE_URL redirect) & session listener
│   ├── components/          # Layout (AppShell, Topbar, CommandPalette), Dashboard WeeklySummary, charts, forms, orders
│   ├── lib/                 # Currency & bank take-home, digest, digestRetry, retainerCatchUp, shareLink, taxReport, undo, WhatsApp, voice
│   ├── pages/               # Dashboard, Orders, Quotes, Clients, Tasks, Calendar, Notes, Income, Expenses, Subscriptions, Insights, Settings, Help, SharedView
│   └── store/               # Offline-first store, Dexie DB, Supabase remote sync, syncErrors
├── supabase/
│   ├── migrations/          # SQL schema, RLS policies, retainers, quote portal RPCs
│   └── functions/           # ai-command, telegram-webhook, whatsapp-reminders, whatsapp-webhook, process-scheduled-reminders, device-session, etc.
├── tests/                   # Node/tsx test suite (42 tests across AI, sync, retainers, digest retry, receipts, currency)
├── server/dev.mjs           # Local AI dev proxy
└── wrangler.jsonc / vercel.json
```

---

## Setup & Deployment Guide

### 1. Install & Run Locally
```bash
npm install
cp .env.example .env.local
```
Fill `.env.local`:
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
# Live site URL for signup verification & password reset links:
VITE_SITE_URL=https://your-live-domain.com

GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-2.5-flash-lite
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=your-anon-key
```
Start the frontend and local AI server in two terminals:
```bash
npm run dev
npm run dev:ai
```

### 2. Apply Supabase Database Migrations
Run all SQL files in `supabase/migrations/` in order (via `supabase db push` or the Supabase SQL Editor):
1. `20261201000000_init.sql`
2. `20261203000000_task_event_type.sql`
3. `20261204000000_workspace_extras.sql`
4. `20261205000000_milestones_quotes_goals_attachments.sql`
5. `20261206000000_whatsapp_integration.sql`
6. `20261207000000_callmebot_and_telegram.sql`
7. `20261208000000_user_sessions.sql`
8. `20261209000000_whatsapp_ai_agent.sql`
9. `20261210000000_remove_callmebot.sql`
10. `20261211000000_profile_avatar.sql`
11. `20261212000000_resend_email_preferences.sql`
12. `20261213000000_retainer_auto_order.sql`
13. `20261215000000_quote_portal_accept.sql`

> **Auth Redirect URLs:** In **Supabase Dashboard → Authentication → URL Configuration**, set **Site URL** to your live domain (`https://your-live-domain.com`) and add `https://your-live-domain.com/**` under **Redirect URLs** so signup verification emails never fall back to `localhost`.

### 3. Configure Supabase Secrets & Deploy Edge Functions
```bash
supabase secrets set \
  GEMINI_API_KEY="your-gemini-api-key" \
  GEMINI_MODEL="gemini-2.5-flash-lite" \
  TELEGRAM_BOT_TOKEN="your-telegram-bot-token" \
  SERVICE_ROLE_KEY="your-supabase-service-role-key" \
  CRON_SECRET="your-cron-secret"
```
Deploy the Edge Functions:
```bash
supabase functions deploy ai-command
supabase functions deploy device-session
supabase functions deploy telegram-webhook --no-verify-jwt
supabase functions deploy whatsapp-reminders --no-verify-jwt
supabase functions deploy whatsapp-webhook --no-verify-jwt
supabase functions deploy process-scheduled-reminders --no-verify-jwt
```
Set your Telegram webhook URL (once):
```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-webhook"
```

### 4. Test, Build & Deploy Frontend
```bash
npm test
npm run build
```
Deploy `dist/` to **Vercel** (`vercel.json`) or **Cloudflare Workers** (`wrangler.jsonc`) with `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_SITE_URL` configured in your hosting environment. Production builds automatically route AI requests to `${VITE_SUPABASE_URL}/functions/v1/ai-command`.
