# VEYRO Backend Stage 1 — Frontend Inspection, ERD & API Foundation

This document captures the pre-implementation audit of the existing VEYRO frontend, resolves discrepancies between legacy docs and the actual codebase, defines the relational PostgreSQL + Prisma ERD (including how the Provider extension adapts the original capstone proposal schema), and specifies the Stage 1 NestJS API and Stage 2 integration contracts.

---

## 1. Frontend Inspection: Implemented Screens, Actions & Contracts

### 1.1 Implemented Routes Inventory

| Area | Implemented Route(s) | Main Component(s) | Data Contracts & Actions Required |
| :--- | :--- | :--- | :--- |
| **Splash & Onboarding** | `/[locale]` | `DevEntryView` | Localized brand splash + 3-slide onboarding (`veyro:onboarding_seen` local flag), routes into `/auth` or `/driver`. |
| **Consumer Auth** | `/[locale]/auth` | `AuthEntryView` | Single-role consumer sign-in/register/OTP (`DemoUser` role `driver`), demo account quick sign-in, dataset reset (`authService`, `consumerAuthExtras`, `demoStoreService`). |
| **Admin Portal Auth** | `/[locale]/admin/login` | `AdminLoginView` | Dedicated staff sign-in separated from customer UI (`admin` and `owner` roles only). |
| **Driver Home** | `/[locale]/driver` | `DriverDashboard` | Active booking banner, `EXPLORE` shortcuts, `ConsumerServicePackage` catalog, `MechanicProfileRecord` nearby list (`mechanicDirectoryService`, `consumerBookingService`). |
| **Driver Garage** | `/[locale]/driver/vehicles`, `/new`, `/[vehicleId]`, `/[vehicleId]/edit` | `DriverGarageView`, `VehicleForm`, `DriverVehicleDetailView` | Vehicle CRUD (`VehicleRecord`, `VehicleInput`), active vehicle selection, scan history per vehicle, cascade delete confirmation (`driverService`). |
| **OBD-II Diagnostics** | `/[locale]/driver/scans`, `/[scanId]` | `DriverDiagnosticsHub`, `SimulatorPanel`, `BlePanel`, `ManualUploadPanel`, `DriverScanResultView` | Guided connection modes, symptom guidance, interactive simulator, Web Bluetooth read-only adapter, manual/JSON/CSV import, idempotent `SaveDiagnosticScanInput` via `clientRequestId`. |
| **Maintenance** | `/[locale]/driver/maintenance` | `DriverMaintenanceView` | Vehicle-scoped `MaintenanceRecord` & `MaintenanceReminder` CRUD, reminder completion, local record deletion. |
| **Reports & Print** | `/[locale]/driver/reports`, `/[scanId]` | `DriverReportsView`, `DriverReportDetailView` | Owned scan report list, JSON export (`ScanReportExportPayload`), printable `@media print` sheet, AI chat handoff flag (`allowAiDiagnosticHandoff`). |
| **Directory & Map** | `/[locale]/driver/workshops`, `/[serviceId]` | `DriverServicesDirectory`, `MechanicPinMap`, `DriverServiceDetailView` | Mechanic search & map pins + `PublicServiceListing` directory showing **only** `published` services with `approvedRevisionId`, active category, and non-suspended approved provider. |
| **Bookings & Tracking** | `/[locale]/driver/bookings`, `/new`, `/[bookingId]` | `DriverBookingsView`, `BookingWizard`, `DriverBookingDetailView` | 6-step booking flow (`ConsumerBookingRecord`), live status timeline, reschedule, cancellation with reason, receipt print/JSON, 1–5 star rating. |
| **Messages & AI Chat** | `/[locale]/driver/assistant` | `DriverChatView` | 1-on-1 mechanic/support threads (`ChatThreadRecord`), FAQ support tab, contextual AI handoff (`?scanId=`) using demo responses (external LLM out of Stage 1 scope). |
| **Driver Account** | `/[locale]/driver/account` | `DriverAccountView` | Profile edit, `SavedAddressRecord`, `SavedPaymentCardRecord` (demo last-4), `UserNotificationRecord`, `DriverPreferences` (locale, distance unit, OBD protocol), theme toggle, Sign Out. |
| **Provider Workspace** | `/[locale]/provider`, `/onboarding`, `/profile`, `/services`, `/services/new`, `/services/[id]/edit`, `/services/[id]/review` | `ProviderWorkspace`, `ProviderOnboardingView`, `ProviderProfileView`, `ProviderServicesListView`, `ProviderServiceEditor`, `ProviderServiceReviewView` | Onboarding application (`ProviderApplication`), editable `ProviderProfile`, `ProviderService` + immutable `ServiceRevision` snapshots, submit/resubmit/withdraw/unpublish, live booking dispatch (`providerService`, `consumerBookingService`). |
| **Admin & Owner** | `/[locale]/admin`, `/applications/*`, `/providers/*`, `/moderation/*`, `/users/*`, `/categories`, `/knowledge`, `/settings`, `/audit`, `/governance` | `AdminPanel` + `components/features/admin/*`, `OwnerGovernanceView` | Review applications, suspend/reactivate providers, moderate service revisions (`approve`/`changes_requested`/`suspend`) with optimistic `expectedUpdatedAt` lock (`409 Conflict`), manage categories, DTC knowledge base, user statuses, operational vs Owner settings, privileged roles, immutable `AuditEvent` log. |

