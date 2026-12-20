import type {
  DiagnosticCode,
  DiagnosticKnowledgeEntry,
  LocalizedText,
  StatusTone,
} from "@/types/veyro";

interface SampleDtcEntry {
  system: LocalizedText;
  description: LocalizedText;
  defaultSeverity: "info" | "warning" | "critical";
  sampleExplanation: LocalizedText;
}

const SAMPLE_DTC_MAP: Record<string, SampleDtcEntry> = {
  P0300: {
    system: { en: "Ignition / Powertrain", ar: "الإشعال / مجموعة الحركة" },
    description: {
      en: "Random or multiple cylinder misfire detected",
      ar: "رصد تقطيع عشوائي أو متعدد في الإشعال",
    },
    defaultSeverity: "warning",
    sampleExplanation: {
      en: "Sample explanation: The engine control unit observed uneven combustion across cylinders. Common demo causes include worn spark plugs, ignition coils, or vacuum leaks.",
      ar: "توضيح تجريبي: رصدت وحدة التحكم عدم انتظام الاحتراق في أكثر من أسطوانة. الأسباب الشائعة تشمل شمعات الإشعال أو ملفات الإشعال أو تسريب هواء.",
    },
  },
  P0302: {
    system: { en: "Ignition / Powertrain", ar: "الإشعال / مجموعة الحركة" },
    description: {
      en: "Cylinder 2 misfire detected",
      ar: "رصد تقطيع إشعال في الأسطوانة ٢",
    },
    defaultSeverity: "warning",
    sampleExplanation: {
      en: "Sample explanation: Misfire isolated to cylinder 2. Inspect cylinder 2 coil pack, spark plug gap, and fuel injector pulse.",
      ar: "توضيح تجريبي: تقطيع الإشعال متركز في الأسطوانة رقم ٢. يُنصح بفحص بوجيه وملف الأسطوانة ٢ وحاقن الوقود.",
    },
  },
  P0171: {
    system: { en: "Fuel & Air Metering", ar: "خليط الوقود والهواء" },
    description: {
      en: "System too lean (Bank 1)",
      ar: "نسبة الوقود فقيرة في الخليط (الضفة ١)",
    },
    defaultSeverity: "info",
    sampleExplanation: {
      en: "Sample explanation: Air-to-fuel ratio on Bank 1 shows excess air or insufficient fuel delivery. Check intake hoses, MAF sensor, and fuel pressure.",
      ar: "توضيح تجريبي: خليط الهواء والوقود يميل للفقر في الضفة ١. افحص خراطيم السحب وحساس الهواء وضغط طلمبة الوقود.",
    },
  },
  P0420: {
    system: { en: "Emissions / Exhaust", ar: "العادم والانبعاثات" },
    description: {
      en: "Catalyst system efficiency below threshold (Bank 1)",
      ar: "كفاءة علبة البيئة أقل من الحد المطلوب (الضفة ١)",
    },
    defaultSeverity: "critical",
    sampleExplanation: {
      en: "Sample explanation: Downstream oxygen sensor readings mirror upstream fluctuations, suggesting reduced catalytic converter efficiency or exhaust leak.",
      ar: "توضيح تجريبي: قراءات حساس الشكمان الخلفي قريبة من الأمامي مما يشير لانخفاض كفاءة علبة البيئة أو تسريب عادم.",
    },
  },
  P0217: {
    system: { en: "Cooling System", ar: "منظومة التبريد" },
    description: {
      en: "Engine coolant over-temperature condition",
      ar: "ارتفاع حرارة سائل تبريد المحرك عن الحد الآمن",
    },
    defaultSeverity: "critical",
    sampleExplanation: {
      en: "Sample explanation: Coolant temperature exceeded normal operating limits. Stop safely when possible and verify coolant level, radiator fan, and thermostat.",
      ar: "توضيح تجريبي: تجاوزت حرارة التبريد الحد الطبيعي. يُنصح بالتوقف الآمن وفحص مستوى المياه ومروحة التبريد والترموستات.",
    },
  },
  P0118: {
    system: { en: "Cooling Sensors", ar: "حساسات التبريد" },
    description: {
      en: "Engine coolant temperature sensor circuit high",
      ar: "ارتفاع إشارة دائرة حساس حرارة التبريد",
    },
    defaultSeverity: "warning",
    sampleExplanation: {
      en: "Sample explanation: ECT sensor voltage is reading higher than normal range, which may trigger cooling fans continuously or affect cold starts.",
      ar: "توضيح تجريبي: جهد حساس حرارة المياه مرتفع عن النطاق المعتاد، وقد يؤثر على تشغيل المروحة أو بدء التشغيل البارد.",
    },
  },
  P0562: {
    system: { en: "Charging & Electrical", ar: "الشحن والكهرباء" },
    description: {
      en: "System voltage low",
      ar: "انخفاض جهد منظومة الكهرباء",
    },
    defaultSeverity: "warning",
    sampleExplanation: {
      en: "Sample explanation: Control module detected battery/alternator voltage below expected threshold. Test battery health and alternator output.",
      ar: "توضيح تجريبي: رصدت الوحدة انخفاض جهد البطارية أو الدينامو عن الحد المطلوب. يُنصح باختبار البطارية والشحن.",
    },
  },
};

