import { BadRequestException } from "@nestjs/common";
import {
  DiagnosticSeverity,
  ScanSourceType,
  ScanVerificationStatus,
  StatusTone,
  type DiagnosticKnowledgeEntry,
} from "@prisma/client";

export const DTC_CODE_REGEX = /^[PCBU][0-9A-F]{4}$/;
export const MAX_DIAGNOSTIC_UPLOAD_BYTES = 262_144; // 256 KB
export const MAX_DIAGNOSTIC_CODES = 100;

export interface LocalizedTextShape {
  en: string;
  ar: string;
}

export interface DiagnosticReadingWithUnit {
  value: number;
  unit: "rpm" | "V" | "°C";
}

export interface StructuredDiagnosticReadings {
  rpm?: DiagnosticReadingWithUnit;
  batteryVoltage?: DiagnosticReadingWithUnit;
  coolantTempC?: DiagnosticReadingWithUnit;
}

interface CatalogDtcEntry {
  system: LocalizedTextShape;
  description: LocalizedTextShape;
  defaultSeverity: DiagnosticSeverity;
  sampleExplanation: LocalizedTextShape;
}

const BASELINE_DTC_MAP: Record<string, CatalogDtcEntry> = {
  P0300: {
    system: { en: "Ignition / Powertrain", ar: "الإشعال / مجموعة الحركة" },
    description: {
      en: "Random or multiple cylinder misfire detected",
      ar: "رصد تقطيع عشوائي أو متعدد في الإشعال",
    },
    defaultSeverity: DiagnosticSeverity.warning,
    sampleExplanation: {
      en: "Engine control unit observed uneven combustion across cylinders. Inspect spark plugs, ignition coils, or intake vacuum leaks.",
      ar: "رصدت وحدة التحكم عدم انتظام الاحتراق في أكثر من أسطوانة. يُنصح بفحص شمعات وملفات الإشعال أو تسريب الهواء.",
    },
  },
  P0302: {
    system: { en: "Ignition / Powertrain", ar: "الإشعال / مجموعة الحركة" },
    description: {
      en: "Cylinder 2 misfire detected",
      ar: "رصد تقطيع إشعال في الأسطوانة ٢",
    },
    defaultSeverity: DiagnosticSeverity.warning,
    sampleExplanation: {
      en: "Misfire isolated to cylinder 2. Inspect cylinder 2 coil pack, spark plug gap, and fuel injector pulse.",
      ar: "تقطيع الإشعال متركز في الأسطوانة رقم ٢. يُنصح بفحص بوجيه وملف الأسطوانة ٢ وحاقن الوقود.",
    },
  },
  P0171: {
    system: { en: "Fuel & Air Metering", ar: "خليط الوقود والهواء" },
    description: {
      en: "System too lean (Bank 1)",
      ar: "نسبة الوقود فقيرة في الخليط (الضفة ١)",
    },
    defaultSeverity: DiagnosticSeverity.info,
    sampleExplanation: {
      en: "Air-to-fuel ratio on Bank 1 shows excess air or insufficient fuel delivery. Check intake hoses, MAF sensor, and fuel pressure.",
      ar: "خليط الهواء والوقود يميل للفقر في الضفة ١. افحص خراطيم السحب وحساس الهواء وضغط طلمبة الوقود.",
    },
  },
  P0420: {
    system: { en: "Emissions / Exhaust", ar: "العادم والانبعاثات" },
    description: {
      en: "Catalyst system efficiency below threshold (Bank 1)",
      ar: "كفاءة علبة البيئة أقل من الحد المطلوب (الضفة ١)",
    },
    defaultSeverity: DiagnosticSeverity.critical,
    sampleExplanation: {
      en: "Downstream oxygen sensor readings mirror upstream fluctuations, suggesting reduced catalytic converter efficiency or exhaust leak.",
      ar: "قراءات حساس الشكمان الخلفي قريبة من الأمامي مما يشير لانخفاض كفاءة علبة البيئة أو تسريب عادم.",
    },
  },
  P0217: {
    system: { en: "Cooling System", ar: "منظومة التبريد" },
    description: {
      en: "Engine coolant over-temperature condition",
      ar: "ارتفاع حرارة سائل تبريد المحرك عن الحد الآمن",
    },
    defaultSeverity: DiagnosticSeverity.critical,
    sampleExplanation: {
      en: "Coolant temperature exceeded normal operating limits. Stop safely and verify coolant level, radiator fan, and thermostat.",
      ar: "تجاوزت حرارة التبريد الحد الطبيعي. يُنصح بالتوقف الآمن وفحص مستوى المياه ومروحة التبريد والترموستات.",
    },
  },
  P0118: {
    system: { en: "Cooling Sensors", ar: "حساسات التبريد" },
    description: {
      en: "Engine coolant temperature sensor circuit high",
      ar: "ارتفاع إشارة دائرة حساس حرارة التبريد",
    },
    defaultSeverity: DiagnosticSeverity.warning,
    sampleExplanation: {
      en: "ECT sensor voltage is reading above normal range, which may trigger cooling fans continuously.",
      ar: "جهد حساس حرارة المياه مرتفع عن النطاق المعتاد، وقد يؤثر على تشغيل المروحة.",
    },
  },
  P0562: {
    system: { en: "Charging & Electrical", ar: "الشحن والكهرباء" },
    description: {
      en: "System voltage low",
      ar: "انخفاض جهد منظومة الكهرباء",
    },
    defaultSeverity: DiagnosticSeverity.warning,
    sampleExplanation: {
      en: "Control module detected battery/alternator voltage below threshold. Test battery health and alternator output.",
      ar: "رصدت الوحدة انخفاض جهد البطارية أو الدينامو عن الحد المطلوب. يُنصح باختبار البطارية والشحن.",
    },
  },
  U0100: {
    system: { en: "Network / CAN Bus", ar: "شبكة الاتصال / CAN Bus" },
    description: {
      en: "Lost communication with ECM/PCM",
      ar: "فقدان الاتصال مع وحدة تحكم المحرك",
    },
    defaultSeverity: DiagnosticSeverity.critical,
    sampleExplanation: {
      en: "Transient or persistent loss of CAN-BUS messages from the engine module.",
      ar: "انقطاع مؤقت أو دائم في اتصال شبكة CAN-BUS مع كمبيوتر المحرك.",
    },
  },
};

