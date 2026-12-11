# VEYRO Signed-In Frontend — Stage 1 Architecture & Planning

This document defines the Stage 1 frontend foundation for **VEYRO** (vehicle management, OBD-II diagnostics, and automotive service discovery in Egypt). It is designed so a university student team can extend screens stage by stage without restructuring the app.

---

## 1. Route Structure

All signed-in routes live under a localized prefix (`/[locale]` where `locale` is `en` or `ar`). `src/middleware.ts` redirects `/` and unprefixed paths to `/en/...` while preserving sub-paths.

| Route | Shell / Purpose | Stage 1 Status |
| :--- | :--- | :--- |
| `/[locale]` | **Dev Entry Point**: Role/shell launcher, 4-role summary, UI state & token preview | Built |
| `/[locale]/driver` | **Driver App**: Selected vehicle switcher, latest known OBD-II scan status, prominent `Start Scan` flow | Built (dashboard shell) |
| `/[locale]/driver/*` | Upcoming Driver screens (`vehicles`, `scans`, `workshops`, `assistant`, `settings`) | Indicated as `Soon` in nav |
| `/[locale]/provider` | **Provider Workspace**: Desktop sidebar, KPI summary, readable service intake table, mobile drawer | Built (intake shell) |
| `/[locale]/provider/*` | Upcoming Provider/Owner screens (`schedule`, `diagnostics`, `catalog`, `team`, `settings`) | Indicated as `Soon` in nav |
| `/[locale]/admin` | **Admin Panel**: Desktop sidebar, platform KPIs, workshop verification queue table, mobile drawer | Built (operations shell) |
| `/[locale]/admin/*` | Upcoming Admin screens (`verifications`, `users`, `dtc-catalog`, `audit`, `settings`) | Indicated as `Soon` in nav |

---

## 2. Role Model (4 Roles)

| Role | Primary Responsibilities | Frontend Surface |
| :--- | :--- | :--- |
| **Driver** | Manages personal vehicles, pairs OBD-II adapter, runs scans, reviews DTCs, discovers workshops in Egypt, chats with AI Mechanic | `/[locale]/driver` |
| **Provider** | Workshop staff / technicians managing bay schedule, reviewing shared driver OBD-II snapshots, updating service status | `/[locale]/provider` |
| **Owner** | Business owner overseeing multi-branch workshop settings, technician permissions, service pricing, and payouts | Extends `/[locale]/provider` in Stage 3+ (with role-gated navigation) |
| **Admin** | Platform operator verifying Egyptian workshops, curating DTC knowledge base, monitoring gateway health & audit logs | `/[locale]/admin` |

---

## 3. Stage Order

1. **Stage 1 (Current)**: Next.js 15 + React 19 + strict TypeScript foundation, design tokens (`src/app/globals.css`), EN/AR RTL-ready localization, shared UI primitives (`src/components/ui/`, `src/components/shared/`), Driver/Provider/Admin shells, Dev Entry Point, and typed mock fixtures.
2. **Stage 2 — Auth & Driver Core**:
   - Session/JWT integration with NestJS auth endpoints + role-based route protection in `middleware.ts` / server layouts.
   - Driver vehicle CRUD (`/driver/vehicles`), OBD-II scan workflow & history (`/driver/scans`), Egypt workshop discovery (`/driver/workshops`), and AI Mechanic API adapter (`/driver/assistant`).
3. **Stage 3 — Provider & Owner Operations**:
   - Real service booking lifecycle (`Awaiting Bay` -> `In Bay` -> `Completed`), technician assignment, service catalog/pricing, and Owner multi-branch & staff role gating.
4. **Stage 4 — Admin Governance & Production Hardening**:
   - Workshop verification document review, DTC catalog administration, audit logs, and full end-to-end tests against NestJS + PostgreSQL + Prisma.

---

## 4. Frontend Boundaries

- **Public Landing Page**: Hosted externally; this repository owns only the signed-in application (`/[locale]/*`). Auth redirect hooks will link back to the landing/sign-in URL in Stage 2.
- **AI Chatbot**: Existing external service; Stage 2+ connects through a thin client/server adapter (e.g., `src/lib/api/assistant.ts`) rather than embedding LLM logic inside UI components.
- **Backend API (NestJS + PostgreSQL + Prisma)**:
  - Domain contracts live in `src/types/veyro.ts`.
  - Stage 1 fixtures live exclusively in `src/data/mock/stage1-fixtures.ts`.
  - In Stage 2+, create `src/lib/api/` fetchers returning the same domain types (or mapped DTOs) so shells and shared components remain unchanged.
- **Bilingual & RTL Rules**:
  - Never use physical directional utilities (`ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left`, `text-right`). Always use CSS logical properties (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`, `text-end`).
  - Keep `src/i18n/dictionaries/en.ts` and `ar.ts` structurally identical; TypeScript enforces key parity during `pnpm typecheck`.
