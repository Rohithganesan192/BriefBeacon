# BriefBeacon

BriefBeacon is a local-first, full-stack campus notice board built with **React 19**, **TypeScript**, **Vite 6**, and **AWS Amplify Gen 3** (local container runtime with **PostgreSQL**, **Better Auth-based authentication**, **PostgREST Data API**, and **Mailpit**).

It provides a single, disciplined data model with automatic expiration tracking, strict PostgreSQL Row Level Security (RLS), ownership-enforced mutations, and database-backed polling — designed to run locally at **zero cost (INR 0 / \$0)** while targeting **AWS Amplify Basic** if ever deployed.

---

## Problem Statement

Campus and team announcements scattered across chat threads and emails quickly go stale, making it hard to tell what is still active, what requires urgent action, and who owns a post. General-purpose boards often either lack strict expiration tracking or rely solely on frontend checks for ownership instead of enforcing access control in the database.

## Project Objectives

- Centralize time-bounded announcements under one strict domain model (`Notice`) with four clear categories: **Academic**, **Placement**, **Events**, and **General**.
- Surface notice urgency automatically with live **Active**, **Expiring Within 24h**, and **Expired** states.
- Enforce authentication, ownership, and field integrity **at the PostgreSQL database layer** using column-level `GRANT`s, `CHECK` constraints, and Row Level Security (RLS) policies — never trusting client-supplied owner IDs.
- Keep local development strictly within a **zero-cost budget** using the official AWS Amplify Gen 3 local runtime and open-source dependencies.

---

## Features

- **Real Email/Password Authentication** via `@aws-amplifygen3/backend-client-js`:
  - Account registration (`signUp.email`) with graceful handling when `session` is `null` (e.g., email verification via local Mailpit).
  - Sign in (`signIn.email`), session restore on page reload (`getSession`), and sign out (`signOut`).
  - Passwords and tokens are **never** stored manually in `localStorage` or `sessionStorage`.
- **Single-Model Notice Management (`public.notices`)**:
  - View all active and expired notices (for authenticated users).
  - Create notices (validated against SQL length, category, and future-expiration rules).
  - Edit and delete **only your own** notices (enforced by both UI controls and PostgreSQL RLS).
  - Automatic expiration status badges (`Active`, `Expiring in ...`, `Expired ... ago`, safe fallback for invalid dates).
- **Filtering, Search & Urgency Sorting**:
  - Live summary cards: **Active Notices**, **Expiring Within 24h**, **Expired Notices**, and **Showing**.
  - Category filter pills (`All`, `Academic`, `Placement`, `Events`, `General`) with `aria-pressed` state.
  - Search across notice title, description, and author ID.
  - Toggle to include or hide expired notices, plus one-click **Clear filters**.
  - Urgency sorting: expiring soonest → active soonest → most recently expired → invalid.
- **Database-Backed Synchronization**:
  - Fetch on load, refresh after every Create/Edit/Delete, refresh on tab focus/visibility change, and poll every **20 seconds** while the tab is visible.
  - Overlap protection (`pollInFlightRef`) prevents duplicate concurrent requests.
  - Transient sync failures preserve the last loaded notices and any open form state while showing a retry banner.
- **Explicit Unconnected Preview Fallback**:
  - When `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` are absent, the UI explicitly labels itself **Local UI Preview (Backend Not Connected)** using in-memory sample data — never simulating authentication or cloud sync.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19 (`^19.0.0`), TypeScript (`^5.7.3`, strict mode), Vite 6 (`^6.1.0`), `lucide-react` (`^0.475.0`) |
| Backend SDK | `@aws-amplifygen3/backend-client-js`, `@aws-amplifygen3/auth-js`, `@aws-amplifygen3/postgrest-js`, `@aws-amplifygen3/db-js` (`^1.0.0`) |
| Local Backend Runtime | AWS CLI v2 (`aws amplifygen3 local run`) running Docker Linux containers |
| Database | PostgreSQL (managed inside the local Amplify Gen 3 container) with SQL migrations, triggers, and RLS |
| Authentication | AWS Amplify Gen 3 Auth (Better Auth-backed email/password + cookie/session management) |
| Local Email Testing | Mailpit (bundled in the local Amplify Gen 3 runtime) |
| Unit Testing | Vitest 4 (`^4.1.12`) |

