# VEYRO Stage 6 — Trained AI Chatbot Gateway & Chat UI Integration

Stage 6 connects the existing Driver AI Assistant UI (`/en/driver/assistant`, `/ar/driver/assistant`, and **Ask AI About This Scan** handoffs) to an authenticated server-side NestJS AI gateway endpoint (`POST /api/v1/driver/assistant/messages` and `GET /api/v1/driver/assistant/status`).

---

## 1. Upstream Chatbot Contract, Auth & Server Configuration

Configure the server-side environment in `apps/api/.env` (never expose API keys to Next.js `NEXT_PUBLIC_*` vars):

| Variable | Default | Description |
| :--- | :--- | :--- |
| `CHATBOT_API_URL` | *(unset)* | HTTPS URL of the team's trained RAG/LLM chatbot service (`503 CHATBOT_NOT_CONFIGURED` returned honestly when unset). |
| `CHATBOT_API_KEY` | *(unset)* | Secret bearer/header token attached server-side only. |
| `CHATBOT_PROVIDER_MODE` | `veyro_rag` | `veyro_rag` (VEYRO team RAG webhook contract) or `openai_compatible` (`/v1/chat/completions`). |
| `CHATBOT_AUTH_HEADER` | `Authorization` | Upstream authentication header name (`Authorization`, `X-API-Key`, etc.). |
| `CHATBOT_AUTH_SCHEME` | `Bearer` | Optional auth prefix (`Bearer`, empty `""` for raw key header). |
| `CHATBOT_MODEL` | *(unset)* | Optional upstream model/pipeline selector forwarded in the upstream body. |
| `CHATBOT_TIMEOUT_MS` | `12000` | `AbortController` upstream timeout (`500..60000` ms) returning HTTP `504 CHATBOT_TIMEOUT`. |
| `CHATBOT_RATE_LIMIT_TTL_MS` | `60000` | Per-driver rate-limit window (ms). |
| `CHATBOT_RATE_LIMIT_MAX` | `15` | Max requests per driver per window (`429 RATE_LIMIT_EXCEEDED`). |

### Sample Upstream Request (`veyro_rag`)
```json
{
  "message": "My scan showed P0300 on Toyota Corolla — what should I check next?",
  "locale": "en",
  "history": [{ "role": "user", "text": "Hello" }],
  "diagnosticContext": {
    "sourceType": "simulator",
    "verificationStatus": "simulated",
    "isSimulated": true,
    "scannedAtIso": "2026-12-09T04:00:00.000Z",
    "vehicle": {
      "makeModel": "Toyota Corolla",
      "year": 2022,
      "mileageKm": 42000,
      "fuelType": "Gasoline 95"
    },
    "readings": {
      "rpm": { "value": 800, "unit": "rpm" },
      "batteryVoltage": { "value": 12.6, "unit": "V" },
      "coolantTempC": { "value": 89, "unit": "°C" }
    },
    "codes": [
      {
        "code": "P0300",
        "severity": "warning",
        "system": "Ignition / Powertrain",
        "description": "Random or multiple cylinder misfire detected"
      }
    ]
  }
}
```

### Sample Upstream Response & Normalized Output
`AssistantService` (`apps/api/src/modules/driver/assistant.service.ts`) validates upstream JSON with Zod (rejecting HTML/malformed JSON/empty replies with HTTP `502 CHATBOT_INVALID_RESPONSE`) and normalizes:
```json
{
  "reply": "Code P0300 indicates random cylinder misfire...",
  "safetyNotice": "Avoid hard acceleration if engine vibration or flashing MIL occurs.",
  "severity": "warning",
  "probableCauses": ["Worn spark plugs", "Faulty ignition coil pack"],
  "recommendedActions": ["Inspect spark plugs and coil packs"],
  "citations": [{ "code": "P0300", "title": "Random Misfire Detected" }],
  "disclaimer": "AI diagnostic guidance is advisory only...",
  "model": "veyro-automotive-rag-v1"
}
```

---

## 2. Privacy, Ownership & Safety Rules

1. **Ownership & Governance**: Requires an authenticated active `driver` session (`JwtAuthGuard` + `RolesGuard`), checks `PlatformSetting.allowAiDiagnosticHandoff` (`403 AI_HANDOFF_DISABLED` when paused by Owner/Admin), and verifies `assertResourceOwnership` (`403 FORBIDDEN`) before reading any `scanId`.
2. **VIN & PII Exclusion**: Upstream requests and server logs exclude `vinEncrypted`, `vinMasked`, `plateNumber`, `vehicleId`, `ownerUserId`, user `email`, `phone`, `handle`, and `CHATBOT_API_KEY`.
3. **Safety-First Normalization**: Critical fault codes or coolant `>= 105 °C` upgrade `severity` to `"critical"` with a safety warning even if the upstream response omits one, and always append a diagnostic safety disclaimer.
4. **Clear Error vs Response Separation**: Timeouts (`504`), malformed/empty upstream payloads (`502`), unconfigured gateways (`503`), and rate limits (`429`) render inside a distinct `role="alert"` box with **Retry Request** in `DriverChatView` rather than as an assistant message bubble.

---

## 3. Stub Verification vs Pending Live Provider Check

- **Automated Stub Verification (Executed)**: Both `apps/api/test/driver-stage6-assistant.integration.test.ts` and `tests/e2e/stage6-chatbot-api.spec.ts` run against live NestJS + PostgreSQL with a local deterministic HTTP chatbot stub testing EN/AR chat, Ask AI from saved scan, VIN/PII stripping, unauthorized scan rejection, `504` timeout, `502` invalid JSON/empty reply/HTTP 500, `429` rate limits, governance pause (`403`), and UI retry recovery.
- **Live Upstream Verification (Pending Live Credentials)**: No live team chatbot URL or `CHATBOT_API_KEY` was provisioned on this workstation. Set `CHATBOT_API_URL` and `CHATBOT_API_KEY` in `apps/api/.env` (keeping them out of version control) and run live smoke checks against the deployed RAG service once credentials are supplied.

### Bundled Veyroai service

The chatbot supplied with VEYRO is in [apps/chatbot](apps/chatbot/README.md).
Its private FastAPI endpoint is `POST /veyro/diagnostic-chat` and speaks the
existing `veyro_rag` contract. The chatbot can answer from its bundled OBD-II
catalog without an external model key. See the service README for server-only
configuration and setup.
