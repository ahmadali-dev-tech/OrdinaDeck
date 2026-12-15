# OrdinaDeck








An AI-powered, offline-first freelance business workspace that brings **orders, quotes, 1-click client portals, true bank take-home payout tracking, tasks, time billing, retainers, expenses, tax PDFs, and Telegram/WhatsApp automation** into one fast web app.

Built for freelancers working on **Upwork, Fiverr, Freelancer.com, PeoplePerHour, or direct clients**.

---

## Demo

- **Live App:** [ordinadeck.vercel.app](https://ordinadeck.vercel.app/)
- **System & UI Design:** [design.md](https://www.google.com/search?q=.%2Fdesign.md)

---

## Features

- **True Bank Take-Home Calculator:** Models the full payout waterfall (**Gross → Platform Fee → Net → Withdrawal % & Fixed Fee → FX Spread → Local Bank Payout**) per row in **Dashboard → Recent orders** and **Orders** (with an **Est. bank take-home** summary card).
- **Quote Portal & 1-Click Client Acceptance:** Share `/share?qt=...` links via copy or WhatsApp. When a client clicks **Accept & Start Order**, OrdinaDeck converts the quote into an active order (`accept_shared_quote` RPC + offline fallback) and alerts you in real time via sound, toast, and the Topbar notification bell.
- **Overdue Invoice & Delivery Tracking:** Separate tabs and daily-dismissible warning banners for unpaid overdue invoices and past-due incomplete orders, synced with the notification bell.
- **AI Assistant & Multilingual Voice:** Log multiple orders, expenses, and tasks in one natural-language prompt or voice note (**English, Urdu, Roman Urdu, and Hinglish**), with human-in-the-loop confirmation cards.
- **AI Receipt Scanner:** Upload a receipt photo to extract amount, currency, category, date, and method via Gemini Vision (with offline regex parser fallback).
- **Recurring Auto-Retainers:** Automatically generates due retainer orders and invoices across missed periods with database-level duplicate protection.
- **Client CRM, Milestones & Branded Invoice PDFs:** Track client history, partial payments, and share read-only order/invoice portals.
- **Insights, Weekly Summary & Tax PDF:** Monitor revenue, profit forecast, marketplace AOV, top-client concentration, dormant repeat clients, and export annual Tax Summary PDFs.
- **Telegram (`@OrdinaDeck_bot`), WhatsApp & Email Digests:** Log records remotely, query live business totals, and receive task, renewal, and Monday weekly digests.
- **Offline-First & Undo Support:** Instant local reads/writes via IndexedDB (`Dexie`), background Supabase sync, `⌘K` / `Ctrl+K` Command Palette, and **Undo** toast on deletions.

---

## Tech Stack

**Client:** React 18, TypeScript, Vite 5.4, Tailwind CSS ("Lagoon & Saffron" theme), Radix UI, Framer Motion, Recharts, Lucide Icons, Sonner, Dexie (IndexedDB), `vite-plugin-pwa`

**Backend & AI:** Supabase (PostgreSQL, Row Level Security, Auth, Storage, Realtime, Edge Functions), Google Gemini API (`ai-command`, `telegram-webhook`, `whatsapp-webhook`), Resend / EmailJS

---

## Run Locally

Clone or extract the project, install dependencies, and copy the environment template:

```bash
npm install
cp .env.example .env.local
```

Start the frontend and local AI dev proxy in two terminals:

```bash
npm run dev
npm run dev:ai
```

---

## Environment Variables

To run this project, add the following variables to your `.env.local` file (and hosting dashboard for production):

| Variable | Description |
| :--- | :--- |
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Your Supabase public anon key |
| `VITE_SITE_URL` | Live deployment URL used for signup verification & password reset redirects |
| `GEMINI_API_KEY` | Google Gemini API key (kept server-side in `dev:ai` / Supabase Secrets) |
| `GEMINI_MODEL` | Gemini model ID (default: `gemini-2.5-flash-lite`) |
| `SUPABASE_URL` | Supabase URL for local server scripts |
| `SUPABASE_ANON_KEY` | Supabase anon key for local server scripts |

---

## Database Migrations & Auth Setup

Apply all **13 SQL migrations** in `supabase/migrations/` in order using `supabase db push` or the Supabase SQL Editor:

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

> **Auth Redirect URLs:** In **Supabase Dashboard → Authentication → URL Configuration**, set **Site URL** to your live domain (e.g. `https://ordinadeck.vercel.app`) and add `https://ordinadeck.vercel.app/**` to **Redirect URLs** so verification and password reset emails never fall back to `localhost`.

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

## Running Tests

Run the unit & integration test suite:

```bash
npm test
```

Run the production type-check and bundle build:

```bash
npm run build
```

---

## Deployment

Deploy the generated `dist/` output to **Vercel** (`vercel.json`) or **Cloudflare Workers** (`wrangler.jsonc`). Ensure `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_SITE_URL` are configured in your hosting environment.
