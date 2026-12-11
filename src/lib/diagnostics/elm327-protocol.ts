import type { SaveDiagnosticScanInput } from "@/lib/data/services";
import type { DiagnosticCode, LocalizedText } from "@/types/veyro";
import { buildDiagnosticCode } from "./catalog";

export type BleAdapterProfileId =
  | "auto_elm327"
  | "veepeak_fff0"
  | "elm327_ffe0";

export interface BleGattProfileDefinition {
  id: BleAdapterProfileId;
  label: LocalizedText;
  description: LocalizedText;
  serviceUuid: string;
  rxNotifyCharacteristicUuids: readonly string[];
  txWriteCharacteristicUuids: readonly string[];
  optionalServices: readonly string[];
}

export const BLE_SERVICE_FFF0 = "0000fff0-0000-1000-8000-00805f9b34fb";
export const BLE_CHAR_FFF1_NOTIFY = "0000fff1-0000-1000-8000-00805f9b34fb";
export const BLE_CHAR_FFF2_WRITE = "0000fff2-0000-1000-8000-00805f9b34fb";

export const BLE_SERVICE_FFE0 = "0000ffe0-0000-1000-8000-00805f9b34fb";
export const BLE_CHAR_FFE1_SHARED = "0000ffe1-0000-1000-8000-00805f9b34fb";

export const BLE_SERVICE_ISSC = "49535343-fe7d-4ae5-8fa9-9fafd205e455";
export const BLE_CHAR_ISSC_NOTIFY = "49535343-1e4d-4bd9-ba61-23c647249616";
export const BLE_CHAR_ISSC_WRITE = "49535343-8841-43f4-a8d4-ecbe34729bb3";

export const BLE_ADAPTER_PROFILES: Record<
  BleAdapterProfileId,
  BleGattProfileDefinition
> = {
  auto_elm327: {
    id: "auto_elm327",
    label: {
      en: "Auto-Detect ELM327 BLE (Veepeak / Generic)",
      ar: "اكتشاف تلقائي لمحولات ELM327 BLE",
    },
    description: {
      en: "Probes FFF0 (Veepeak OBDCheck BLE+), FFE0 (HM-10/Vgate), and ISSC Transparent UART services.",
      ar: "يفحص خدمات FFF0 (مثل Veepeak OBDCheck BLE+) و FFE0 و ISSC تلقائياً.",
    },
    serviceUuid: BLE_SERVICE_FFF0,
    rxNotifyCharacteristicUuids: [
      BLE_CHAR_FFF1_NOTIFY,
      BLE_CHAR_FFE1_SHARED,
      BLE_CHAR_ISSC_NOTIFY,
    ],
    txWriteCharacteristicUuids: [
      BLE_CHAR_FFF2_WRITE,
      BLE_CHAR_FFE1_SHARED,
      BLE_CHAR_ISSC_WRITE,
    ],
    optionalServices: [BLE_SERVICE_FFF0, BLE_SERVICE_FFE0, BLE_SERVICE_ISSC],
  },
  veepeak_fff0: {
    id: "veepeak_fff0",
    label: {
      en: "Veepeak OBDCheck BLE / BLE+ (FFF0)",
      ar: "محول Veepeak OBDCheck BLE / BLE+ (FFF0)",
    },
    description: {
      en: "Standard dual-characteristic UART bridge: service FFF0, notify FFF1, write FFF2.",
      ar: "واجهة UART القياسية: الخدمة FFF0، الإشعارات FFF1، الإرسال FFF2.",
    },
    serviceUuid: BLE_SERVICE_FFF0,
    rxNotifyCharacteristicUuids: [BLE_CHAR_FFF1_NOTIFY],
    txWriteCharacteristicUuids: [BLE_CHAR_FFF2_WRITE],
    optionalServices: [BLE_SERVICE_FFF0],
  },
  elm327_ffe0: {
    id: "elm327_ffe0",
    label: {
      en: "Generic ELM327 BLE Shared UART (FFE0)",
      ar: "محول ELM327 BLE المشترك (FFE0)",
    },
    description: {
      en: "Single shared notify/write characteristic FFE1 under service FFE0 (common on Vgate/HM-10 dongles).",
      ar: "خاصية FFE1 المشتركة للقراءة والكتابة ضمن خدمة FFE0.",
    },
    serviceUuid: BLE_SERVICE_FFE0,
    rxNotifyCharacteristicUuids: [BLE_CHAR_FFE1_SHARED],
    txWriteCharacteristicUuids: [BLE_CHAR_FFE1_SHARED],
    optionalServices: [BLE_SERVICE_FFE0],
  },
};