export function deriveVerificationStatusFromSource(
  sourceType: ScanSourceType,
): { verificationStatus: ScanVerificationStatus; isSimulated: boolean } {
  switch (sourceType) {
    case ScanSourceType.simulator:
    case ScanSourceType.ble_simulated:
      return {
        verificationStatus: ScanVerificationStatus.simulated,
        isSimulated: true,
      };
    case ScanSourceType.manual:
    case ScanSourceType.upload_json:
    case ScanSourceType.upload_csv:
      return {
        verificationStatus: ScanVerificationStatus.user_reported,
        isSimulated: false,
      };
    case ScanSourceType.usb_live:
    case ScanSourceType.ble_live:
      return {
        verificationStatus: ScanVerificationStatus.device_unverified,
        isSimulated: false,
      };
  }
}

export function normalizeAndValidateReadings(input: {
  rpm?: number;
  batteryVoltage?: string;
  coolantTempC?: number;
}): {
  rpm: number | null;
  batteryVoltageDisplay: string;
  coolantTempC: number;
  readingsJson: StructuredDiagnosticReadings;
} {
  let rpm: number | null = null;
  if (input.rpm !== undefined) {
    if (!Number.isInteger(input.rpm) || input.rpm < 0 || input.rpm > 15000) {
      throw new BadRequestException({
        error: "INVALID_SCAN_READINGS",
        message: "Engine RPM must be a whole number between 0 and 15000 rpm.",
      });
    }
    rpm = input.rpm;
  }

  let coolantTempValue: number | undefined;
  if (input.coolantTempC !== undefined && input.coolantTempC !== null) {
    if (
      !Number.isInteger(input.coolantTempC) ||
      input.coolantTempC < -40 ||
      input.coolantTempC > 215
    ) {
      throw new BadRequestException({
        error: "INVALID_SCAN_READINGS",
        message: "Coolant temperature must be a whole number between -40 and 215 °C.",
      });
    }
    coolantTempValue = input.coolantTempC;
  }
  const coolantTempC = coolantTempValue ?? 0;

  let batteryVoltageNum: number | undefined;
  let batteryVoltageDisplay = "—";
  const rawVolt = input.batteryVoltage?.trim();
  if (rawVolt && rawVolt !== "—") {
    const match = /^([0-9]+(?:\.[0-9]+)?)\s*V?$/i.exec(rawVolt);
    if (!match || !match[1]) {
      throw new BadRequestException({
        error: "INVALID_SCAN_READINGS",
        message:
          "Battery voltage must be formatted as a numeric value in volts (e.g. 12.6 V).",
      });
    }
    const parsedVolt = Number(match[1]);
    if (!Number.isFinite(parsedVolt) || parsedVolt < 0 || parsedVolt > 60) {
      throw new BadRequestException({
        error: "INVALID_SCAN_READINGS",
        message: "Battery voltage must be between 0 and 60 V.",
      });
    }
    batteryVoltageNum = Math.round(parsedVolt * 10) / 10;
    batteryVoltageDisplay = `${batteryVoltageNum.toFixed(1)} V`;
  }

  const readingsJson: StructuredDiagnosticReadings = {
    ...(rpm !== null ? { rpm: { value: rpm, unit: "rpm" } } : {}),
    ...(batteryVoltageNum !== undefined
      ? { batteryVoltage: { value: batteryVoltageNum, unit: "V" } }
      : {}),
    ...(coolantTempValue !== undefined
      ? { coolantTempC: { value: coolantTempValue, unit: "°C" } }
      : {}),
  };

  return {
    rpm,
    batteryVoltageDisplay,
    coolantTempC,
    readingsJson,
  };
}