---

## 2. Discrepancies Between Existing Docs and Actual Code

1. **`Owner` Role Scope (`docs/STAGE_1_PLANNING.md` vs actual code)**:
   - *Legacy doc claim*: `Owner` was planned as a workshop business owner extending `/[locale]/provider`.
   - *Actual implementation* (`src/lib/auth/permissions.ts`, `src/app/[locale]/admin/governance/page.tsx`): `owner` is **Platform Super-Admin** with full `admin:*` permissions plus `owner:manage_roles` and `owner:manage_settings`. `canAccessRouteFamily("owner", "provider")` returns `false` (though `usr_own_tarek` owns demo profiles `prv_prof_maadi` and `prv_prof_alex` in seed data).
2. **Fixture Path & `Soon` Nav Labels (`docs/STAGE_1_PLANNING.md` vs actual code)**:
   - *Legacy doc claim*: Listed `/driver/*`, `/provider/*`, `/admin/*` as upcoming (`Soon`) and cited `src/data/mock/stage1-fixtures.ts`.
   - *Actual implementation*: All workspace sub-routes exist and use `src/lib/data/seed.ts`, `src/lib/data/stage10-seed.ts`, `src/lib/data/store.ts`, `src/lib/data/rules.ts`, `src/lib/data/services.ts`, and `src/lib/data/consumer-services.ts`.
3. **Consumer Entry & Auth Isolation (`README.md` vs Stage 10 code)**:
   - *Legacy doc claim*: Described `/[locale]` as a `Dev Entry` page with 6 passwordless demo accounts and Provider Onboarding tab on `/[locale]/auth`.
   - *Actual implementation*: `/[locale]` is the Brand Splash + 3-slide Onboarding; `/[locale]/auth` exposes consumer single-user Sign In / Register / OTP; `/[locale]/admin/login` isolates Admin & Owner login; `middleware.ts` separates redirects (`/admin/*` -> `/admin/login`, `/driver/*` & `/provider/*` -> `/auth`).
4. **Capstone Proposal (`SUT-FET-2026-VEYRO`) vs Provider Extension**:
   - *Proposal baseline*: Defined 15 relational tables focused on Driver, Garage, OBD Scans/DTCs, Maintenance, static Egyptian Workshop/EV POIs, RAG AI Chat, and Admin DTC Knowledge/Audit — explicitly excluding vendor portals and bookings.
   - *Codebase extension*: Added full Provider onboarding, workshop profiles, multi-revision moderated service publishing (`ServiceRevision` + `ServiceModerationRecord`), admin category curation, and consumer booking/mechanic dispatch flows.

---

## 3. Relational Database ERD (PostgreSQL + Prisma)

### 3.1 How the Provider Extension Affects the Original Proposal Schema

- **Replaced static POI-only workshop listings** with normalized `provider_profiles` (`ownerUserId`, `onboardingStatus`, `suspended`) and `provider_applications` (`commercialRegRef` unique reference).
- **Introduced split live-vs-draft service publication** across three tables:
  1. `provider_services` (mutable ownership container tracking `status`, `current_revision_id`, and `approved_revision_id`),
  2. `service_revisions` (append-only versioned snapshots enforcing unique `(service_id, version)` so editing or resubmitting v3 **never mutates** the live v2 seen by Drivers),
  3. `service_moderations` (moderation decision records linking each submitted revision to reviewer notes and timestamps).
