# OrdinaDeck — System & UI Design Document

**Version:** 0.1.0  
**Stack:** React 18 · TypeScript 5.6 · Vite 5.4 · Tailwind CSS 3.4 · Dexie (IndexedDB) · Supabase (Postgres, Auth, Realtime, Edge Functions) · Recharts · Framer Motion

---

## 1. Design Philosophy & Goals

OrdinaDeck is an **offline-first freelancer workspace** designed to replace fragmented multi-tab spreadsheets with a single, fast, installable PWA. Every screen is built around three core principles:

1. **Instant Local-First Responsiveness:** Reads and writes hit local state and IndexedDB (`dexie`) immediately; Supabase sync runs optimistically in the background with structured error handling and undo support.
2. **Real Take-Home Clarity:** Freelancers rarely keep their gross top-line rate. OrdinaDeck models the full deduction waterfall—**Gross → Platform Fee → Net → Withdrawal Fee & FX Spread → Local Bank Payout**—directly inside Settings, Orders, and Dashboard Recent Orders.
3. **Zero-Friction Client Handoff:** Quotes and invoices generate public `/share` links where clients can review details and click **Accept & Start Order** in one tap, automatically creating a live order and alerting the owner in real time.

---

## 2. Visual Design System ("Lagoon & Saffron")

All theme tokens live in `src/index.css` as HSL CSS variables and are mapped to Tailwind utilities in `tailwind.config.js`.

### 2.1 Color Palette

| Token | Light Mode (HSL) | Dark Mode (HSL) | Usage |
| :--- | :--- | :--- | :--- |
| `--bg` | `196 36% 95%` | `200 58% 6%` | App canvas with subtle `/bg/dots.svg` grid |
| `--surface` | `0 0% 100%` | `200 46% 10%` | Cards, modals, tables, inputs |
| `--muted` | `197 30% 92%` | `199 36% 15%` | Secondary containers, table headers, chips |
| `--border` | `197 24% 86%` | `199 30% 20%` | Hairline dividers and control borders |
| `--fg` | `200 58% 10%` | `190 30% 95%` | Primary body text |
| `--subtle` | `199 16% 38%` | `195 16% 64%` | Secondary labels, timestamps, sub-lines |
| `--primary` | `189 94% 30%` | `176 72% 46%` | Lagoon teal — primary CTAs, active nav, focus rings |
| `--primary-soft` | `187 72% 93%` | `182 52% 15%` | Soft teal highlights and badges |
| `--accent` | `36 98% 54%` | `38 98% 58%` | Saffron amber — highlights, pro badges, accents |
| `--accent-soft` | `38 100% 92%` | `36 60% 16%` | Warm amber callout backgrounds |
| `--success` | `158 66% 33%` | `156 62% 46%` | Paid, accepted, positive growth |
| `--warn` | `30 94% 47%` | `34 94% 56%` | Pending, delivery due soon |
| `--danger` | `4 78% 53%` | `4 82% 62%` | Overdue invoices, overdue deliveries, destructive actions |

### 2.2 Typography, Radii & Elevation

- **Display Font (`font-display`):** `Bricolage Grotesque Variable` (`letter-spacing: -0.02em`) for page titles, KPIs, and headings (`h1`–`h3`).
- **Body Font (`font-sans`):** `DM Sans Variable` at `14px` base size with antialiased rendering.
- **Border Radii:** `sm: 7px` (chips/badges), `md: 10px` (buttons/inputs), `lg / xl: 14px` (cards/panels), `2xl: 22px` (hero/modals).
- **Shadows:**
  - `shadow-card`: Subtle ambient elevation for cards.
  - `shadow-lift`: Elevated hover/active state with cool lagoon tint.
  - `shadow-glow`: Primary focus/CTA ring.
- **Motion:** `framer-motion` route/card transitions + custom keyframes (`floaty`, `pulseRing`) and `animate.css` utilities.

---

## 3. Architecture & State Management