---

## System Architecture

BriefBeacon uses a **strictly local full-stack architecture** during development, orchestrated by `aws amplifygen3 local run`. No AWS cloud resources are provisioned.

```mermaid
flowchart LR
  Browser["Browser (React 19 + Vite UI)"]
  SDK["@aws-amplifygen3/backend-client-js (createClient singleton)"]
  Auth["Amplify Gen 3 Auth (Better Auth)"]
  API["PostgREST-Compatible Data API"]
  PG["PostgreSQL (public.notices + RLS)"]
  Mailpit["Local Mailpit Inbox"]
  Config["amplify.jsonc + env (URL & Publishable Key)"]

  Config -.-> Browser
  Browser --> SDK
  SDK -- "signUp / signIn / getSession / signOut" --> Auth
  SDK -- "select / insert / update / delete" --> API
  Auth -- "auth.user + session" --> PG
  Auth -. "verification emails" .-> Mailpit
  API -- "authenticated role + auth.uid()" --> PG
```

### Actual Local Runtime Components

- **Vite Dev Server** (`http://localhost:5173`): Serves the React/TypeScript SPA. `vite.config.ts` inlines `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` via `define` from `process.env` injected by `aws amplifygen3 local run` (no hardcoded URLs or keys).
- **Local Amplify Gen 3 Container Stack** (Docker): Hosts PostgreSQL, the Auth service, the PostgREST-compatible Data API, the local management console, and Mailpit. Read the actual runtime ports and URLs from the `aws amplifygen3 local run` output and your gitignored `amplify.local.json`.
- **Service Layer Separation**:
  - `src/services/backendConfig.ts` — runtime env reader, policy metadata (`Basic`, `INR 0/mo`, `overagesEnabled: false`), `NOTICE_POLL_INTERVAL_MS = 20_000`, and `BackendNotConfiguredError`.
  - `src/services/amplifyClient.ts` — singleton `createClient(url, publishableKey)` wrapper.
  - `src/services/authService.ts` — `AuthService` boundary, real `amplifyAuthService`, and explicit `localPreviewAuthService` stub (fails loudly on auth mutations).
  - `src/services/noticeService.ts` — `AsyncNoticeService` (`amplifyNoticeService`) with row validation and semantic error codes (`SESSION_EXPIRED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION`, `NETWORK`, `DATABASE`), plus in-memory `createLocalPreviewNoticeRepository` for unit tests and unconnected preview.

---

## AWS Amplify Gen 3 Integration

App configuration lives in [`amplify.jsonc`](./amplify.jsonc) (committed to Git):

```jsonc
{
  "name": "briefbeacon",
  "env": {
    "production": {},
    "preview": {}
  },
  "deploy": {
    "install": "npm ci",
    "build": "npm run build",
    "output_directory": "dist"
  },
  "backend": {
    "auth": {
      "appName": "BriefBeacon",
      "emailAndPassword": {
        "enabled": true
      }
    }
  }
}
```

- Local machine state (`amplify.local.json`), local database secrets (`.secrets/`), and runtime artifacts (`.amplify/`) are excluded from Git via [`.gitignore`](./.gitignore).
- **Zero-cost policy:** Designed exclusively for local execution and **AWS Amplify Basic** (\$0/month, overages unavailable/off) if ever deployed. No Pro, Pro Plus, or paid add-ons are used.

---

## PostgreSQL Database Design

BriefBeacon uses **one domain table**, `public.notices`, mapped directly to the TypeScript `Notice` interface in [`src/types/notice.ts`](./src/types/notice.ts):