- **Added `service_categories`** (unique `slug`) referenced by both `provider_profiles.primary_category_id` and `provider_services.category_id` so disabling a category suppresses its published directory entries atomically.
- **Extended bookings** (`consumer_bookings`) to reference `driver_user_id`, `vehicle_id`, optional `provider_profile_id`, and service snapshot fields cleanly without altering core OBD diagnostic tables.

### 3.2 Entity-Relationship Diagram

```mermaid
erDiagram
    User ||--o{ UserSession : "has sessions"
    User ||--o| DriverPreference : "configures"
    User ||--o{ Vehicle : "owns"
    User ||--o{ DiagnosticScan : "owns"
    User ||--o{ MaintenanceRecord : "logs"
    User ||--o{ MaintenanceReminder : "schedules"
    User ||--o{ ProviderProfile : "owns"
    User ||--o{ ProviderApplication : "submits"
    User ||--o{ ProviderService : "owns"
    User ||--o{ ConsumerBooking : "books"
    User ||--o{ AuditEvent : "actors"

    Vehicle ||--o{ DiagnosticScan : "has history"
    DiagnosticScan ||--o{ DiagnosticScanCode : "contains DTCs"
    Vehicle ||--o{ MaintenanceRecord : "tracks"
    Vehicle ||--o{ MaintenanceReminder : "reminds"
    Vehicle ||--o{ ConsumerBooking : "serviced in"

    ServiceCategory ||--o{ ProviderProfile : "primary category"
    ServiceCategory ||--o{ ProviderService : "categorizes"

    ProviderProfile ||--o{ ProviderApplication : "evaluated via"
    ProviderProfile ||--o{ ProviderService : "offers"
    ProviderProfile ||--o{ ConsumerBooking : "fulfills"

    ProviderService ||--o{ ServiceRevision : "snapshots"
    ProviderService ||--o{ ServiceModeration : "moderated via"
    ServiceRevision ||--o{ ServiceModeration : "reviewed in"
```

### 3.3 Ownership, Uniqueness & Concurrency Rules

- **Strict Ownership (`IDOR` Prevention)**:
  - `vehicles`, `diagnostic_scans`, `maintenance_records`, `maintenance_reminders`, `driver_preferences`, `consumer_bookings` are strictly scoped by `owner_user_id` / `driver_user_id`.
  - `provider_profiles`, `provider_applications`, `provider_services` are strictly scoped by `owner_user_id`.
- **Uniqueness Constraints**:
  - `users.handle`, `users.email` (nullable unique)
  - `user_sessions.token_hash`
  - `diagnostic_scans (owner_user_id, client_request_id)` (prevents duplicate scan saves on double-submit/retry)
  - `provider_applications.commercial_reg_ref`
  - `service_categories.slug`
  - `service_revisions (service_id, version)`
  - `diagnostic_knowledge_entries.code`
  - `consumer_bookings.booking_number`
- **Optimistic Concurrency & Invariants**:
  - Moderation endpoints verify `updatedAt` / snapshot version to return `409 Conflict` on stale admin decisions.
  - At least one active `owner` user must always remain; self-demotion and self-suspension of the active Owner are rejected (`409` / `400`).

---

## 4. Architecture: NestJS API & Frontend Data Source Boundary

### 4.1 Backend Structure (`apps/api/`)

- **Framework**: NestJS 11 + TypeScript strict mode + Prisma ORM (`PostgreSQL`).
- **API Prefix & Docs**: Global versioned prefix `/api/v1` (configurable via `API_PREFIX`), interactive Swagger/OpenAPI at `/api/docs` and JSON schema at `/api/docs-json`.
- **Environment Validation**: Zod schema in `apps/api/src/config/env.ts` validates `NODE_ENV`, `PORT`, `API_PREFIX`, `CORS_ORIGIN`, `DATABASE_URL`, and `JWT_SECRET` on startup (`fail-fast` with exact missing/invalid field messages).
- **Request Validation & Errors**: Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) and global `HttpExceptionFilter` emitting uniform bilingual-ready JSON error payloads:
  ```json
  {
    "statusCode": 400,
    "error": "BAD_REQUEST",
    "message": "Validation failed",
    "localizedMessage": {
      "en": "Validation failed",
      "ar": "تعذر التحقق من صحة البيانات المرسلة"
    },
    "details": [],
    "path": "/api/v1/...",
    "timestamp": "2026-12-09T00:00:00.000Z"
  }
  ```