export type BleUnsupportedReason =
  | "supported"
  | "insecure_context"
  | "api_unavailable";

export interface WebBluetoothCapability {
  supported: boolean;
  reason: BleUnsupportedReason;
}

export function getWebBluetoothCapability(): WebBluetoothCapability {
  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return { supported: false, reason: "insecure_context" };
  }
  if (
    typeof navigator === "undefined" ||
    typeof (
      navigator as {
        bluetooth?: { requestDevice?: unknown };
      }
    ).bluetooth?.requestDevice !== "function"
  ) {
    return { supported: false, reason: "api_unavailable" };
  }
  return { supported: true, reason: "supported" };
}

/**
 * Strict read-only ELM327 command whitelist.
 * Explicitly blocks Mode 04 DTC clear, Mode 08/09 writes, and arbitrary AT programming.
 */
const ALLOWED_READ_ONLY_COMMANDS = new Set([
  "ATZ",
  "ATE0",
  "ATL0",
  "ATS0",
  "ATH0",
  "ATSP0",
  "ATRV",
  "0100",
  "0105",
  "010C",
  "03",
]);

export function normalizeElmCommand(command: string): string {
  return command.replace(/[\r\n\s]+/g, "").toUpperCase();
}

export function isReadOnlyObdCommandAllowed(command: string): boolean {
  const normalized = normalizeElmCommand(command);
  return ALLOWED_READ_ONLY_COMMANDS.has(normalized);
}

export function assertReadOnlyObdCommand(command: string): string {
  const normalized = normalizeElmCommand(command);
  if (!ALLOWED_READ_ONLY_COMMANDS.has(normalized)) {
    throw new Error(
      `Blocked non-read-only OBD/AT command "${normalized}". Only read-only Mode 01/03 and safe AT init commands are permitted.`,
    );
  }
  return normalized;
}

export const ELM327_FATAL_BUS_ERRORS = [
  "UNABLE TO CONNECT",
  "CAN ERROR",
  "BUS ERROR",
  "DATA ERROR",
  "FB ERROR",
  "STOPPED",
] as const;

export function cleanElmResponseLines(raw: string): string[] {
  return raw
    .replace(/\r/g, "\n")
    .replace(/>/g, "")
    .split("\n")
    .map((line) => line.trim().toUpperCase())
    .filter(
      (line) =>
        line.length > 0 &&
        line !== "SEARCHING..." &&
        !line.startsWith("BUS INIT:"),
    );
}

export function detectElmFatalBusError(raw: string): string | null {
  const lines = cleanElmResponseLines(raw);
  for (const line of lines) {
    for (const marker of ELM327_FATAL_BUS_ERRORS) {
      if (line.includes(marker)) {
        return marker;
      }
    }
  }
  return null;
}

export function isElmNoDataResponse(raw: string): boolean {
  const lines = cleanElmResponseLines(raw);
  if (lines.length === 0) return true;
  return lines.every(
    (line) => line === "NO DATA" || line === "?" || line === "OK",
  );
}

function extractCompactHexPayload(
  raw: string,
  expectedPrefix: string,
): string | null {
  if (detectElmFatalBusError(raw) || isElmNoDataResponse(raw)) {
    return null;
  }

  const lines = cleanElmResponseLines(raw);
  // Support both spaced hex ("41 0C 0C 80"), compact ATS0 hex ("410C0C80"),
  // and ISO-TP segmented frames ("0:4303017103", "1:000420").
  const combinedHexParts: string[] = [];
  let foundHeader = false;

  for (const line of lines) {
    if (line === "NO DATA" || line === "?") continue;
    const withoutSegmentPrefix = line.replace(/^[0-9A-F]:\s*/i, "");
    const hexOnly = withoutSegmentPrefix.replace(/[^0-9A-F]/g, "");
    if (!hexOnly) continue;

    if (!foundHeader) {
      const idx = hexOnly.indexOf(expectedPrefix);
      if (idx !== -1) {
        foundHeader = true;
        combinedHexParts.push(hexOnly.slice(idx + expectedPrefix.length));
      }
    } else {
      combinedHexParts.push(hexOnly);
    }
  }

  if (!foundHeader) return null;
  return combinedHexParts.join("");
}