export function buildEnrichedDtcCode(
  rawCode: string,
  severityOverride: DiagnosticSeverity | undefined,
  customDescription: string | undefined,
  dbKnowledgeByCode: Map<string, DiagnosticKnowledgeEntry>,
) {
  const code = rawCode.trim().toUpperCase();
  if (!DTC_CODE_REGEX.test(code)) {
    throw new BadRequestException({
      error: "INVALID_DTC_CODE",
      message: `Invalid DTC code "${rawCode}". Expected 5-character OBD-II format like P0300.`,
    });
  }

  const dbHit = dbKnowledgeByCode.get(code);
  if (dbHit) {
    return {
      code,
      systemEn: dbHit.systemEn,
      systemAr: dbHit.systemAr,
      descriptionEn: customDescription?.trim() || dbHit.descriptionEn,
      descriptionAr: customDescription?.trim() || dbHit.descriptionAr,
      severity: severityOverride ?? dbHit.defaultSeverity,
      sampleExplanationEn: dbHit.sampleExplanationEn,
      sampleExplanationAr: dbHit.sampleExplanationAr,
    };
  }

  const baseline = BASELINE_DTC_MAP[code];
  if (baseline) {
    return {
      code,
      systemEn: baseline.system.en,
      systemAr: baseline.system.ar,
      descriptionEn: customDescription?.trim() || baseline.description.en,
      descriptionAr: customDescription?.trim() || baseline.description.ar,
      severity: severityOverride ?? baseline.defaultSeverity,
      sampleExplanationEn: baseline.sampleExplanation.en,
      sampleExplanationAr: baseline.sampleExplanation.ar,
    };
  }

  const prefix = code[0];
  const system =
    prefix === "P"
      ? { en: "Powertrain / ECU", ar: "مجموعة الحركة / الكمبيوتر" }
      : prefix === "C"
        ? { en: "Chassis / Braking", ar: "الشاسيه / الفرامل" }
        : prefix === "B"
          ? { en: "Body & Comfort", ar: "الهيكل والراحة" }
          : { en: "Network / CAN Bus", ar: "شبكة الاتصال" };

  return {
    code,
    systemEn: system.en,
    systemAr: system.ar,
    descriptionEn:
      customDescription?.trim() || `Custom diagnostic trouble code (${code})`,
    descriptionAr:
      customDescription?.trim() || `كود عطل تشخيصي مُسجل (${code})`,
    severity: severityOverride ?? DiagnosticSeverity.warning,
    sampleExplanationEn:
      "Recorded fault code from the selected diagnostic source. Confirm with a certified workshop.",
    sampleExplanationAr:
      "كود عطل مسجل من مصدر الفحص المختار. يُرجى تأكيده في مركز صيانة معتمد.",
  };
}