- **Stage 1 Modules**: `PrismaModule`, `HealthModule` (`GET /api/v1/health` checking live PostgreSQL `SELECT 1`), plus modular skeletons for `AuthModule`, `DriverModule`, `ProviderModule`, `AdminModule`, `PublicDirectoryModule`, and `AuditModule`.

### 4.2 Frontend Demo vs HTTP API Switching (`src/lib/data/`)

- **Configuration**:
  - `NEXT_PUBLIC_VEYRO_DATA_SOURCE`: `"demo"` (default) or `"api"`.
  - `NEXT_PUBLIC_VEYRO_API_URL`: e.g. `http://localhost:4000/api/v1` when using `"api"` mode.
- **Boundary Implementation**:
  - `src/lib/data/repository-mode.ts` exposes `getDataSourceMode()`, `isApiMode()`, and `getApiBaseUrl()`.
  - `src/lib/data/http-client.ts` wraps `fetch` with credential cookies (`credentials: "include"`), timeout handling, and strict error mapping into `DataLayerError` (`UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `VALIDATION`).
  - **Strict Failure Rule**: When `NEXT_PUBLIC_VEYRO_DATA_SOURCE=api`, operations **never fall back silently** to `localStorage` demo data; unreachable APIs or non-2xx responses throw explicit `DataLayerError` surfaced cleanly in the UI.

---

## 5. Stage 2 API Contracts Preview

| Domain | Endpoints to Implement in Stage 2 | Expected Auth / Guards |
| :--- | :--- | :--- |
| **Health** *(Implemented Stage 1)* | `GET /api/v1/health` | Public (`200` / `503`) |
| **Auth & Sessions** | `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me` | Public + `JwtAuthGuard` |
| **Driver Garage & Prefs** | `GET/POST /api/v1/driver/vehicles`, `GET/PATCH/DELETE /api/v1/driver/vehicles/:id`, `PUT /api/v1/driver/active-vehicle`, `GET/PATCH /api/v1/driver/preferences` | `RolesGuard('driver')` + owner scope |
| **Diagnostics & Reports** | `GET/POST /api/v1/driver/scans`, `GET /api/v1/driver/scans/:id`, `GET /api/v1/driver/reports`, `GET /api/v1/driver/reports/:scanId/export` | `RolesGuard('driver')` + idempotency on `clientRequestId` |
| **Maintenance** | `GET/POST/PATCH/DELETE /api/v1/driver/maintenance/records`, `.../reminders`, `POST .../reminders/:id/complete` | `RolesGuard('driver')` + vehicle ownership |
| **Bookings** | `GET/POST /api/v1/driver/bookings`, `GET /api/v1/driver/bookings/:id`, `POST .../cancel`, `POST .../reschedule`, `POST .../rate` | `RolesGuard('driver')` |
| **Public Directory** | `GET /api/v1/public/services`, `GET /api/v1/public/services/:id` | Public (filters `published` + approved/active) |
| **Provider Workspace** | `POST /api/v1/provider/onboarding`, `GET/PATCH /api/v1/provider/profile`, `GET/POST/PATCH /api/v1/provider/services`, `POST .../submit`, `POST .../resubmit`, `POST .../unpublish`, `PATCH /api/v1/provider/bookings/:id/status` | `RolesGuard('provider')` + `ownerUserId` |
| **Admin & Owner** | `GET/POST /api/v1/admin/applications/:id/review`, `GET/POST /api/v1/admin/moderation/:id/review`, `POST /api/v1/admin/services/:id/withdraw`, `GET/POST/PATCH /api/v1/admin/categories`, `GET/POST/PATCH /api/v1/admin/dtc-knowledge`, `PATCH /api/v1/admin/users/:id/status`, `PATCH /api/v1/owner/users/:id/role`, `PATCH /api/v1/owner/settings`, `GET /api/v1/admin/audit` | `RolesGuard('admin', 'owner')` / `RolesGuard('owner')` |
