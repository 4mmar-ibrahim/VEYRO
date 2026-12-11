import type { Locale } from "@/types/veyro";

export const MAX_DIAGNOSTIC_UPLOAD_BYTES = 262_144; // 256 KB
const DTC_REGEX = /^[PCBU][0-9A-F]{4}$/;

export interface ParsedDtcEntry {
  code: string;
  severity?: "info" | "warning" | "critical";
  description?: string;
}

export interface ParsedDiagnosticPayload {
  sourceType: "upload_json" | "upload_csv";
  adapterName?: string;
  rpm?: number;
  coolantTempC?: number;
  batteryVoltage?: string;
  codes: ParsedDtcEntry[];
}

export type ParseUploadResult =
  | { ok: true; payload: ParsedDiagnosticPayload }
  | { ok: false; error: string };

export function normalizeDtcCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidDtcCode(raw: string): boolean {
  return DTC_REGEX.test(normalizeDtcCode(raw));
}

function isValidSeverity(
  value: string | undefined,
): value is "info" | "warning" | "critical" {
  return value === "info" || value === "warning" || value === "critical";
}

export const SAMPLE_JSON_TEMPLATE = `{
  "adapterName": "OBD-Export-JSON",
  "telemetry": {
    "rpm": 820,
    "coolantTempC": 91,
    "batteryVoltage": "12.6 V"
  },
  "codes": [
    {
      "code": "P0300",
      "severity": "warning",
      "description": "Random cylinder misfire detected"
    },
    {
      "code": "P0171",
      "severity": "info",
      "description": "System too lean (Bank 1)"
    }
  ]
}`;

export const SAMPLE_CSV_TEMPLATE = `code,severity,description,rpm,coolantTempC,batteryVoltage
P0300,warning,Random cylinder misfire detected,820,91,12.6 V
P0171,info,System too lean (Bank 1),820,91,12.6 V`;

function parseJsonPayload(content: string, locale: Locale): ParseUploadResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return {
      ok: false,
      error:
        locale === "ar"
          ? "ملف JSON غير صالح: تعذر قراءة البنية البرمجية للملف."
          : "Invalid JSON syntax: unable to parse the uploaded file.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      error:
        locale === "ar"
          ? "يجب أن يحتوي ملف JSON على كائن رئيسي يتضمن مصفوفة codes."
          : "JSON root must be an object containing a `codes` array.",
    };
  }

  const root = parsed as Record<string, unknown>;
  if (!Array.isArray(root.codes)) {
    return {
      ok: false,
      error:
        locale === "ar"
          ? "حقل `codes` مفقود أو ليس مصفوفة في ملف JSON."
          : "Missing or invalid `codes` array in JSON payload.",
    };
  }

  const seen = new Set<string>();
  const codes: ParsedDtcEntry[] = [];

  for (let i = 0; i < root.codes.length; i += 1) {
    const item = root.codes[i];
    if (!item || typeof item !== "object") {
      return {
        ok: false,
        error:
          locale === "ar"
            ? `العنصر رقم ${i + 1} داخل codes يجب أن يكون كائناً.`
            : `Entry #${i + 1} inside \`codes\` must be an object.`,
      };
    }

    const row = item as Record<string, unknown>;
    const rawCode = typeof row.code === "string" ? normalizeDtcCode(row.code) : "";
    if (!isValidDtcCode(rawCode)) {
      return {
        ok: false,
        error:
          locale === "ar"
            ? `كود عطل غير صالح في العنصر ${i + 1}: "${String(row.code ?? "")}".`
            : `Invalid DTC code at entry #${i + 1}: "${String(row.code ?? "")}". Expected format like P0300.`,
      };
    }

    if (seen.has(rawCode)) continue;
    seen.add(rawCode);

    const severityRaw =
      typeof row.severity === "string" ? row.severity.trim().toLowerCase() : undefined;
    if (severityRaw !== undefined && !isValidSeverity(severityRaw)) {
      return {
        ok: false,
        error:
          locale === "ar"
            ? `درجة خطورة غير مدعومة للكود ${rawCode}.`
            : `Unsupported severity "${severityRaw}" for code ${rawCode}. Use info, warning, or critical.`,
      };
    }

    codes.push({
      code: rawCode,
      severity: severityRaw,
      description:
        typeof row.description === "string" ? row.description.trim() : undefined,
    });
  }

  const telemetry =
    root.telemetry && typeof root.telemetry === "object"
      ? (root.telemetry as Record<string, unknown>)
      : undefined;

  const rpm =
    telemetry && typeof telemetry.rpm === "number" && Number.isFinite(telemetry.rpm)
      ? Math.round(telemetry.rpm)
      : undefined;
  const coolantTempC =
    telemetry &&
    typeof telemetry.coolantTempC === "number" &&
    Number.isFinite(telemetry.coolantTempC)
      ? Math.round(telemetry.coolantTempC)
      : undefined;
  const batteryVoltage =
    telemetry && typeof telemetry.batteryVoltage === "string"
      ? telemetry.batteryVoltage.trim()
      : undefined;

  return {
    ok: true,
    payload: {
      sourceType: "upload_json",
      adapterName:
        typeof root.adapterName === "string" && root.adapterName.trim()
          ? root.adapterName.trim()
          : undefined,
      rpm,
      coolantTempC,
      batteryVoltage,
      codes,
    },
  };
}