function hexToBytes(hex: string): number[] {
  const evenLength = hex.length - (hex.length % 2);
  const bytes: number[] = [];
  for (let i = 0; i < evenLength; i += 2) {
    const val = Number.parseInt(hex.slice(i, i + 2), 16);
    if (!Number.isNaN(val)) {
      bytes.push(val);
    }
  }
  return bytes;
}

export interface SupportedPidSummary {
  pid05Coolant: boolean;
  pid0CRpm: boolean;
  rawMaskHex: string;
}

/**
 * Parses Mode 01 PID 00 (`41 00 A B C D`) 32-bit capability mask.
 * Bit 31 (MSB of byte A) is PID 01; bit 0 (LSB of byte D) is PID 20.
 */
export function parseElmPid0100Supported(
  raw: string,
): SupportedPidSummary | null {
  const payload = extractCompactHexPayload(raw, "4100");
  if (!payload || payload.length < 8) return null;

  const bytes = hexToBytes(payload.slice(0, 8));
  if (bytes.length < 4) return null;
  const mask =
    ((bytes[0]! << 24) |
      (bytes[1]! << 16) |
      (bytes[2]! << 8) |
      bytes[3]!) >>>
    0;

  const isPidSupported = (pid: number): boolean => {
    if (pid < 1 || pid > 32) return false;
    const bit = 32 - pid;
    return ((mask >>> bit) & 1) === 1;
  };

  return {
    pid05Coolant: isPidSupported(0x05),
    pid0CRpm: isPidSupported(0x0c),
    rawMaskHex: payload.slice(0, 8),
  };
}

/**
 * Parses Mode 01 PID 0C (`41 0C A B`) engine RPM: ((A * 256) + B) / 4.
 * Returns null when unavailable or out of Stage 3 bounds (0..15000 rpm).
 */
export function parseElmRpmResponse(raw: string): number | null {
  const payload = extractCompactHexPayload(raw, "410C");
  if (!payload || payload.length < 4) return null;

  const bytes = hexToBytes(payload.slice(0, 4));
  if (bytes.length < 2) return null;
  const rpm = Math.round((bytes[0]! * 256 + bytes[1]!) / 4);
  if (!Number.isInteger(rpm) || rpm < 0 || rpm > 15000) return null;
  return rpm;
}

/**
 * Parses Mode 01 PID 05 (`41 05 A`) engine coolant temperature: A - 40 (°C).
 * Returns null when unavailable or out of Stage 3 bounds (-40..215 °C).
 */
export function parseElmCoolantResponse(raw: string): number | null {
  const payload = extractCompactHexPayload(raw, "4105");
  if (!payload || payload.length < 2) return null;

  const bytes = hexToBytes(payload.slice(0, 2));
  if (bytes.length < 1) return null;
  const tempC = bytes[0]! - 40;
  if (!Number.isInteger(tempC) || tempC < -40 || tempC > 215) return null;
  return tempC;
}

/**
 * Parses adapter voltage command (`ATRV`) e.g. "12.6V", "13.9 V".
 */
export function parseElmVoltageResponse(raw: string): {
  value: number;
  formatted: string;
} | null {
  if (detectElmFatalBusError(raw) || isElmNoDataResponse(raw)) {
    return null;
  }
  const lines = cleanElmResponseLines(raw);
  for (const line of lines) {
    const match = /^([0-9]+(?:\.[0-9]+)?)\s*V?$/i.exec(line);
    if (!match || !match[1]) continue;
    const parsed = Number(match[1]);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 60) continue;
    const rounded = Math.round(parsed * 10) / 10;
    return {
      value: rounded,
      formatted: `${rounded.toFixed(1)} V`,
    };
  }
  return null;
}

const DTC_PREFIX_MAP = ["P", "C", "B", "U"] as const;

export function decodeDtcPair(b0: number, b1: number): string | null {
  if (b0 === 0 && b1 === 0) return null;
  const letterIdx = (b0 >> 6) & 0x03;
  const digit2 = (b0 >> 4) & 0x03;
  const digit3 = b0 & 0x0f;
  const digit4 = (b1 >> 4) & 0x0f;
  const digit5 = b1 & 0x0f;
  return `${DTC_PREFIX_MAP[letterIdx]}${digit2}${digit3.toString(16).toUpperCase()}${digit4.toString(16).toUpperCase()}${digit5.toString(16).toUpperCase()}`;
}