function inferSystemFromPrefix(code: string): LocalizedText {
  const prefix = code[0]?.toUpperCase();
  switch (prefix) {
    case "P":
      return { en: "Powertrain (Sample)", ar: "مجموعة الحركة (عينة)" };
    case "C":
      return { en: "Chassis (Sample)", ar: "الشاسيه والفرامل (عينة)" };
    case "B":
      return { en: "Body (Sample)", ar: "هيكل المركبة (عينة)" };
    case "U":
      return { en: "Network / CAN (Sample)", ar: "شبكة الاتصال (عينة)" };
    default:
      return { en: "OBD-II General", ar: "عام OBD-II" };
  }
}

export function getBaselineDtcEntries(): DiagnosticKnowledgeEntry[] {
  const baselineTime = "2026-12-01T10:00:00.000Z";
  return Object.entries(SAMPLE_DTC_MAP).map(([code, entry]) => ({
    id: `dtc_${code.toLowerCase()}`,
    code,
    system: entry.system,
    description: entry.description,
    defaultSeverity: entry.defaultSeverity,
    sampleExplanation: entry.sampleExplanation,
    reviewStatus: code === "P0171" ? "needs_update" : "reviewed",
    active: true,
    reviewerNote:
      code === "P0171"
        ? "Verify Arabic phrasing for intake vacuum leak causes."
        : undefined,
    updatedAt: baselineTime,
    updatedByUserId: "usr_adm_nadia",
  }));
}

export function buildDiagnosticCode(
  rawCode: string,
  overrideSeverity?: "info" | "warning" | "critical",
  overrideDescription?: string,
  knowledgeEntries?: DiagnosticKnowledgeEntry[],
): DiagnosticCode {
  const code = rawCode.trim().toUpperCase();
  const curated = knowledgeEntries?.find((item) => item.code === code);
  if (curated) {
    if (curated.active) {
      return {
        code,
        system: curated.system,
        description: overrideDescription?.trim()
          ? { en: overrideDescription.trim(), ar: overrideDescription.trim() }
          : curated.description,
        severity: overrideSeverity ?? curated.defaultSeverity,
        sampleExplanation: curated.sampleExplanation,
      };
    }
    return {
      code,
      system: inferSystemFromPrefix(code),
      description: overrideDescription?.trim()
        ? { en: overrideDescription.trim(), ar: overrideDescription.trim() }
        : {
            en: `Diagnostic trouble code ${code} recorded`,
            ar: `تم رصد كود العطل ${code}`,
          },
      severity: overrideSeverity ?? "warning",
      sampleExplanation: {
        en: `Sample explanation: Generic OBD-II fault code ${code}. Consult a certified workshop or VEYRO AI assistant for vehicle-specific freeze-frame verification.`,
        ar: `توضيح تجريبي: كود عطل قياسي ${code}. راجع مركز صيانة معتمد أو المساعد الذكي للتحقق من القراءات التفصيلية.`,
      },
    };
  }
  const known = SAMPLE_DTC_MAP[code];
  if (known) {
    return {
      code,
      system: known.system,
      description: overrideDescription?.trim()
        ? { en: overrideDescription.trim(), ar: overrideDescription.trim() }
        : known.description,
      severity: overrideSeverity ?? known.defaultSeverity,
      sampleExplanation: known.sampleExplanation,
    };
  }

  return {
    code,
    system: inferSystemFromPrefix(code),
    description: overrideDescription?.trim()
      ? { en: overrideDescription.trim(), ar: overrideDescription.trim() }
      : {
          en: `Diagnostic trouble code ${code} recorded`,
          ar: `تم رصد كود العطل ${code}`,
        },
    severity: overrideSeverity ?? "warning",
    sampleExplanation: {
      en: `Sample explanation: Generic OBD-II fault code ${code}. Consult a certified workshop or VEYRO AI assistant for vehicle-specific freeze-frame verification.`,
      ar: `توضيح تجريبي: كود عطل قياسي ${code}. راجع مركز صيانة معتمد أو المساعد الذكي للتحقق من القراءات التفصيلية.`,
    },
  };
}