| Column (`public.notices`) | TypeScript Field (`Notice`) | Purpose / Constraint |
| --- | --- | --- |
| `id` | `id` | Primary key (`uuid`, `gen_random_uuid()`) |
| `title` | `title` | Trimmed length 3–140 chars (`NOT NULL`) |
| `description` | `description` | Trimmed length 10–2000 chars (`NOT NULL`) |
| `category` | `category` | `'academic'`, `'placement'`, `'events'`, or `'general'` |
| `expires_at` | `expiresAt` | `timestamptz`, must be `> created_at` (and `> now()` on `INSERT`) |
| `created_at` | `createdAt` | `timestamptz`, database default `now()` |
| `updated_at` | `updatedAt` | `timestamptz`, maintained by `BEFORE UPDATE` trigger (`set search_path = ''`) |
| `created_by` | `createdBy` | `text`, database default `auth.uid()`, references `auth."user"(id) ON DELETE CASCADE` |

Indexes support common feed queries and ownership lookups on `expires_at`, `category`, and `created_by`.

> **Migration hygiene:** Never edit a database migration after it has been applied. Create a new migration file for any future schema change.

---

## Authentication

- Uses **AWS Amplify Gen 3 email/password authentication** (`backend.auth.emailAndPassword.enabled: true`).
- Client flows in [`src/services/authService.ts`](./src/services/authService.ts) and [`src/components/AuthScreen.tsx`](./src/components/AuthScreen.tsx):
  - `backend.auth.signUp.email({ email, password, name })` — validates passwords (8–128 chars). If `getSession()` returns `null` after sign-up, the UI switches to Sign In and prompts the user to check the local **Mailpit** inbox if email verification is enabled.
  - `backend.auth.signIn.email({ email, password })` — verifies an active session before entering the dashboard.
  - `backend.auth.getSession()` — restores signed-in sessions on page refresh.
  - `backend.auth.signOut()` — clears the backend session and resets dashboard state.
- Browser code uses **only** `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY`. Private keys and `service_role` credentials are never used in the frontend.

---

## Row Level Security (RLS) & Ownership Permissions

Access control is enforced directly in PostgreSQL via revoked defaults, column-level `GRANT`s, and RLS policies:

| Role | Operation | Allowed Scope | Enforcement |
| --- | --- | --- | --- |
| `public` / `anon` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | **None** (denied) | All privileges revoked; no `anon` policies |
| `authenticated` | `SELECT` | **All notices** (active and expired, any creator) | `GRANT SELECT` + RLS `using (true)` |
| `authenticated` | `INSERT` | Own notices with `expires_at > now()` | Column grant omits `id`, `created_at`, `updated_at`, and `created_by` (set by `default auth.uid()`) + RLS `with check` |
| `authenticated` | `UPDATE` | **Own notices only** (`title`, `description`, `category`, `expires_at`) | Column grant omits `created_by`/`id`/`created_at`/`updated_at` + RLS `using` & `with check` |
| `authenticated` | `DELETE` | **Own notices only** | `GRANT DELETE` + RLS `using ((select auth.uid()) = created_by)` |

Every `INSERT`, `UPDATE`, and `DELETE` in `amplifyNoticeService` chains `.select(...).single()` so the UI only reports success after PostgreSQL returns the confirmed row.

---

## Synchronization Mechanism

Because the Amplify Gen 3 Data API does not provide realtime subscriptions, BriefBeacon uses disciplined database-backed polling in [`src/App.tsx`](./src/App.tsx):

1. **Initial fetch** immediately when an authenticated session is active.
2. **Post-CRUD refresh** after every successful create, edit, or delete.
3. **Focus & visibility refresh** when returning to the browser tab.
4. **Periodic polling** every **20 seconds** (`NOTICE_POLL_INTERVAL_MS = 20_000`) only while `document.visibilityState === 'visible'`.
5. **Cleanup & safety**: timers and listeners are cleared on unmount/sign-out, `pollInFlightRef` blocks overlapping requests, and errors display a retryable banner without wiping loaded notices or open modal state.

---

## Prerequisites & Installation (Windows PowerShell 5.1)

Required tools:

- **Node.js 24+** (`node --version`) and **npm** (`npm --version`)
- **Git** (`git --version`)
- **AWS CLI v2** with `aws amplifygen3` (`aws --version`, `aws amplifygen3 help`)
- **Docker Desktop** (with Linux engine running; free for eligible personal, educational, non-commercial open-source, and small-business use) or **Finch**

