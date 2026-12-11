# VEYRO Backend Stage 2 — Real Authentication, Session Lifecycle, Guards & Ownership

This document specifies the Stage 2 authentication architecture implemented in `apps/api/` and wired into the Next.js 15 frontend (`src/`).

---

## 1. Schema & Migrations (`apps/api/prisma/`)

- **Initial migration**: `20261209000000_init` (`User`, `UserSession`, and domain tables).
- **Stage 2 auth & sessions migration**: `20261209010000_stage2_auth_sessions`
  - Adds `User.phone`, `User.passwordUpdatedAt`, `User.lastLoginAt`.
  - Adds `UserSession.revokeReason`, `UserSession.userAgent`, `UserSession.ipAddress`, `UserSession.lastUsedAt`, and composite index `UserSession_userId_revokedAt_expiresAt_idx`.

---

## 2. Authentication Design: JWT Access, Refresh Rotation, Cookies, CORS & CSRF

### 2.1 Password Hashing & Credentials
- Passwords are salted with 16 random bytes (`crypto.randomBytes(16)`) and derived via Node `crypto.scrypt` (`64`-byte key), stored as `scrypt$<saltHex>$<hashHex>`, and verified in constant time with `crypto.timingSafeEqual` (`apps/api/src/modules/auth/password.util.ts`).
- `POST /api/v1/auth/login` accepts either `email` or `@handle` (`identifier`) and rejects unknown users or invalid passwords identically with `401 INVALID_CREDENTIALS`.

### 2.2 JWT Expiry & Refresh-Session Revocation
- **Access JWT (`HS256` via `@nestjs/jwt`)**:
  - Default TTL: `JWT_EXPIRES_IN_SECONDS=900` (15 minutes).
  - Signed claims: `{ sub: userId, sid: sessionId, role, typ: "access" }`.
  - Transported in **both** the `HttpOnly` cookie `veyro_access_token` (for Next.js web clients) and the JSON body `accessToken` + `Authorization: Bearer <token>` (for Swagger / mobile / API clients).
- **Refresh Session (`UserSession` in PostgreSQL)**:
  - Default TTL: `REFRESH_SESSION_TTL_DAYS=7` (7 days).
  - Format: opaque `<sessionId>.<40-byte-random-base64url>` stored hashed with SHA-256 in `UserSession.tokenHash` (raw refresh tokens are never persisted in DB).
  - **Single-use rotation & replay protection** (`POST /api/v1/auth/refresh`): each refresh rotates `UserSession.tokenHash` and advances `lastUsedAt` / `expiresAt`. Presenting an already-rotated token immediately sets `revokedAt` (`refresh_token_mismatch`) and returns `401 SESSION_REVOKED`.
  - **Immediate revocation & suspension enforcement** (`JwtAuthGuard`): every authenticated request verifies BOTH the JWT signature/expiry AND the live `UserSession` + `User` rows in PostgreSQL (`revokedAt === null`, `expiresAt > now`, `user.active === true`, `user.suspendedAt === null`). Sign-out (`POST /api/v1/auth/logout`) sets `revokedAt` so even unexpired JWTs stop working immediately; suspending a user mid-session immediately returns `403 ACCOUNT_SUSPENDED` on their next API call.

### 2.3 Cookies, CORS & CSRF Behavior
- **Cookie attributes** (`auth.service.ts` `buildCookieOptions`):
  - `httpOnly: true` (prevents JS XSS token exfiltration)
  - `path: "/"` (shared cleanly across API prefix routes and Next.js edge `middleware.ts` checks on matching hostnames)
  - `sameSite`: configurable via `AUTH_COOKIE_SAME_SITE` (`"lax"` default; use `"none"` with HTTPS in separate-domain deployments)
  - `secure`: configurable via `AUTH_COOKIE_SECURE` (`"auto"` -> `true` in `production`, `false` in `development`/`test` HTTP localhost; forced `true` when `sameSite=none`)
  - **Deployment topology note**: In local/same-site setups (`localhost:3005` <-> `localhost:4000`, or `127.0.0.1:3100` <-> `127.0.0.1:4100`), hostnames must match (`localhost` vs `127.0.0.1` do not share cookies) so Next.js `middleware.ts` sees `veyro_access_token` / `veyro_refresh_token` directly. In cross-domain production (`app.veyro.com` + `api.veyro.com`), configure `AUTH_COOKIE_SAME_SITE=none` and `AUTH_COOKIE_SECURE=true`, and note Next.js client `AuthGuard` also enforces `GET /api/v1/auth/me` even when edge middleware sits on a separate apex host.
- **CORS (`apps/api/src/main.ts`)**:
  - Strictly allowlists origins from `CORS_ORIGIN` (`credentials: true`, explicit `Authorization`, `Content-Type`, `X-VEYRO-Client` headers). Wildcard `*` is never used.
