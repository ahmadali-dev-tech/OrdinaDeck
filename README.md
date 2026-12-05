# OrdinaDeck

**OrdinaDeck** is an AI-powered freelance business workspace that brings orders, quotes, clients, tasks, time tracking, income, expenses, subscriptions, analytics, and two-way Telegram/WhatsApp automation into a single offline-first web app.

Whether you work on Fiverr, Upwork, Freelancer.com, PeoplePerHour, or with direct clients, OrdinaDeck lets you manage your entire freelance business from the web app, by voice, or directly from Telegram.

---

## Table of Contents

1. [Who OrdinaDeck Is For](#who-ordinadeck-is-for)
2. [Key Highlights](#key-highlights)
3. [Complete User Guide](#complete-user-guide)
   - [Dashboard](#1-dashboard)
   - [AI Assistant & Voice Commands](#2-ai-assistant--voice-commands)
   - [Orders, Milestones & Invoice PDF](#3-orders-milestones--invoice-pdf)
   - [Quotes & Proposals](#4-quotes--proposals)
   - [Clients CRM](#5-clients-crm)
   - [Tasks & Time Tracking](#6-tasks--time-tracking)
   - [Calendar](#7-calendar)
   - [Notes](#8-notes)
   - [Income & Recurring Retainers](#9-income--recurring-retainers)
   - [Expenses & Receipts](#10-expenses--receipts)
   - [Subscriptions](#11-subscriptions)
   - [Insights & Weekly Digest](#12-insights--weekly-digest)
   - [Command Palette](#13-command-palette-k--ctrlk)
   - [Telegram Bot Integration (`@OrdinaDeck_bot`)](#14-telegram-bot-integration-ordinadeck_bot)
   - [WhatsApp Integration](#15-whatsapp-integration)
   - [Settings, Security & Logged-in Devices](#16-settings-security--logged-in-devices)
4. [Offline-First Sync & Privacy](#offline-first-sync--privacy)
5. [Tech Stack & Project Structure](#tech-stack--project-structure)
6. [Setup & Deployment Guide](#setup--deployment-guide)

---

## Who OrdinaDeck Is For

OrdinaDeck is built for solo freelancers, agencies, and independent consultants who want:
- One place to track client orders, platform fees, net payouts, invoices, and retainers.
- Fast natural-language and voice logging (supporting **English, Urdu, Roman Urdu, and Hinglish**).
- Multi-currency totals with customizable exchange rates and tax set-aside estimates.
- Remote business control and automated reminders via **Telegram** without opening the browser.
- Full data ownership with offline IndexedDB caching, Supabase Row Level Security (RLS), and one-click CSV/JSON exports.

---

## Key Highlights

- **15+ Integrated Modules:** Dashboard, AI Assistant, Orders, Quotes, Clients, Tasks, Calendar, Notes, Income, Expenses, Subscriptions, Insights, Settings, Help, and Command Palette.
- **Two-Way Telegram Bot (`@OrdinaDeck_bot`):** Log income/expenses/orders/tasks, ask live questions about your monthly numbers, and receive daily due-task & renewal alerts.
- **Multi-Currency & Fee Calculator:** Auto-calculates marketplace commissions (Fiverr, Upwork, Direct, etc.) and converts foreign currencies into your base currency.
- **Account & Device Security:** 2-step password verification, live strength meter, active device & location tracking, per-device remote logout, and instant Telegram alerts on new-device logins.
- **Audio Reminders & Mobile UX:** Built-in notification chime tones (`Tone 1` / `Tone 2`), shareable client invoice links (`/share`), live FX rate sync, JSON backup restore, and a mobile bottom navigation bar.
- **PWA & Offline-First:** Works offline via IndexedDB (`Dexie`) and automatically syncs when reconnected.

---

## Complete User Guide

### 1. Dashboard
Your daily command center at `/`:
- **KPI Overview:** Live net earnings, expenses, profit, outstanding payments, active orders, and open tasks converted into your base currency.
- **Monthly Revenue & Hours Goals:** Visual progress bars and daily pace tracking based on targets configured in Settings.
- **Tax Set-Aside Estimator:** Automatically calculates estimated tax reserve from your net profit using your configured tax rate.
- **Visual Charts:** Interactive revenue vs. expense trends powered by Recharts.

### 2. AI Assistant & Voice Commands
Available at `/assistant` (and via voice microphone):
- **Natural-Language Logging:** Type or speak commands like *"Received $500 from Upwork for website development, renewed Figma for $15, and remind me to submit the project tomorrow"*. OrdinaDeck parses multiple actions in one message.
- **Human-in-the-Loop Confirmation:** Proposed records are shown as review cards—nothing is saved until you confirm.
- **Multilingual Voice Recognition:** Supports **English, Urdu (اردو), Roman Urdu, and Hinglish** (configurable in Settings → Preferences).
- **Live Business Queries:** Ask *"How is my business this month?"* or *"What are my active orders?"* and the app computes real totals from your stored records.

### 3. Orders, Milestones & Invoice PDF
Available at `/orders`:
- **Marketplace Fee Calculator:** Select a platform (e.g., Fiverr, Upwork, Direct) and enter the gross amount—OrdinaDeck automatically computes platform fees and your net payout.
- **Partial Payments & Milestones:** Split large projects into milestones, track paid vs. remaining balance, and update delivery/payment statuses (`pending`, `active`, `completed`, `cancelled` / `unpaid`, `partial`, `paid`).
- **Invoice PDF & Shareable Client Links:** Open any order's invoice modal to print/save a branded PDF or click **Copy share link** to share a read-only `/share` invoice URL with clients.
- **File & Receipt Attachments:** Attach briefs, contracts, or deliverables directly to orders (stored in Supabase Storage `attachments` bucket when cloud sync is enabled).
- **Instant WhatsApp Update:** Send a pre-filled order status message to the client via `wa.me`.

### 4. Quotes & Proposals
Available at `/quotes`:
- Draft client proposals with scope, line items/amount, currency, and expiry/follow-up dates.
- Track quote status (`draft`, `sent`, `accepted`, `declined`).
- **1-Click Convert to Order:** Turn an accepted quote directly into an active Order without re-typing client details.

### 5. Clients CRM
Available at `/clients`:
- Store client names, emails, phone/WhatsApp numbers, company, marketplace, and notes.
- View each client's linked orders, total billed value, and open one-click WhatsApp chats.

### 6. Tasks & Time Tracking
Available at `/tasks`:
- Organize work and personal tasks with priority (`low`, `medium`, `high`), due dates, reminders, categories, and event types.
- **Time Tracking & Effective Hourly Rate:** Log hours spent on tasks/projects to calculate your true effective hourly rate in Insights.
- Attach files and filter by open, overdue, or completed tasks.

### 7. Calendar
Available at `/calendar`:
- Unified schedule view showing order due dates, task deadlines, and upcoming subscription renewals on an interactive monthly/daily calendar.

### 8. Notes
Available at `/notes`:
- Capture client briefs, meeting notes, and project checklists with category filtering, search, and file attachments.

### 9. Income & Recurring Retainers
Available at `/income`:
- Log incoming payments with amount, currency, payer/source, marketplace, category, and payment date.
- **Order Linking:** Completed/paid orders link cleanly to income transactions (`orders_income_fk`) without duplicating revenue.
- **Recurring Retainers:** Manage monthly client retainers and generate recurring income entries quickly.

### 10. Expenses & Receipts
Available at `/expenses`:
- Record business expenses by category (Software, Hardware, Marketing, etc.), payment method, date, and recurring flag.
- Upload receipt images/PDFs as attachments for tax time.

### 11. Subscriptions
Available at `/subscriptions`:
- Track recurring tools (Figma, Adobe, Hosting, AI tools) with billing cycles (`weekly`, `monthly`, `quarterly`, `yearly`), next billing date, and active/cancelled status.
- Triggers renewal alerts 3 days before billing.

### 12. Insights & Weekly Digest
Available at `/insights`:
- Deep breakdown of revenue, expenses, net profit, marketplace performance, effective hourly rate, and estimated tax reserve.
- **AI Weekly Business Digest:** Generates a concise summary of weekly revenue, completed orders, open tasks, and upcoming renewals.

### 13. Command Palette (`⌘K` / `Ctrl+K`)
Press `⌘K` (Mac), `Ctrl+K` (Windows/Linux), or `/` anywhere in the app to:
- Jump directly to any page.
- Search across orders, clients, tasks, notes, and quotes instantly.

### 14. Telegram Bot Integration (`@OrdinaDeck_bot`)
Control OrdinaDeck and receive alerts directly on Telegram:
1. Open Telegram and search **`@OrdinaDeck_bot`** (or click **Open @OrdinaDeck_bot** in **Settings → Telegram & Alerts**).
2. Tap **Start** (or send `/start`) to receive **Your Telegram Chat ID**.
3. Paste that ID into **Settings → Telegram & Alerts → Telegram Chat ID** and keep **Active** checked.

**What you can do from Telegram:**
- **Log Records in Natural Language:** *"Received $500 from Upwork for website"*, *"Renewed Figma for $15"*, *"New Fiverr order for $250 due Friday"*
- **Quick Commands:** `/summary` (active orders & open tasks), `/add <task>` (create a task immediately)
- **Live Q&A:** Ask *"What income did I receive this month?"* or *"Show my expenses"*—Gemini reads your live Supabase records and answers accurately.
- **Automated Reminders & Security Alerts:** Daily notifications for due/overdue tasks, 3-day subscription renewals, Monday weekly revenue digests, and instant **New Device Login** security alerts.

### 15. WhatsApp Integration
- **Instant `wa.me` Actions:** Send quick payment reminders or order updates to clients or test messages to your own number from Settings.
- **Automated Alerts (Optional):** Supports CallMeBot (when slots are open) and Meta WhatsApp Cloud API via `whatsapp-reminders` and `whatsapp-webhook`.

### 16. Settings, Security & Logged-in Devices
Available at `/settings`:
- **Profile & Account:**
  - Read-only **Display name** synced from your signup profile with an **Edit → Save / Cancel** flow.
  - Verified **Sign-in email** with one-click copy.
- **Password & Security (2-Step Verification):**
  - Locked overview by default showing protection status and last updated date.
  - **Step 1:** Verify your **Current password** against Supabase (with 5-attempt rate-limit cooldown).
  - **Step 2:** Set **New password** + **Confirm password** with live 4-bar strength meter, 5-point checklist, and option to **Sign out all other devices**.
- **Logged-in Devices & Location:**
  - View every browser/device logged into your account with **device name**, **city/country location**, masked **IP**, and **login timestamp**.
  - Click **Log out** on any individual device (or **Log out other**) to revoke its session remotely in real time.
- **Workspace Preferences:** Base currency, multi-currency conversion with one-click **Fetch live rates**, monthly revenue/hours goals, tax rate presets (`0%–30%`), Light/Dark theme, voice language, and **Notification Sound** alerts (`Tone 1 (Chime)` / `Tone 2 (Pop)` with live preview).
- **Marketplace Fee Presets:** Add, edit, or remove default platform commission rates.
- **Data, Export, Restore & Privacy:** Export individual tables as **CSV**, download a **Full JSON Backup**, or click **Restore JSON** to import records back into your workspace.

---

## Offline-First Sync & Privacy

- **Local Mode:** Works immediately without an account—all data stays in your browser's IndexedDB.
- **Cloud Mode (Supabase):** Records are cached locally for instant speed and offline resilience, then synced automatically when online.
- **Row Level Security (RLS):** Every table (`orders`, `income_transactions`, `expense_transactions`, `tasks`, `subscriptions`, `notes`, `clients`, `quotes`, `user_preferences`, `user_sessions`) enforces strict `user_id = auth.uid()` policies.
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
│   ├── ai/                  # AI client, query engine, record parser
│   ├── auth/                # AuthProvider & remote session revocation listener
│   ├── components/          # Layout (AppShell, Sidebar, Topbar, CommandPalette), orders, UI
│   ├── lib/                 # Currency (live FX), digest, deviceSessions, sound, shareLink, importData, WhatsApp, voice, CSV/JSON export
│   ├── pages/               # Dashboard, Orders, Quotes, Clients, Tasks, Calendar, Notes, Income, Expenses, Subscriptions, Insights, Settings, Help, SharedView
│   └── store/               # Offline-first store, Dexie DB, Supabase remote sync
├── supabase/
│   ├── migrations/          # SQL schema, RLS policies, storage bucket, user_sessions
│   └── functions/           # ai-command, telegram-webhook, whatsapp-reminders, whatsapp-webhook, device-session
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
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-3.5-flash-lite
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

### 3. Configure Supabase Secrets & Deploy Edge Functions
```bash
supabase secrets set \
  GEMINI_API_KEY="your-gemini-api-key" \
  GEMINI_MODEL="gemini-3.5-flash-lite" \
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
```
Set your Telegram webhook URL (once):
```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-webhook"
```

### 4. Build & Deploy Frontend
```bash
npm run build
```
Deploy `dist/` to **Cloudflare Workers** (`wrangler.jsonc`), **Vercel** (`vercel.json`), or **Netlify** with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` configured in your hosting environment. Production builds automatically route AI requests to `${VITE_SUPABASE_URL}/functions/v1/ai-command`.