Clone and install dependencies:

```powershell
git clone <your-repo-url>
cd briefbeacon
npm install
```

> If initializing the local backend on a fresh clone for the first time, run `aws amplifygen3 local backend add` (creates local files only; provisions **no** AWS cloud resources).

---

## Local Execution

Start the full local stack (PostgreSQL, Auth, Data API, Mailpit, local console, and Vite dev server):

```powershell
aws amplifygen3 local run
```

Useful local-only management commands:

```powershell
aws amplifygen3 local status
aws amplifygen3 local logs
aws amplifygen3 local stop
```

To run **only** the unconnected UI preview (uses in-memory sample notices without backend env vars):

```powershell
npm run dev
```

---

## Testing

### Unit Tests, Audit & Production Build

```powershell
npm audit
npm audit --omit=dev
npm test
npm run build
git diff --check
```

Unit tests cover:
- [`src/utils/expiration.test.ts`](./src/utils/expiration.test.ts) — active/expiring-soon/expired boundaries, compact relative formatting, invalid date handling, filtering, and urgency sorting.
- [`src/types/notice.test.ts`](./src/types/notice.test.ts) — category validation, exact 8-field `Notice` mapping, insert payloads omitting `created_by`, and partial update patches.
- [`src/services/noticeService.test.ts`](./src/services/noticeService.test.ts) — backend config mode detection, explicit rejection of auth mutations in preview mode, ownership enforcement, and past-expiry validation.

### Manual Two-User RLS Integration Test

With `aws amplifygen3 local run` active, use two separate browser sessions (e.g., regular window + incognito):

1. **User A:** Create an account (verify via Mailpit if prompted), sign in, publish a notice, and edit it.
2. **User B:** Create a second account and sign in. Confirm User A's notice is visible, and verify Edit/Delete controls are hidden (and direct API mutation attempts against User A's notice ID are rejected by PostgreSQL RLS).
3. **Cross-session sync:** Publish a notice as User B and confirm it appears in User A's dashboard within the 20-second polling interval (or immediately on tab focus / Refresh).
4. **Persistence & filters:** Test expired notices toggle, expiring-soon stat, search, category pills, page reload session restore, sign out, and sign back in.

---

## Project Structure

```text
briefbeacon/
├── .gitignore
├── README.md
├── amplify.jsonc
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── migrations/                     # SQL migrations (do not modify after applying)
└── src/
    ├── App.tsx                     # Auth gate, dashboard, CRUD orchestration & 20s polling
    ├── main.tsx                    # React entry point
    ├── vite-env.d.ts               # ImportMetaEnv typing for Amplify variables
    ├── components/
    │   ├── AuthScreen.tsx          # Email/password Sign In & Create Account UI
    │   ├── CreateNoticeModal.tsx   # Create & Edit notice modal with validation
    │   └── NoticeCard.tsx          # Notice card with expiration pill & owner actions
    ├── data/
    │   └── sampleNotices.ts        # Used ONLY when backend env vars are not configured
    ├── services/
    │   ├── amplifyClient.ts        # Singleton @aws-amplifygen3/backend-client-js client
    │   ├── authService.ts          # Amplify Auth service + preview stub
    │   ├── backendConfig.ts        # Env detection, policy config & polling constant
    │   ├── noticeService.ts        # Amplify Data API service + in-memory test repo
    │   └── noticeService.test.ts
    ├── styles/
    │   └── app.css                 # Responsive light-theme stylesheet
    ├── types/
    │   ├── notice.ts               # Single Notice model & row mappers
    │   └── notice.test.ts
    └── utils/
        ├── expiration.ts           # Pure expiration calculations & urgency sorting
        └── expiration.test.ts
```

---

## Security & Git Hygiene

- Never commit `amplify.local.json`, `.secrets/`, `.amplify/`, `.env*`, private keys (`*.pem`, `*.key`), or `credentials`.
- Only `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` are exposed to browser code (safe by design under AWS Amplify Gen 3).
- No AWS deployments, paid APIs, or cloud resources are created by this repository.