export function deriveScanStatusFromCodes(
  severities: DiagnosticSeverity[],
  isSimulated: boolean,
): {
  status: StatusTone;
  statusLabelEn: string;
  statusLabelAr: string;
  recommendationEn: string;
  recommendationAr: string;
} {
  if (severities.length === 0) {
    return {
      status: StatusTone.healthy,
      statusLabelEn: isSimulated ? "Healthy (Simulated)" : "No Fault Codes",
      statusLabelAr: isSimulated ? "سليم (محاكاة)" : "لا توجد أعطال",
      recommendationEn:
        "No diagnostic trouble codes were reported in this snapshot.",
      recommendationAr: "لم يتم رصد أي أكواد أعطال في هذا الفحص.",
    };
  }

  if (severities.includes(DiagnosticSeverity.critical)) {
    return {
      status: StatusTone.critical,
      statusLabelEn: isSimulated
        ? "Service Urgent (Simulated)"
        : "Service Urgent",
      statusLabelAr: isSimulated ? "صيانة عاجلة (محاكاة)" : "صيانة عاجلة",
      recommendationEn:
        "Critical fault code present. Avoid prolonged driving and consult a certified technician.",
      recommendationAr:
        "يوجد كود عطل حرج. يُنصح بتجنب القيادة الطويلة ومراجعة فني معتمد.",
    };
  }

  return {
    status: StatusTone.warning,
    statusLabelEn: isSimulated
      ? "Attention Needed (Simulated)"
      : "Attention Needed",
    statusLabelAr: isSimulated ? "يحتاج انتباه (محاكاة)" : "يحتاج انتباه",
    recommendationEn:
      "Fault code(s) recorded. Review findings or consult a certified workshop before repairs.",
    recommendationAr:
      "تم رصد أكواد أعطال. راجع التفاصيل أو استشر مركز صيانة معتمد.",
  };
}