function parseCsvPayload(content: string, locale: Locale): ParseUploadResult {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return {
      ok: false,
      error:
        locale === "ar"
          ? "ملف CSV يجب أن يحتوي على سطر العناوين وصف بيانات واحد على الأقل."
          : "CSV file must contain a header row and at least one data row.",
    };
  }

  const headers = lines[0]!.split(",").map((h) => h.trim().toLowerCase());
  const codeIdx = headers.indexOf("code");
  if (codeIdx === -1) {
    return {
      ok: false,
      error:
        locale === "ar"
          ? "سطر العناوين في CSV يجب أن يتضمن عمود `code`."
          : "CSV header row must include a `code` column.",
    };
  }

  const severityIdx = headers.indexOf("severity");
  const descIdx = headers.indexOf("description");
  const rpmIdx = headers.indexOf("rpm");
  const coolantIdx = headers.indexOf("coolanttempc");
  const batteryIdx = headers.indexOf("batteryvoltage");

  const seen = new Set<string>();
  const codes: ParsedDtcEntry[] = [];
  let rpm: number | undefined;
  let coolantTempC: number | undefined;
  let batteryVoltage: string | undefined;

  for (let lineIdx = 1; lineIdx < lines.length; lineIdx += 1) {
    const cols = lines[lineIdx]!.split(",").map((c) => c.trim());
    const rawCode = normalizeDtcCode(cols[codeIdx] ?? "");
    if (!isValidDtcCode(rawCode)) {
      return {
        ok: false,
        error:
          locale === "ar"
            ? `كود عطل غير صالح في السطر ${lineIdx + 1}: "${cols[codeIdx] ?? ""}".`
            : `Invalid DTC code on CSV line ${lineIdx + 1}: "${cols[codeIdx] ?? ""}". Expected format like P0300.`,
      };
    }

    const sevRaw =
      severityIdx !== -1 && cols[severityIdx]
        ? cols[severityIdx]!.toLowerCase()
        : undefined;
    if (sevRaw !== undefined && sevRaw !== "" && !isValidSeverity(sevRaw)) {
      return {
        ok: false,
        error:
          locale === "ar"
            ? `درجة خطورة غير صالحة في السطر ${lineIdx + 1}: "${sevRaw}".`
            : `Invalid severity on CSV line ${lineIdx + 1}: "${sevRaw}". Use info, warning, or critical.`,
      };
    }

    if (rpmIdx !== -1 && cols[rpmIdx] && rpm === undefined) {
      const parsedRpm = Number(cols[rpmIdx]);
      if (Number.isFinite(parsedRpm)) rpm = Math.round(parsedRpm);
    }
    if (coolantIdx !== -1 && cols[coolantIdx] && coolantTempC === undefined) {
      const parsedCoolant = Number(cols[coolantIdx]);
      if (Number.isFinite(parsedCoolant)) coolantTempC = Math.round(parsedCoolant);
    }
    if (batteryIdx !== -1 && cols[batteryIdx] && batteryVoltage === undefined) {
      batteryVoltage = cols[batteryIdx];
    }

    if (seen.has(rawCode)) continue;
    seen.add(rawCode);

    codes.push({
      code: rawCode,
      severity: sevRaw && isValidSeverity(sevRaw) ? sevRaw : undefined,
      description: descIdx !== -1 && cols[descIdx] ? cols[descIdx] : undefined,
    });
  }

  return {
    ok: true,
    payload: {
      sourceType: "upload_csv",
      rpm,
      coolantTempC,
      batteryVoltage,
      codes,
    },
  };
}

export function parseDiagnosticUpload(
  fileName: string,
  content: string,
  sizeBytes: number,
  locale: Locale,
): ParseUploadResult {
  if (sizeBytes > MAX_DIAGNOSTIC_UPLOAD_BYTES) {
    return {
      ok: false,
      error:
        locale === "ar"
          ? `حجم الملف يتجاوز الحد الأقصى المسموح (${Math.round(MAX_DIAGNOSTIC_UPLOAD_BYTES / 1024)} كيلوبايت).`
          : `File exceeds the maximum allowed size (${Math.round(MAX_DIAGNOSTIC_UPLOAD_BYTES / 1024)} KB).`,
    };
  }

  if (content.trim().length === 0) {
    return {
      ok: false,
      error:
        locale === "ar"
          ? "الملف المرفوع فارغ."
          : "The uploaded diagnostic file is empty.",
    };
  }

  const lowerName = fileName.trim().toLowerCase();
  if (lowerName.endsWith(".json")) {
    return parseJsonPayload(content, locale);
  }
  if (lowerName.endsWith(".csv")) {
    return parseCsvPayload(content, locale);
  }

  return {
    ok: false,
    error:
      locale === "ar"
        ? "صيغة الملف غير مدعومة. ارفع ملف .json أو .csv فقط."
        : "Unsupported file extension. Upload a .json or .csv diagnostic file.",
  };
}