- **CSRF defense (`JwtAuthGuard.assertAllowedCookieOrigin`)**:
  - Combines `SameSite=Lax` cookies + strict CORS + server-side `Origin`/`Referer` verification against `CORS_ORIGIN` for state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) whenever authentication relies on cookies rather than `Authorization: Bearer`.

### 2.4 Rate Limiting & Password Recovery State
- Auth mutation endpoints (`register`, `provider-onboarding`, `login`, `refresh`, `forgot-password`) are protected by `AuthThrottlerGuard` (`@nestjs/throttler`, configured via `AUTH_RATE_LIMIT_TTL_MS` and `AUTH_RATE_LIMIT_MAX`), returning `429 RATE_LIMIT_EXCEEDED`.
- `GET /api/v1/auth/capabilities` reports `passwordRecovery.available` based on `PASSWORD_RESET_CHANNEL` (`none` by default -> `false`, and `POST /api/v1/auth/forgot-password` returns `501 PASSWORD_RESET_UNAVAILABLE`). The frontend `/[locale]/auth` `"Forgot Password?"` screen renders this honest unavailable state when no delivery channel is configured instead of simulating OTP delivery.

---

## 3. Public Registration vs Provider Onboarding vs First-Owner Bootstrap

- **Allowed public roles**: `POST /api/v1/auth/register` permits only `"driver"` (default) or `"provider"`. Submitting `"admin"` or `"owner"` is explicitly rejected with `403 PRIVILEGED_ROLE_FORBIDDEN`.
- **Provider registration & approval separation**: `POST /api/v1/auth/register` (`role: "provider"`) and `POST /api/v1/auth/provider-onboarding` create the `User`, `ProviderProfile`, and `ProviderApplication` (`draft` or `submitted`) and issue an active session immediately. Workshop approval (`onboardingStatus`) governs public marketplace visibility and verification status badges, never authentication into `/provider`.
- **First Owner Bootstrap (`apps/api/src/scripts/bootstrap-owner.ts`)**:
  - Public registration cannot create an `owner` or `admin`.
  - In production or fresh databases without dev fixtures, provision the first Owner explicitly:
    ```powershell
    $env:VEYRO_BOOTSTRAP_OWNER_EMAIL="owner@veyro.local"
    $env:VEYRO_BOOTSTRAP_OWNER_PASSWORD="YourStrongOwnerPassword123!"
    $env:VEYRO_BOOTSTRAP_OWNER_NAME_EN="Tarek El-Masry"
    pnpm api:bootstrap-owner
    ```
  - The script rejects short passwords (`< 12` chars in `production`, `< 8` in dev/test), refuses to escalate an existing non-owner account, refuses creating duplicate Owners unless `--allow-additional` is passed, and records an immutable `owner.bootstrapped` `AuditEvent`.

---

## 4. How Later Modules (Stage 3+) Obtain the Authenticated Account & Enforce Ownership

1. **Global Default-Deny Guards (`apps/api/src/app.module.ts`)**:
   - `JwtAuthGuard` runs globally on every NestJS route unless `@Public()` is explicitly placed on a controller/handler.
   - `RolesGuard` runs globally next and enforces `@Roles(...UserRole[])` metadata at class or handler level (`403 FORBIDDEN_ROLE` on mismatch).
2. **Reading the Authenticated Actor in Controllers & Services**:
   - Inject the verified DB-backed account in any controller parameter using `@CurrentUser() actor: AuthenticatedAccount`:
     ```ts
     @Roles(UserRole.driver)
     @Controller("driver/vehicles")
     export class VehiclesController {
       @Get(":id")
       findOne(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string) {
         return this.vehiclesService.findOwnedVehicle(actor, id);
       }
     }
     ```
   - Notice `AuthenticatedAccount` is populated from live PostgreSQL `User` + `UserSession` + primary `ProviderProfile` (`id`, `role`, `permissions`, `providerProfileId`, `onboardingStatus`, `sessionId`), **never trusting client-supplied `userId`, `ownerUserId`, or `role` fields**.
3. **Enforcing Resource Ownership (IDOR Prevention)**:
   - For collections/queries, always filter Prisma `where` clauses by `ownerUserId: actor.id` (or `driverUserId: actor.id`).
   - For single-record reads or mutations, either query by `{ id, ownerUserId: actor.id }` or fetch by `id` and call `assertResourceOwnership(actor, record.ownerUserId)` imported from `apps/api/src/modules/auth/auth.types.ts` (throws `403 RESOURCE_OWNERSHIP_FORBIDDEN` cleanly).
   - For provider-owned resources (`ProviderProfile`, `ProviderService`, `ServiceRevision`), scope queries by both `ownerUserId: actor.id` and verified `providerProfileId`.