export function parseRawDiagnosticUploadOnServer(
  rawContent: string,
  format: "json" | "csv",
) {
  const bytes = Buffer.byteLength(rawContent, "utf8");
  if (bytes === 0) {
    throw new BadRequestException({
      error: "EMPTY_UPLOAD",
      message: "Diagnostic payload cannot be empty.",
    });
  }
  if (bytes > MAX_DIAGNOSTIC_UPLOAD_BYTES) {
    throw new BadRequestException({
      error: "PAYLOAD_TOO_LARGE",
      message: "Diagnostic payload exceeds the 256 KB maximum limit.",
    });
  }

  const validateSeverity = (
    raw: string | undefined,
  ): DiagnosticSeverity | undefined => {
    if (!raw) return undefined;
    const normalized = raw.trim().toLowerCase();
    if (normalized === "info") return DiagnosticSeverity.info;
    if (normalized === "warning") return DiagnosticSeverity.warning;
    if (normalized === "critical") return DiagnosticSeverity.critical;
    throw new BadRequestException({
      error: "INVALID_SEVERITY",
      message: `Invalid severity "${raw}". Allowed values: info, warning, critical.`,
    });
  };

  if (format === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawContent);
    } catch {
      throw new BadRequestException({
        error: "INVALID_JSON",
        message: "Invalid JSON syntax in diagnostic import payload.",
      });
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new BadRequestException({
        error: "INVALID_JSON_SCHEMA",
        message: "JSON root must be an object containing a codes array.",
      });
    }
    const root = parsed as Record<string, unknown>;
    if (!Array.isArray(root.codes)) {
      throw new BadRequestException({
        error: "INVALID_JSON_SCHEMA",
        message: "Missing or invalid codes array in JSON payload.",
      });
    }
    if (root.codes.length > MAX_DIAGNOSTIC_CODES) {
      throw new BadRequestException({
        error: "TOO_MANY_DTCS",
        message: `Diagnostic scan cannot exceed ${MAX_DIAGNOSTIC_CODES} DTC codes.`,
      });
    }

    const seen = new Set<string>();
    const codes: Array<{
      code: string;
      severity?: DiagnosticSeverity;
      description?: string;
    }> = [];

    for (const item of root.codes) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new BadRequestException({
          error: "INVALID_DTC_ENTRY",
          message: "Each entry inside codes must be an object.",
        });
      }
      const row = item as Record<string, unknown>;
      const code =
        typeof row.code === "string" ? row.code.trim().toUpperCase() : "";
      if (!DTC_CODE_REGEX.test(code)) {
        throw new BadRequestException({
          error: "INVALID_DTC_CODE",
          message: `Invalid DTC code "${String(row.code ?? "")}".`,
        });
      }
      if (seen.has(code)) {
        throw new BadRequestException({
          error: "DUPLICATE_DTC_CODE",
          message: `Duplicate DTC code "${code}" inside uploaded payload.`,
        });
      }
      seen.add(code);
      codes.push({
        code,
        severity: validateSeverity(
          typeof row.severity === "string" ? row.severity : undefined,
        ),
        description:
          typeof row.description === "string"
            ? row.description.trim().slice(0, 300)
            : undefined,
      });
    }

    const telemetry =
      root.telemetry && typeof root.telemetry === "object"
        ? (root.telemetry as Record<string, unknown>)
        : {};

    return {
      sourceType: ScanSourceType.upload_json,
      adapterName:
        typeof root.adapterName === "string" && root.adapterName.trim()
          ? root.adapterName.trim().slice(0, 120)
          : "JSON Diagnostic Upload",
      rpm:
        typeof telemetry.rpm === "number" ? Math.round(telemetry.rpm) : undefined,
      coolantTempC:
        typeof telemetry.coolantTempC === "number"
          ? Math.round(telemetry.coolantTempC)
          : undefined,
      batteryVoltage:
        typeof telemetry.batteryVoltage === "string"
          ? telemetry.batteryVoltage.trim()
          : undefined,
      codes,
    };
  }

  // CSV format: header row `code,...`
  const lines = rawContent
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new BadRequestException({
      error: "INVALID_CSV",
      message: "CSV import must include a header row and at least one DTC row.",
    });
  }
  const headers = lines[0]!.split(",").map((h) => h.trim().toLowerCase());
  const codeIdx = headers.indexOf("code");
  if (codeIdx === -1) {
    throw new BadRequestException({
      error: "INVALID_CSV",
      message: "CSV header must include a `code` column.",
    });
  }
  const severityIdx = headers.indexOf("severity");
  const descIdx = headers.indexOf("description");
  const rpmIdx = headers.indexOf("rpm");
  const coolantIdx = headers.indexOf("coolanttempc");
  const voltIdx = headers.indexOf("batteryvoltage");

  if (lines.length - 1 > MAX_DIAGNOSTIC_CODES) {
    throw new BadRequestException({
      error: "TOO_MANY_DTCS",
      message: `Diagnostic scan cannot exceed ${MAX_DIAGNOSTIC_CODES} DTC codes.`,
    });
  }

  const seen = new Set<string>();
  const codes: Array<{
    code: string;
    severity?: DiagnosticSeverity;
    description?: string;
  }> = [];
  let rpm: number | undefined;
  let coolantTempC: number | undefined;
  let batteryVoltage: string | undefined;

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i]!.split(",").map((c) => c.trim());
    const code = (cols[codeIdx] ?? "").toUpperCase();
    if (!DTC_CODE_REGEX.test(code)) {
      throw new BadRequestException({
        error: "INVALID_DTC_CODE",
        message: `Invalid DTC code "${code}" on CSV line ${i + 1}.`,
      });
    }
    if (seen.has(code)) {
      throw new BadRequestException({
        error: "DUPLICATE_DTC_CODE",
        message: `Duplicate DTC code "${code}" on CSV line ${i + 1}.`,
      });
    }
    seen.add(code);

    const severityRaw = severityIdx >= 0 ? cols[severityIdx] : undefined;
    const descRaw = descIdx >= 0 ? cols[descIdx] : undefined;
    codes.push({
      code,
      severity: validateSeverity(severityRaw),
      description: descRaw ? descRaw.slice(0, 300) : undefined,
    });

    if (rpm === undefined && rpmIdx >= 0 && cols[rpmIdx]) {
      const parsed = Number(cols[rpmIdx]);
      if (!Number.isFinite(parsed)) {
        throw new BadRequestException({
          error: "INVALID_SCAN_READINGS",
          message: `Invalid RPM value on CSV line ${i + 1}.`,
        });
      }
      rpm = Math.round(parsed);
    }
    if (coolantTempC === undefined && coolantIdx >= 0 && cols[coolantIdx]) {
      const parsed = Number(cols[coolantIdx]);
      if (!Number.isFinite(parsed)) {
        throw new BadRequestException({
          error: "INVALID_SCAN_READINGS",
          message: `Invalid coolantTempC value on CSV line ${i + 1}.`,
        });
      }
      coolantTempC = Math.round(parsed);
    }
    if (!batteryVoltage && voltIdx >= 0 && cols[voltIdx]) {
      batteryVoltage = cols[voltIdx];
    }
  }

  return {
    sourceType: ScanSourceType.upload_csv,
    adapterName: "CSV Diagnostic Upload",
    rpm,
    coolantTempC,
    batteryVoltage,
    codes,
  };
}