/**
 * Parses Mode 03 stored DTC response (`43 ...`) supporting:
 * - ISO 15765-4 CAN count-prefixed responses (`43 02 03 00 04 20`, `43 00`)
 * - ISO-TP segmented frames (`0: 43 03 ... \n 1: ...`)
 * - Legacy ISO 9141/KWP2000 3-pair frames zero-padded with `0000` (`43 03 00 00 00 00 00`)
 * - `NO DATA` (interpreted as 0 stored DTCs when ECU connection succeeded)
 */
export function parseElmMode03DtcResponse(raw: string): {
  ok: boolean;
  codes: string[];
  errorReason?: string;
} {
  const fatal = detectElmFatalBusError(raw);
  if (fatal) {
    return { ok: false, codes: [], errorReason: fatal };
  }

  if (isElmNoDataResponse(raw)) {
    const lines = cleanElmResponseLines(raw);
    if (lines.includes("?")) {
      return { ok: false, codes: [], errorReason: "UNSUPPORTED_MODE_03" };
    }
    return { ok: true, codes: [] };
  }

  const lines = cleanElmResponseLines(raw);
  const seen = new Set<string>();
  const codes: string[] = [];

  // Reassemble ISO-TP multi-frame (`0:...`, `1:...`) if present, else inspect individual `43` lines (multiple ECUs)
  const hasIsoTpSegments = lines.some((line) => /^[0-9A-F]:/i.test(line));
  const logicalPayloads: string[] = [];

  if (hasIsoTpSegments) {
    const joined = extractCompactHexPayload(raw, "43");
    if (joined !== null) {
      logicalPayloads.push(joined);
    }
  } else {
    for (const line of lines) {
      const hex = line.replace(/[^0-9A-F]/g, "");
      if (hex.startsWith("43")) {
        logicalPayloads.push(hex.slice(2));
      }
    }
  }

  if (logicalPayloads.length === 0) {
    return { ok: false, codes: [], errorReason: "MALFORMED_MODE_03_RESPONSE" };
  }

  for (const payload of logicalPayloads) {
    const bytes = hexToBytes(payload);
    if (bytes.length === 0 || (bytes.length === 1 && bytes[0] === 0)) {
      continue;
    }

    // CAN ISO 15765-4 encodes leading DTC count byte: payload bytes = 1 + 2 * count (odd length)
    const isCanCountPrefixed =
      bytes.length % 2 === 1 && bytes.length === 1 + 2 * bytes[0]!;
    const startIdx = isCanCountPrefixed ? 1 : 0;

    for (let i = startIdx; i + 1 < bytes.length; i += 2) {
      const decoded = decodeDtcPair(bytes[i]!, bytes[i + 1]!);
      if (decoded && !seen.has(decoded)) {
        seen.add(decoded);
        codes.push(decoded);
      }
    }
  }

  return { ok: true, codes };
}

export interface BleTelemetryReadingState {
  rpm: number | null;
  coolantTempC: number | null;
  batteryVoltage: string | null;
  voltageVolts: number | null;
}

export interface BleLiveScanSnapshot extends BleTelemetryReadingState {
  adapterName: string;
  adapterProfileId: BleAdapterProfileId;
  isSimulated: boolean;
  codes: DiagnosticCode[];
  supportedPids?: SupportedPidSummary | null;
}

export function buildCodesFromElmStrings(codeStrings: string[]): DiagnosticCode[] {
  return codeStrings.map((code) => buildDiagnosticCode(code));
}

/**
 * Maps a completed live/simulated BLE snapshot into the Stage 3 POST /api/v1/driver/scans contract.
 * Unavailable telemetry fields are omitted instead of fabricating zeros.
 */
export function mapBleSnapshotToScanInput(params: {
  vehicleId: string;
  clientRequestId: string;
  snapshot: BleLiveScanSnapshot;
}): SaveDiagnosticScanInput {
  const { vehicleId, clientRequestId, snapshot } = params;
  return {
    vehicleId,
    sourceType: snapshot.isSimulated ? "ble_simulated" : "ble_live",
    isSimulated: snapshot.isSimulated,
    adapterName: snapshot.adapterName,
    clientRequestId,
    ...(snapshot.rpm !== null ? { rpm: snapshot.rpm } : {}),
    ...(snapshot.batteryVoltage !== null
      ? { batteryVoltage: snapshot.batteryVoltage }
      : {}),
    ...(snapshot.coolantTempC !== null
      ? { coolantTempC: snapshot.coolantTempC }
      : {}),
    codes: snapshot.codes.map((c) => ({
      code: c.code,
      severity: c.severity,
    })),
  };
}