```
┌──────────────────────────────────────────────────────────────────┐
│                        React UI Layer                            │
│  Pages (Dashboard, Orders, Quotes, Clients, Insights, Settings…) │
└───────────────┬───────────────────────────────┬──────────────────┘
                │                               │
                ▼                               ▼
┌───────────────────────────────┐ ┌────────────────────────────────┐
│   StoreProvider (store.tsx)   │ │ ExtrasProvider                 │
│   Orders, Clients, Expenses,  │ │ (workspaceExtras.tsx)          │
│   Income, Tasks, Notes, Subs  │ │ Quotes, Goals, Retainers,      │
│   + Undo stack (undo.ts)      │ │ Bank Deductions, Attachments   │
└───────┬───────────────┬───────┘ └───────┬────────────────┬───────┘
        │               │                 │                │
        ▼               ▼                 ▼                ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│ Dexie (IDB)  │ │ Supabase DB  │ │ localStorage │ │ Supabase     │
│ offlineDb.ts │ │ remote.ts    │ │ (scoped)     │ │ Realtime     │
└──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘
```

### 3.1 Core Data Layers

- **Primary Entities (`src/store/`):**
  - `types.ts`: Canonical models for `Order`, `Client`, `Expense`, `Income`, `Subscription`, `Note`, `Task`, `WorkspaceEvent`.
  - `offlineDb.ts`: Account-scoped Dexie IndexedDB cache so switching accounts never leaks cached records.
  - `remote.ts` & `mappers.ts`: Bidirectional camelCase ↔ snake_case mapping with patch semantics and `syncErrors.ts` classification.
  - `metrics.ts` & `insights.ts`: Period-filtered revenue, net profit, concentration (`topShare`), dormant client detection, and monthly growth calculations.
- **Workspace Extras (`src/lib/workspaceExtras.tsx`):**
  - Stores `quotes`, `milestones`, `goals`, `retainers`, `attachments`, `taxRatePct`, `exchangeRates`, `useConversion`, and bank deduction settings (`withdrawalFeePct`, `withdrawalFixedFee`, `fxSpreadPct`).
  - Subscribes to Supabase Realtime `quotes` updates so owner notifications fire immediately when a client accepts a shared quote.
- **Authentication (`src/auth/AuthProvider.tsx`):**
  - Supports Supabase Email/Password auth + `VITE_SITE_URL` redirect resolution for verification and password reset links, plus a local-only demo/offline mode when Supabase is unconfigured.

---

## 4. Layout & Navigation Shell

- **Desktop (`src/components/layout/AppShell.tsx`):** Collapsible `Sidebar.tsx` + sticky `Topbar.tsx` (theme toggle, notification bell with live overdue/accepted-quote alerts, profile avatar, and quick search trigger).
- **Mobile (`MobileNav.tsx`):** Bottom navigation bar for thumb-friendly switching across core routes.
- **Command Palette (`CommandPalette.tsx`):** `Cmd/Ctrl + K` fuzzy launcher for pages, records, and quick actions.
- **Public Portal Route (`/share` → `src/pages/SharedView.tsx`):** Unauthenticated read-only/interactive view for shared orders, invoices, and quotes.

---

## 5. Key Functional Flows

### 5.1 Financial Pipeline & Bank Take-Home Calculator

Implemented across `src/lib/fees.ts`, `src/lib/currency.ts` (`calcBankTakeHome`), `src/pages/Settings.tsx`, `src/pages/Dashboard.tsx`, and `src/pages/Orders.tsx`:

1. **Order-Level Platform Fee:** Computed via `fees.ts` (e.g., Upwork, Fiverr, custom fee %) yielding `net` in the order's currency.
2. **Bank Take-Home Waterfall (`calcBankTakeHome`):**
   - Deducts `withdrawalFeePct` and `withdrawalFixedFee` from `net`.
   - Applies FX conversion (`exchangeRates`) reduced by `fxSpreadPct` to produce the estimated payout in the user's local currency (e.g., `PKR`).
3. **UI Surfaces:**
   - **Settings → Bank take-home deductions:** Interactive inputs + live preview card.
   - **Dashboard → Recent orders:** Dedicated **Deductions & Net** and **Local Payout** columns per row.
   - **Orders:** `≈ ... bank` sub-line on each order row and an **Est. bank take-home** KPI summary card.

### 5.2 Quote Portal & 1-Click Client Acceptance

