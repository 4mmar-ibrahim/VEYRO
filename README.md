# VEYRO Platform (Next.js 15 Frontend + NestJS 11 / PostgreSQL / Prisma Backend)

Bilingual English/Arabic (`LTR`/`RTL`) vehicle management, read-only OBD-II diagnostic, maintenance tracking, workshop discovery, moderation backoffice, and AI diagnostic platform built with **Next.js 15 App Router**, **React 19**, **Tailwind CSS**, **NestJS 11**, **Prisma**, and **PostgreSQL**.

VEYRO supports two explicit frontend data modes controlled by `NEXT_PUBLIC_VEYRO_DATA_SOURCE`:
- **`demo`** (default): Local browser `localStorage` repository (`veyro:demo-db:v2`, `veyro:demo-session:v2`) with one-click synthetic role cards and zero passwords for UI exploration.
- **`api`**: Strict HTTP mode against the NestJS + PostgreSQL API (`NEXT_PUBLIC_VEYRO_API_URL`) with no silent fallback to local demo storage when the backend is unavailable.

---

## Local Setup, Migrations & Seed Commands

### 1. Prerequisites
- **Node.js 20+** and **pnpm**
- **PostgreSQL 16 or 18** (via Docker Compose or local PostgreSQL service)
- **Google Chrome** or Playwright Chromium for browser E2E checks

### 2. Environment Files (Keep Real Secrets Out of Source Control)
Copy templates locally (`.env` and `apps/api/.env` are gitignored):

- **Root `.env`** (from [`.env.example`](.env.example)):
  - `NEXT_PUBLIC_VEYRO_DATA_SOURCE`: `"demo"` or `"api"`
  - `NEXT_PUBLIC_VEYRO_API_URL`: `"http://localhost:4000/api/v1"`
  - `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` (for Docker Compose)
- **Backend `apps/api/.env`** (from [`apps/api/.env.example`](apps/api/.env.example)):
  - Runtime: `NODE_ENV`, `PORT` (`4000`), `API_PREFIX` (`api/v1`), `SWAGGER_PATH` (`api/docs`), `CORS_ORIGIN` (`http://localhost:3000,http://localhost:3005`)
  - Database & Encryption: `DATABASE_URL`, `JWT_SECRET`, `VIN_ENCRYPTION_KEY` (validated strictly at startup via `apps/api/src/config/env.ts`)
  - Auth & Cookies: `JWT_EXPIRES_IN_SECONDS` (`900`), `REFRESH_SESSION_TTL_DAYS` (`7`), `AUTH_COOKIE_SECURE` (`auto` | `true` | `false`), `AUTH_COOKIE_SAME_SITE` (`lax` | `strict` | `none`), `AUTH_RATE_LIMIT_TTL_MS`, `AUTH_RATE_LIMIT_MAX`, `PASSWORD_RESET_CHANNEL` (`none`)
  - Owner Bootstrap: `VEYRO_BOOTSTRAP_OWNER_EMAIL`, `VEYRO_BOOTSTRAP_OWNER_PASSWORD`, `VEYRO_BOOTSTRAP_OWNER_NAME_EN`, `VEYRO_BOOTSTRAP_OWNER_NAME_AR`
  - AI Chatbot Proxy (Stage 6, server-only): `CHATBOT_API_URL`, `CHATBOT_API_KEY`, `CHATBOT_PROVIDER_MODE` (`veyro_rag` | `openai_compatible`), `CHATBOT_AUTH_HEADER`, `CHATBOT_AUTH_SCHEME`, `CHATBOT_MODEL`, `CHATBOT_TIMEOUT_MS`, `CHATBOT_RATE_LIMIT_TTL_MS`, `CHATBOT_RATE_LIMIT_MAX`

### 3. Database Startup, Clean Migrations & Seed
```bash
pnpm install                 # Install workspace dependencies
docker compose up -d postgres  # Or ensure local PostgreSQL 16/18 is running
pnpm db:generate             # Generate Prisma Client
pnpm db:migrate              # Apply all migrations (apps/api/prisma/migrations/)
pnpm api:bootstrap-owner     # Explicitly provision an Owner account in staging/production
```

