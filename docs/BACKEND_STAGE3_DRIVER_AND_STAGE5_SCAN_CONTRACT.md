# VEYRO Backend Stage 3 — Driver Garage, VIN Encryption, Maintenance, Reports & Stage 5 Scan Contract

This document covers the Stage 3 Driver domain APIs in `apps/api/src/modules/driver/` and defines the normalized scan contract that **Stage 5 hardware BLE/OBD-II adapters** will reuse without breaking existing scan history, validation, or reports.

---

## 1. Stage 3 Migration & Encrypted VIN Storage

- **Migration**: `20261209020000_stage3_driver_garage_scans_maintenance`
  - Adds `ScanVerificationStatus` (`simulated` | `user_reported` | `device_unverified`).
  - Adds `Vehicle.vinKeyVersion` (`Int @default(1)`).
  - Adds `DiagnosticScan.scannedAtIso`, `DiagnosticScan.verificationStatus`, `DiagnosticScan.readingsJson`, and indexes `DiagnosticScan_ownerUserId_createdAt_idx` and `MaintenanceRecord_vehicleId_serviceDateIso_idx`.
- **Encrypted VIN Handling (`apps/api/src/modules/driver/vin-crypto.util.ts`)**:
  - Controlled by `VIN_ENCRYPTION_KEY` (minimum 32 characters, validated fail-fast by Zod in `apps/api/src/config/env.ts`; never committed to git).
  - Derived 32-byte key (`SHA-256` over `VIN_ENCRYPTION_KEY`) encrypts normalized uppercase VINs using `aes-256-gcm` + 12-byte random IV (`v1:<ivHex>:<authTagHex>:<ciphertextHex>`) into `Vehicle.vinEncrypted`.
  - API responses expose only `vinMasked` (e.g. `1HGC-****-4352`). `vinEncrypted` is never serialized into responses or `AuditEvent` summaries.
- **Vehicle History Policy on Removal (`DELETE /api/v1/driver/vehicles/:id`)**:
  - Verifies `assertResourceOwnership(actor, vehicle.ownerUserId)`.
  - Counts linked `DiagnosticScan`, `MaintenanceRecord`, and `MaintenanceReminder` rows, deletes the vehicle (cascading linked history), reassigns `User.activeVehicleId` to the next remaining owned vehicle (or `null`), logs `driver.vehicle_removed` in `AuditEvent`, and returns `{ removedVehicleId, removedScanCount, removedMaintenanceRecordCount, removedMaintenanceReminderCount, nextActiveVehicleId }`.

---

## 2. Driver Garage, Maintenance & Reports Endpoints

All `/api/v1/driver/*` endpoints require an authenticated non-suspended `driver` session (`@Roles(UserRole.driver)` + `JwtAuthGuard`) and enforce strict ownership via `assertResourceOwnership` (never accepting client `ownerUserId`).

| Area | Endpoints | Notes |
| :--- | :--- | :--- |
| **Workspace & Prefs** | `GET /api/v1/driver/workspace`, `PATCH /api/v1/driver/preferences` | Active vehicle resolution, owned vehicles + latest scan summaries, localized prefs. |
| **Vehicles** | `GET/POST /api/v1/driver/vehicles`, `GET/PATCH/DELETE /api/v1/driver/vehicles/:id`, `PUT /api/v1/driver/active-vehicle`, `PUT /api/v1/driver/vehicles/:id/active` | Enforces `maxVehiclesPerDriver` (`409` on overflow), AES-256-GCM VIN storage, cascade delete. |
| **Scans** | `GET/POST /api/v1/driver/scans`, `POST /api/v1/driver/scans/import`, `GET /api/v1/driver/scans/:id` | Distinct `sourceType` (`simulator`, `manual`, `upload_json`, `upload_csv`, `ble_live`, `ble_simulated`), idempotency via `(ownerUserId, clientRequestId)`. |
| **Maintenance** | `GET /api/v1/driver/maintenance`, `POST/PATCH/DELETE /api/v1/driver/maintenance/records`, `POST/PATCH/DELETE /api/v1/driver/maintenance/reminders`, `POST /api/v1/driver/maintenance/reminders/:id/complete` | Enforces vehicle ownership, valid `YYYY-MM-DD` dates, and strict mileage vs date triggers. |
| **Reports** | `GET /api/v1/driver/reports`, `GET /api/v1/driver/reports/:scanId/export` | Returns authorized driver scan reports (`1.0` JSON export); preserves `@media print` / browser PDF flow on `/[locale]/driver/reports/[scanId]`. |

---

## 3. Normalized Diagnostic Scan Contract (Reused by Stage 5 Hardware Integration)

Stage 5 Web Bluetooth / ELM327 / OBD-II adapter ingestion **reuses `POST /api/v1/driver/scans` unchanged** by submitting `sourceType: "ble_live"` (or `"ble_simulated"` during demo emulation).

### 3.1 Request Payload (`CreateDiagnosticScanDto`)
```json
{
  "vehicleId": "veh_drv1_elantra",
  "sourceType": "ble_live",
  "isSimulated": false,
  "adapterName": "Veepeak OBDCheck BLE+",
  "clientRequestId": "ble_1796771000_ab12",
  "scenarioId": null,
  "rpm": 790,
  "batteryVoltage": "13.9 V",
  "coolantTempC": 88,
  "codes": [
    {
      "code": "P0300",
      "severity": "warning",
      "description": "Random or multiple cylinder misfire detected"
    }
  ]
}
```

### 3.2 Server-Side Validation, Idempotency & Verification Rules
1. **Payload Size & Bounds**:
   - Express JSON body limit: `300 KB` (`413` on oversized requests).
   - Raw JSON/CSV import (`POST /api/v1/driver/scans/import`): `256 KB` (`262,144` bytes) max (`400 PAYLOAD_TOO_LARGE`).
   - `codes`: maximum `100` unique SAE J2012 codes matching `/^[PCBU][0-9A-F]{4}$/` (`400` on invalid or duplicate DTC entries).
   - Readings with explicit units (`readingsJson` / `readings`):
     - `rpm`: integer `0..15000` (`unit: "rpm"`)
     - `coolantTempC`: integer `-40..215` (`unit: "°C"`)
     - `batteryVoltage`: numeric `0..60` normalized to `"<x.y> V"` (`unit: "V"`)
2. **Idempotency**:
   - Unique index `(ownerUserId, clientRequestId)` + transactional `P2002` conflict recovery ensures duplicate submissions or retries from unstable BLE/mobile links create strictly **one** `DiagnosticScan` record.
3. **Immutability & Ownership**:
   - Global `ValidationPipe` (`forbidNonWhitelisted: true`) rejects `ownerUserId`, `userId`, or `verificationStatus` if sent by a client.
   - No update endpoint exists to reassign a saved scan's `ownerUserId` or `vehicleId`.
4. **Source vs Verification Separation**:
   - `sourceType` records the capture mechanism (`simulator`, `manual`, `upload_json`, `upload_csv`, `ble_live`, `ble_simulated`).
   - `verificationStatus` is derived strictly server-side from `sourceType`:
     - `simulator` / `ble_simulated` -> `"simulated"` (`isSimulated: true`)
     - `manual` / `upload_json` / `upload_csv` -> `"user_reported"` (`isSimulated: false`)
     - `ble_live` -> `"device_unverified"` (`isSimulated: false`)
   - Recording `sourceType: "ble_live"` preserves the adapter lineage without asserting independent cryptographic or workshop verification; Stage 5 must preserve this distinction.