Implemented across `src/pages/Quotes.tsx`, `src/pages/SharedView.tsx`, `src/lib/shareLink.ts`, `src/lib/whatsapp.ts`, `src/lib/useReminders.ts`, and `supabase/migrations/20261215000000_quote_portal_accept.sql`:

1. **Portal Link Generation:** Every quote gets a `shareToken` (`buildQuoteShareUrl`) copyable from `Quotes.tsx` or embedded in `quoteWhatsAppMessage`.
2. **Public Inspection & Acceptance:**
   - `get_shared_quote(token)` (`SECURITY DEFINER` RPC) safely exposes quote details to anonymous visitors.
   - Clicking **Accept & Start Order** calls `accept_shared_quote(token)` (with localStorage fallback offline), marks `accepted_at`, and creates the corresponding order.
3. **Instant Owner Alert:** Supabase Realtime updates `extras.quotes`, triggering `useReminders.ts` and surfacing the acceptance in the `Topbar.tsx` notification bell.

### 5.3 Overdue Alerts, Retainers & AI Tools

- **Overdue Detection (`useReminders.ts`, `Orders.tsx`, `Topbar.tsx`):** Tracks both `isInvoiceOverdue` (unpaid past due) and `isDeliveryOverdue` (even if `Paid` while still `Pending`/`Active`), with daily-count-keyed dismissible banners.
- **Auto-Retainers (`retainerCatchUp.ts`):** Idempotently generates recurring retainer orders using a unique index guard (`20261213000000_retainer_auto_order.sql`).
- **AI Command & Receipt Scanner (`src/ai/*`, `src/lib/receipt.ts`, `supabase/functions/ai-command`):** Natural-language command bar, voice input (`useVoice.ts`), and `parseReceipt` extraction for expenses/orders.

---

## 6. Database & Edge Functions (`supabase/`)

### 6.1 Schema Evolution (13 Migrations)

| Migration | Purpose |
| :--- | :--- |
| `20261201000000_init.sql` | Core tables (`orders`, `clients`, `expenses`, `income`, `subscriptions`, `notes`, `tasks`) + RLS |
| `20261203000000_task_event_type.sql` | Custom calendar/task event types |
| `20261204000000_workspace_extras.sql` | `workspace_extras` JSON/relational sync |
| `20261205000000_milestones_quotes_goals_attachments.sql` | Milestones, quotes, revenue/hours goals, attachments |
| `20261206000000_whatsapp_integration.sql` | WhatsApp reminder configuration |
| `20261207000000_callmebot_and_telegram.sql` | Telegram webhook & messaging support |
| `20261208000000_user_sessions.sql` | Active device session tracking |
| `20261209000000_whatsapp_ai_agent.sql` | WhatsApp AI agent state & credentials |
| `20261210000000_remove_callmebot.sql` | Deprecates CallMeBot integration |
| `20261211000000_profile_avatar.sql` | User avatar storage & metadata |
| `20261212000000_resend_email_preferences.sql` | Resend email digest & notification preferences |
| `20261213000000_retainer_auto_order.sql` | Deduplicated retainer auto-order unique index |
| `20261215000000_quote_portal_accept.sql` | `share_token`, `accepted_at`, `get_shared_quote`, `accept_shared_quote` RPCs |

### 6.2 Edge Functions (`supabase/functions/`)

- **AI & Commands:** `ai-command`
- **Email & Digests:** `send-email`, `process-scheduled-reminders`
- **Messaging & Agents:** `whatsapp-webhook`, `telegram-webhook`, `connect-whatsapp-agent`, `disconnect-whatsapp-agent`, `verify-whatsapp-agent`, `get-whatsapp-agent-status`, `poll-whatsapp-agents`, `whatsapp-agent-message`, `execute-agent-action`, `whatsapp-reminders`, `send-whatsapp-reminder`
- **Sessions:** `device-session`

---

## 7. Quality, PWA & Testing

- **PWA (`vite-plugin-pwa`):** Caches static assets and fonts for offline launch and mobile installation.
- **Automated Test Suite (`npm test`):** 11 test files under `tests/` (`ai-handler`, `records`, `voice`, `db-roundtrip`, `event-types`, `offline`, `insights`, `retainer`, `digest-retry`, `receipt`, `currency-takehome`) plus SQL verification in `supabase/tests/run.sh`.