### 4. Development, Build & Verification Commands
```bash
# Start Backend + Frontend
pnpm api:dev                 # Start NestJS API watch server (http://localhost:4000/api/v1)
pnpm dev                     # Start Next.js dev server (http://localhost:3000)

# Static Quality & Production Builds
pnpm typecheck               # Next.js TypeScript check
pnpm lint                    # Workspace ESLint (--max-warnings=0)
pnpm api:typecheck           # NestJS API TypeScript check
pnpm api:build               # Compile NestJS API (apps/api/dist/)
pnpm build                   # Production Next.js build (set NEXT_PUBLIC_VEYRO_DATA_SOURCE=api for API mode)

# Automated Domain & API Integration Tests
pnpm test                    # Domain/protocol tests (tests/*.test.ts)
pnpm api:test                # Stage 2: Auth, sessions, RBAC & throttling integration tests
pnpm api:test:stage3         # Stage 3: Vehicles, AES-256-GCM VINs, scans, maintenance & reports
pnpm api:test:stage4         # Stage 4: Provider/Admin/Owner moderation, concurrency locks & public directory
pnpm api:test:stage5         # Stage 5: Live BLE scan persistence & unverified-reading contract
pnpm api:test:stage6         # Stage 6: AI chatbot gateway proxy & privacy redaction (stub upstream)
pnpm api:test:bookings-recovery # Booking ownership and lifecycle, password reset and session revocation

# Playwright Browser E2E Suites
pnpm test:e2e                # Set VEYRO_RUN_API_E2E=1 when running against NEXT_PUBLIC_VEYRO_DATA_SOURCE=api
```

- **Health Check**: `GET http://localhost:4000/api/v1/health` (checks PostgreSQL connectivity via `SELECT 1`; returns `200` or `503`).
- **OpenAPI / Swagger** (development and test): `http://localhost:4000/api/docs` (spec at `/api/docs-json`).
- For the chatbot browser suite run `node tests/chatbot-stub-accept.mjs`, then point the test API's `CHATBOT_API_URL` at `http://127.0.0.1:45466/v1/chat` and set a dummy `CHATBOT_API_KEY`.

### Password recovery and bookings

The API sends a POST to `PASSWORD_RESET_DELIVERY_URL` with a bearer token from
`PASSWORD_RESET_DELIVERY_TOKEN` and a JSON body containing `channel`, `recipient`,
`locale`, and `resetUrl`. Configure the gateway to send that link using the chosen
channel. Set `PASSWORD_RESET_WEB_ORIGIN` to the public frontend origin. The
gateway should return a 2xx response when it accepts delivery. Reset links expire
after 30 minutes and can be used once. A successful reset revokes the account's
sessions. With recovery disabled, the UI reports that recovery is unavailable.

API-mode bookings use published services, verified ownership and PostgreSQL for
the booking, address, notifications and booking messages. Payment is cash at
the workshop or after service. To test card interactions use the synthetic data
in demo mode.

### Vehicle expenses

The driver expense dashboard is available at `/en/driver/expenses` and
`/ar/driver/expenses`. Drivers can filter the totals and export the matching
records to CSV. API mode stores expenses in PostgreSQL. Apply the vehicle expense
migration with `pnpm db:migrate` before starting the updated API.

### HTTPS in production

Serve the frontend and API over HTTPS and redirect HTTP requests at the hosting
edge. The production API requires HTTPS CORS origins and secure authentication
cookies. It rejects non-HTTPS requests with HTTP 426 and sends HSTS on HTTPS.

When the edge terminates TLS, restrict the API listener to the proxy network
and set `API_TRUST_PROXY_HOPS` to the actual number of trusted hops. Ensure the
proxy overwrites client-supplied forwarded headers. Use the public HTTPS API
origin in the frontend configuration.

### Architecture & Contract Documentation
- [docs/BACKEND_STAGE1_ARCHITECTURE.md](docs/BACKEND_STAGE1_ARCHITECTURE.md)
- [docs/BACKEND_STAGE2_AUTH.md](docs/BACKEND_STAGE2_AUTH.md)
- [docs/BACKEND_STAGE3_DRIVER_AND_STAGE5_SCAN_CONTRACT.md](docs/BACKEND_STAGE3_DRIVER_AND_STAGE5_SCAN_CONTRACT.md)
- [docs/STAGE5_LIVE_BLE_INTEGRATION.md](docs/STAGE5_LIVE_BLE_INTEGRATION.md)
- [docs/STAGE6_AI_CHATBOT_INTEGRATION.md](docs/STAGE6_AI_CHATBOT_INTEGRATION.md)

---

## Deployment Prerequisites

