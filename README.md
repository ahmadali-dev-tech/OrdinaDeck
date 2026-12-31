# OrdinaDeck

An AI-powered, offline-first freelance business workspace that brings **leads, quotes, contracts & e-sign, revision tracking, orders, subcontractor payouts, testimonials & public portfolio, smart AI tools, time billing, retainers, expenses, tax PDFs, and Telegram/WhatsApp automation** into one fast web app.

Built for freelancers and small studios working on **Upwork, Fiverr, Freelancer.com, PeoplePerHour, or direct clients**.

---

## Demo

- **Live App:** [ordinadeck.vercel.app](https://ordinadeck.vercel.app/)
- **System & UI Design:** `./DESIGN.md`

---

## Features

### Client Workflow & Revenue Control
- **Leads & Pipeline (`/leads`):** Track pre-order inquiries across **Inquiry → Quote Sent → Won / Lost** in both **Board** and **List** views, convert inquiries into quotes in one click, and view your live **conversion rate** and open pipeline value.
- **Contracts & E-Sign (`/contracts`, `/share?ct=...`):** Generate agreements from built-in templates (*Freelance Service*, *Design & Development*, *Monthly Retainer*) or prefill directly from any Quote or Order. Share a client portal link where clients can review terms, draw a signature on canvas, and e-sign with a timestamped record (`get_shared_contract` & `sign_shared_contract` RPCs + local fallback).
- **Revision & Scope Tracker:** Track included vs. used revisions on every order inside the detail drawer, with a live progress bar, red over-scope alerts (`+N rev` badge on table rows), and a one-click **Create extra quote** action to stop unpaid scope creep.
- **Testimonial Requests & Public Portfolio (`/reviews`, `/portfolio`):** Request 1–5 star client reviews right from completed orders (with a prompt toast upon completion) via a shareable `/share?d=...` form (`submit_public_testimonial` RPC). Approve/hide reviews in `/reviews` and showcase verified testimonials on the public `/portfolio` page (`get_public_portfolio` RPC).
- **Subcontractor Payouts & True Net Profit:** Log subcontractor shares per order as a **fixed amount** or **% of net earnings**, track Pending vs. Paid status (with optional auto-logging to Expenses), and view accurate **True net profit** across order drawers, table rows, and summary KPIs.
- **Quote Portal & 1-Click Client Acceptance:** Share `/share?qt=...` links via copy or WhatsApp. When a client clicks **Accept & Start Order**, OrdinaDeck converts the quote into an active order (`accept_shared_quote` RPC + offline fallback) and alerts you in real time.

### Smart & AI Tools (`/smart-tools`)
- **Email-to-Order:** Paste any client email, DM, or forwarded WhatsApp message to automatically extract intent (**Order**, **Task**, or **Lead**), title, client, amount, currency, due date, marketplace, and priority—then create the record in one click.
- **Weekly Business Coach (also on `/insights`):** Generates 2–4 actionable coaching cards from live workspace data—flagging client concentration risk (≥ 40% share), high marketplace fee drag, scope creep, subcontractor margin share, unpaid cashflow, and overbooking—with an **Ask AI for 3-step plan** button.
- **Pricing Assistant:** Blends estimated hours, target hourly rate, complexity, rush delivery (+25%), and similar past orders while grossing up for marketplace fees to recommend **Budget**, **Recommended**, and **Premium** tiers with one-click quote creation.
- **Capacity Planner:** Set weekly available hours (default `40 hrs/week`) and estimated hours per active/pending order to track logged vs. booked vs. free hours with a live utilization bar and **Overbooking warning**.

### Core Workspace, Notifications & Automation
- **True Bank Take-Home Calculator:** Models the full payout waterfall (**Gross → Platform Fee → Net → Withdrawal % & Fixed Fee → FX Spread → Local Bank Payout**).
- **Controllable Web Notifications:** Global toast close (`×`) button, Bell dropdown **Dismiss (`×`)** and **Clear all** (persisted daily), **Snooze 1h** and **Mark done** actions on task reminder toasts, clickable deduplicated browser `Notification` alerts (`tag` + `onclick`), and a **Cancel reminder** (`BellOff`) toggle on individual tasks.
- **Overdue Invoice & Delivery Tracking:** Separate tabs and daily-dismissible warning banners for unpaid overdue invoices and past-due incomplete orders.
- **AI Assistant & Multilingual Voice:** Log multiple orders, expenses, and tasks in natural language or voice (**English, Urdu, Roman Urdu, and Hinglish**), with confirmation cards.
- **AI Receipt Scanner:** Extract amount, currency, category, date, and method from receipt photos via Gemini Vision (with offline fallback).
- **Recurring Auto-Retainers, Time Billing, Client CRM & Branded Invoice PDFs:** Full project and milestone tracking with partial payments and shareable portals.
- **Insights, Weekly Summary & Tax PDF:** Revenue trends, marketplace AOV, client concentration, dormant repeat clients, and annual Tax Summary PDF export.
- **Telegram (`@OrdinaDeck_bot`), WhatsApp & Email Digests:** Remote logging, live business queries, and automated reminders/digests.
- **Offline-First & Undo Support:** Instant local reads/writes via IndexedDB (`Dexie`) and `localStorage`, background Supabase sync, `⌘K` / `Ctrl+K` Command Palette, and **Undo** toast on deletions.

---

## Tech Stack

**Client:** React 18, TypeScript, Vite 5.4, Tailwind CSS ("Lagoon & Saffron" theme), Radix UI, Framer Motion, Recharts, Lucide Icons, Sonner, Dexie (IndexedDB), `vite-plugin-pwa`

**Backend & AI:** Supabase (PostgreSQL, Row Level Security, Auth, Storage, Realtime, Edge Functions), Google Gemini API (`ai-command`, `telegram-webhook`, `whatsapp-webhook`), Resend / EmailJS

---

## Run Locally

Extract or clone the project, install dependencies, and copy the environment template:

```bash
npm install
cp .env.example .env.local
```

Start the frontend and (optionally) the local AI dev proxy in two terminals:

```bash
npm run dev
npm run dev:ai
```

---

## Environment Variables

Add the following variables to `.env.local` (and your hosting dashboard for production):

| Variable | Description |
| :--- | :--- |
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Your Supabase public anon/publishable key |
| `VITE_SITE_URL` | Live deployment URL used for signup verification & password reset redirects |
| `GEMINI_API_KEY` | Google Gemini API key (kept server-side in `dev:ai` / Supabase Secrets) |
| `GEMINI_MODEL` | Gemini model ID (default: `gemini-2.5-flash-lite`) |
| `SUPABASE_URL` | Supabase URL for local server scripts |
| `SUPABASE_ANON_KEY` | Supabase anon key for local server scripts |

---

## Database Migrations & Auth Setup

Apply all **15 SQL migrations** in `supabase/migrations/` **in exact order** using `supabase db push` or the Supabase SQL Editor:

1. `20261201000000_init.sql` — Core tables & RLS policies
2. `20261203000000_task_event_type.sql` — Task & calendar event types
3. `20261204000000_workspace_extras.sql` — Workspace extras sync
4. `20261205000000_milestones_quotes_goals_attachments.sql` — Milestones, quotes, goals, attachments
5. `20261206000000_whatsapp_integration.sql` — WhatsApp reminder settings
6. `20261207000000_callmebot_and_telegram.sql` — Telegram webhook integration
7. `20261208000000_user_sessions.sql` — Device session tracking
8. `20261209000000_whatsapp_ai_agent.sql` — WhatsApp AI agent state
9. `20261210000000_remove_callmebot.sql` — Deprecates CallMeBot
10. `20261211000000_profile_avatar.sql` — Profile avatar storage
11. `20261212000000_resend_email_preferences.sql` — Resend email digest preferences
12. `20261213000000_retainer_auto_order.sql` — Retainer auto-order unique index
13. `20261215000000_quote_portal_accept.sql` — Quote portal `share_token`, `accepted_at`, `get_shared_quote`, `accept_shared_quote`
14. `20261222000000_leads_contracts_revisions_reviews_subcontractors.sql` — Creates `leads`, `contracts`, `order_scopes`, `order_revisions`, `testimonials`, and `subcontractor_payouts` tables with RLS policies
15. `20261224000000_supabase_sync_and_portal_rpcs.sql` — Adds capacity/portfolio preferences, `order_scopes.estimated_hours`, and public portal RPCs (`get_shared_contract`, `sign_shared_contract`, `submit_public_testimonial`, `get_public_portfolio`)
16. `20261226000000_one_review_per_order.sql` — Enforces **1 review per completed order** via unique index `testimonials_order_id_uidx`, adds `check_order_reviewed` RPC, and hardens `submit_public_testimonial` to reject incomplete orders and duplicate submissions
17. `20261226000001_replace_marketplaces_rpc.sql` — Defines the `replace_marketplaces` RPC for fresh Supabase deployments
18. `20261226000002_team_roles_and_public_booking.sql` — Creates `team_members`, `booking_settings`, `bookings` tables with RLS policies and public booking RPCs (`get_public_booking_config`, `submit_public_booking`)
19. `20261231000000_team_invite_accept_rpcs.sql` — Adds `get_team_invite` and `accept_team_invite` RPCs for `/invite?token=...` links
20. `20261231000001_grant_team_and_booking_perms.sql` — Grants explicit `select/insert/update/delete` privileges to `authenticated` on `team_members`, `booking_settings`, and `bookings`
21. `20261231000002_team_invite_security_and_scope.sql` — Locks invite acceptance to the exact invited email, adds `scope_type/scope_id/scope_label` columns, and enforces owner-only role/status edits
22. `20261231000003_perf_indexes.sql` — Adds composite performance indexes on `leads`, `contracts`, `quotes`, `order_revisions`, `testimonials`, `subcontractor_payouts`, and `team_members`

> **Important:** Always run migration #14 (`20261222000000_...`) **before** migration #15 (`20261224000000_...`) and #16 (`20261226000000_...`), because #15 alters `public.order_scopes` and #16 replaces `submit_public_testimonial`.

> **Auth Redirect URLs:** In **Supabase Dashboard → Authentication → URL Configuration**, set **Site URL** to your live domain (e.g. `https://ordinadeck.vercel.app`) and add `https://ordinadeck.vercel.app/**` to **Redirect URLs**.

---

## Edge Functions & Telegram Bot

Set your Supabase secrets and deploy the Edge Functions:

```bash
supabase secrets set \
  GEMINI_API_KEY="your-gemini-api-key" \
  GEMINI_MODEL="gemini-2.5-flash-lite" \
  TELEGRAM_BOT_TOKEN="your-telegram-bot-token" \
  SERVICE_ROLE_KEY="your-supabase-service-role-key" \
  CRON_SECRET="your-cron-secret"

supabase functions deploy ai-command
supabase functions deploy device-session
supabase functions deploy telegram-webhook --no-verify-jwt
supabase functions deploy whatsapp-reminders --no-verify-jwt
supabase functions deploy whatsapp-webhook --no-verify-jwt
supabase functions deploy process-scheduled-reminders --no-verify-jwt
```

Register your Telegram webhook once:

```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-webhook"
```

---

## Running Tests & Build

```bash
npm test
npm run build
```

---

## Deployment

Deploy the generated `dist/` output to **Vercel** (`vercel.json`) or **Cloudflare Workers** (`wrangler.jsonc`). Ensure `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_SITE_URL` are configured in your hosting environment.
