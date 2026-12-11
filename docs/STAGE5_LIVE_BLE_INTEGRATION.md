# VEYRO Stage 5 — Live BLE OBD-II Integration

Stage 5 enables read-only OBD-II diagnostics over browser **Web Bluetooth (`navigator.bluetooth`)** for supported ELM327 BLE adapters while persisting normalized snapshots once against an owned vehicle via the Stage 3 `POST /api/v1/driver/scans` API contract.

---

## 1. Supported Adapter Profiles & GATT Interface

- **Primary Profile (`veepeak_fff0` — Veepeak OBDCheck BLE / BLE+ & Standard ELM327 BLE Bridge)**:
  - **Primary GATT Service**: `0000fff0-0000-1000-8000-00805f9b34fb` (`FFF0`)
  - **RX Notify (Adapter -> Browser)**: `0000fff1-0000-1000-8000-00805f9b34fb` (`FFF1`, `NOTIFY`)
  - **TX Write (Browser -> Adapter)**: `0000fff2-0000-1000-8000-00805f9b34fb` (`FFF2`, `WRITE` / `WRITE WITHOUT RESPONSE`)
- **Secondary Shared UART Profile (`elm327_ffe0` — Generic / HM-10 / Vgate)**:
  - **Primary GATT Service**: `0000ffe0-0000-1000-8000-00805f9b34fb` (`FFE0`)
  - **Shared Notify/Write Characteristic**: `0000ffe1-0000-1000-8000-00805f9b34fb` (`FFE1`)
- **Auto-Detect (`auto_elm327`, default)**:
  - Probes `FFF0`, `FFE0`, and ISSC Transparent UART (`49535343-fe7d-4ae5-8fa9-9fafd205e455`).

---

## 2. Official Web Bluetooth Requirements (Verified against MDN Web Docs)

1. **Secure Context**: Available only in HTTPS origins (or loopback `http://localhost` / `http://127.0.0.1` for local development). Checked explicitly via `getWebBluetoothCapability()`.
2. **User Gesture**: `navigator.bluetooth.requestDevice()` must be called directly from a user click/tap gesture.
3. **Browser Compatibility**:
   - **Supported**: Desktop & Android Chromium browsers (Chrome 92+, Desktop Edge 92+, Opera, Samsung Internet).
   - **Unsupported**: Mozilla Firefox, macOS/iOS Safari, and all iOS WebKit browsers.
4. **Alternatives Always Preserved**: When Web Bluetooth is unsupported, in an insecure context, or denied permission, `BlePanel` exposes one-click access to **OBD Simulator**, **Manual / File Import**, and **Simulated BLE Demo**.

---

## 3. Strictly Read-Only Command Policy & Scan Normalization

- **Read-Only Whitelist (`src/lib/diagnostics/elm327-protocol.ts`)**:
  - Allowed commands: `ATZ`, `ATE0`, `ATL0`, `ATS0`, `ATH0`, `ATSP0`, `ATRV`, `0100` (supported PIDs), `0105` (coolant temperature), `010C` (engine RPM), and `03` (stored DTCs).
  - Any Mode `04` (clear fault codes) or write command is blocked by `assertReadOnlyObdCommand` before touching GATT.
- **Unavailable Readings vs Zero Readings**:
  - Unsupported or `NO DATA` PIDs remain `null` and are omitted from `POST /api/v1/driver/scans` (`readings` JSON omits missing fields instead of coercing to `0 °C`), and UI/report cards label them explicitly as **Unavailable** (`غير متاح`).
- **Live Telemetry vs Saved Snapshot**:
  - Live GATT polling renders inside a **Live Hardware Telemetry (Unsaved)** card (distinct from **Simulated Telemetry (Unsaved)**).
  - Incomplete scans (`UNABLE TO CONNECT`, `timeout`, `cancelled`, or unexpected `gattserverdisconnected`) trigger cleanup (`stopNotifications`, listener removal, timer clearing, `gatt.disconnect()`) and **never** save partial records.
  - Completed scans save once via `(ownerUserId, clientRequestId)` idempotency (`sourceType: "ble_live"`, server-derived `verificationStatus: "device_unverified"`, `isSimulated: false`).

---

## 4. Verification Boundary (Fixture-Tested vs Physical Hardware)

- **Recorded/Synthetic GATT Fixtures Verified**:
  - Unit suite (`tests/ble-elm327-protocol.test.ts` + `tests/fixtures/ble-elm327-fixtures.ts`) exercises chunked notifications, ISO-TP multi-frame & CAN Mode 03 DTC parsing, capability bitmasks, read-only Mode `04` blocking, unavailable readings preservation, permission denial, timeout, cancellation, mid-scan `gattserverdisconnected`, and `UNABLE TO CONNECT`.
  - NestJS + PostgreSQL integration suite (`apps/api/test/driver-stage5-ble.integration.test.ts`) exercises `ble_live` normalization, omitted unavailable `coolantTempC`, idempotency, verification separation, and two-driver isolation.
  - Browser E2E (`tests/e2e/stage5-ble-live.spec.ts`) drives the real `WebBluetoothObdAdapter` code path against Chromium's `navigator.bluetooth` stub (unsupported browser, permission denial, unexpected disconnect, incomplete ECU, and full Veepeak fixture -> PostgreSQL reload journey).
- **Physical Hardware & Vehicle Status**:
  - No physical Veepeak OBDCheck BLE+ dongle or live test vehicle was attached to this build workstation during automated verification, so hardware transport framing was validated via synthetic Web Bluetooth GATT fixtures matching the official Veepeak `FFF0/FFF1/FFF2` and `FFE0/FFE1` ELM327 command/response protocol. Physical dongle + car testing can run directly against Chromium on HTTPS or `localhost`.