1. **PostgreSQL 16+ Database & Migration Step**: Run `pnpm --filter @veyro/api db:migrate` (`prisma migrate deploy`) against your target PostgreSQL database before starting the API container/service. Never use `prisma db push` in production.
2. **Required Secrets**: Provide strong unique runtime values for `DATABASE_URL`, `JWT_SECRET`, and `VIN_ENCRYPTION_KEY` (32+ chars / 256-bit AES-GCM). Never reuse development fallback keys.
3. **Owner Provisioning**: Public `/auth/register` only accepts `driver` or `provider`. Provision the first production Owner via `pnpm api:bootstrap-owner` with `VEYRO_BOOTSTRAP_OWNER_EMAIL` and `VEYRO_BOOTSTRAP_OWNER_PASSWORD`.
4. **HTTPS, Cookies & CORS**: Set `NODE_ENV=production`, `AUTH_COOKIE_SECURE=true`, appropriate `AUTH_COOKIE_SAME_SITE` (`lax` for same-site subdomains or `none` if cross-site HTTPS), and explicit `CORS_ORIGIN` matching the deployed Next.js origin.
5. **Frontend Build**: Build Next.js with `NEXT_PUBLIC_VEYRO_DATA_SOURCE=api` and `NEXT_PUBLIC_VEYRO_API_URL` pointing to the deployed `/api/v1` base URL.
6. **External Service Credentials**:
   - **Chatbot**: Configure `CHATBOT_API_URL` and `CHATBOT_API_KEY` on the NestJS server only (`POST /api/v1/driver/assistant/*`).
   - **Password Recovery**: Set `PASSWORD_RESET_CHANNEL` to `smtp` or `sms` and configure the HTTPS delivery gateway and public web origin described below.
   - **Object Storage (Optional Future Upgrade)**: Current service image uploads accept validated `/images/*` assets or `<= 200 KB` inline image Data URLs stored in PostgreSQL; migrate to S3/GCS signed URLs when scaling media storage.

---

## Backend & Database Final Acceptance Matrix

| Capability / Area | Status | Verification Evidence / Dependency |
| :--- | :--- | :--- |
| Auth, Sessions, 4 Roles, Suspension & Throttling | **Passed** | `pnpm api:test` (7/7) + Playwright `stage2-api-auth.spec.ts` (role registration blocks, HttpOnly/Bearer restore, expiry/revocation, suspended denial, Admin vs Owner guard split, rate limit `429`). |
| Driver Garage, Encrypted VIN, Scans, Maintenance & Reports | **Passed** | `pnpm api:test:stage3` (3/3) + Playwright `stage3-driver-api.spec.ts` (AES-256-GCM VIN encryption, scan validation/idempotency, JSON export, print view, maintenance, cross-driver IDOR isolation). |
| Provider Onboarding, Moderation, Concurrency & Public Directory | **Passed** | `pnpm api:test:stage4` (2/2) + Playwright `stage4-acceptance-api.spec.ts` (full Provider -> Admin -> Driver publish -> `v2`/`v3` revision isolation -> concurrent `409` lock -> withdrawal `404`, suspension, category toggle, last-Owner protection, Driver privacy scoping). |
| Cross-Mode Fidelity, EN/AR Errors, Refresh & Secret Redaction | **Passed** | `NEXT_PUBLIC_VEYRO_DATA_SOURCE=api` explicit error UI without silent demo fallback; `/ar/auth` Arabic error message; deep refresh checks; API stdout/stderr scanned for zero raw VINs, passwords, JWT secrets, or API keys. |
| Code Quality & Production Builds | **Passed** | `pnpm typecheck`, `pnpm lint` (`0` warnings), `pnpm api:typecheck`, `pnpm api:build`, `pnpm test` (`9/9`), plus both `api` and `demo` Next.js production builds (`stage10-figma.spec.ts` verified in `demo` mode). |
| BLE OBD-II Protocol & Scan Save Contract | **Passed (Fixtures & Web Bluetooth API Stub)** | `pnpm test` (5/5 ELM327 fixture tests) + `pnpm api:test:stage5` + Playwright `stage5-ble-live.spec.ts` (3/3 covering unsupported browser, permission denial, disconnect, incomplete ECU, and `ble_live` PostgreSQL save). |
| Physical BLE Hardware + Test Vehicle QA | **Not Verified** | Physical Bluetooth ELM327/Veepeak OBD-II adapter and physical test vehicle were not connected in this environment; depends on pairing hardware in desktop/Android Chrome (`navigator.bluetooth`). |
| AI Chatbot Proxy & Error/Timeout Mapping | **Passed (Local HTTP Stub)** | `pnpm api:test:stage6` + Playwright `stage6-chatbot-api.spec.ts` using deterministic local HTTP stub (`chatbot-stub-accept.mjs`: EN/AR response, Ask AI scan context redaction, unauthorized `403`, timeout `504` + Retry). |
| Live Trained Chatbot Endpoint QA | **Not Verified** | Live `CHATBOT_API_URL` and `CHATBOT_API_KEY` credentials were not provisioned in this environment; live upstream quality/latency check remains pending target environment credentials. |
| Failed Items | **None (`0 Failed`)** | All automated suites and browser flows executed in this environment passed after fixes. |
For deployment on Vercel with a Supabase database, see [the deployment guide](docs/vercel-supabase.md).
