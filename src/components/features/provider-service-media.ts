import type { AppDictionary } from "@/i18n/get-dictionary";
import type { Locale, LocalizedText } from "@/types/veyro";

export const MAX_SERVICE_IMAGE_BYTES = 200 * 1024; // 200 KB
export const MAX_SERVICE_IMAGE_DATA_URL_LENGTH = 300_000;

export interface ServiceMediaPreset {
  id: "diagnostics" | "maintenance" | "electrical" | "exhaust";
  url: string;
  label: LocalizedText;
  subtitle: LocalizedText;
}

export const SERVICE_MEDIA_PRESETS: readonly ServiceMediaPreset[] = [
  {
    id: "diagnostics",
    url: "/images/services/diagnostics-bay.svg",
    label: {
      en: "Diagnostics Bay",
      ar: "وحدة الفحص والتشخيص",
    },
    subtitle: {
      en: "OBD-II scanner & ECU telemetry bay",
      ar: "محطة فحص الأعطال وقراءة بيانات الكمبيوتر",
    },
  },
  {
    id: "maintenance",
    url: "/images/services/maintenance-lift.svg",
    label: {
      en: "Maintenance Lift",
      ar: "رافعة الصيانة الدورية",
    },
    subtitle: {
      en: "Hydraulic bay for periodic & mechanical care",
      ar: "رافعة هيدروليكية للصيانة الدورية والميكانيكا",
    },
  },
  {
    id: "electrical",
    url: "/images/services/electrical-bench.svg",
    label: {
      en: "Electrical Bench",
      ar: "منصة اختبار الكهرباء",
    },
    subtitle: {
      en: "Battery, alternator & wiring diagnostics",
      ar: "اختبار البطارية والدينامو والضفيرة الكهربائية",
    },
  },
  {
    id: "exhaust",
    url: "/images/services/exhaust-analyzer.svg",
    label: {
      en: "Exhaust & Emissions Analyzer",
      ar: "جهاز تحليل العادم والانبعاثات",
    },
    subtitle: {
      en: "Catalytic, O2 & emissions inspection rig",
      ar: "فحص علبة البيئة وحساسات الأكسجين والانبعاثات",
    },
  },
] as const;

export const DEFAULT_SERVICE_IMAGE_URL = "/images/services/diagnostics-bay.svg";

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export function isPresetServiceImageUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return SERVICE_MEDIA_PRESETS.some((preset) => preset.url === trimmed);
}

export function getPresetLabelFromDict(
  presetId: ServiceMediaPreset["id"],
  dict: AppDictionary,
): string {
  switch (presetId) {
    case "diagnostics":
      return dict.provider.serviceEditor.media.presetDiagnostics;
    case "maintenance":
      return dict.provider.serviceEditor.media.presetMaintenance;
    case "electrical":
      return dict.provider.serviceEditor.media.presetElectrical;
    case "exhaust":
      return dict.provider.serviceEditor.media.presetExhaust;
  }
}

function estimateBase64Bytes(base64Payload: string): number {
  const cleaned = base64Payload.replace(/\s+/g, "");
  const padding = cleaned.endsWith("==") ? 2 : cleaned.endsWith("=") ? 1 : 0;
  return Math.floor((cleaned.length * 3) / 4) - padding;
}

export interface ServiceImageValidationResult {
  valid: boolean;
  normalized?: string;
  error?: string;
}

export function validateServiceImageInput(
  rawInput: string | undefined,
  locale: Locale,
  dict?: AppDictionary,
): ServiceImageValidationResult {
  const trimmed = rawInput?.trim() ?? "";
  if (!trimmed) {
    return { valid: true, normalized: undefined };
  }

  // 1. Local /images/... paths
  if (trimmed.startsWith("/")) {
    const isSafeLocalPath =
      /^\/images\/[a-zA-Z0-9_/-]+\.(svg|png|jpe?g|webp)$/i.test(trimmed) &&
      !trimmed.includes("..");
    if (!isSafeLocalPath) {
      return {
        valid: false,
        error:
          dict?.provider.serviceEditor.media.imageUrlError ??
          (locale === "ar"
            ? "يرجى إدخال رابط صورة محلي صالح يبدأ بـ /images/ بصيغة SVG أو PNG أو JPG أو WebP."
            : "Enter a valid local /images/... path (SVG, PNG, JPG, or WebP)."),
      };
    }
    return { valid: true, normalized: trimmed };
  }

  // 2. Base64-encoded data:image/(png|jpeg|webp)
  if (trimmed.startsWith("data:")) {
    const match = trimmed.match(
      /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i,
    );
    if (!match) {
      return {
        valid: false,
        error:
          dict?.provider.serviceEditor.media.imageFormatError ??
          (locale === "ar"
            ? "صيغة الصورة غير مدعومة. يرجى اختيار PNG أو JPG أو WebP."
            : "Unsupported image format. Please choose PNG, JPG, or WebP."),
      };
    }

    const decodedBytes = estimateBase64Bytes(match[2] ?? "");
    if (
      decodedBytes > MAX_SERVICE_IMAGE_BYTES ||
      trimmed.length > MAX_SERVICE_IMAGE_DATA_URL_LENGTH
    ) {
      return {
        valid: false,
        error:
          locale === "ar"
            ? "حجم الصورة كبير جداً. الحد الأقصى المسموح به هو 200 كيلوبايت."
            : "Image exceeds the 200 KB demo upload limit. Please pick a smaller file or preset.",
      };
    }

    return { valid: true, normalized: trimmed };
  }

  // 3. HTTPS URLs only
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return {
        valid: false,
        error:
          dict?.provider.serviceEditor.media.imageUrlError ??
          (locale === "ar"
            ? "يجب أن يبدأ الرابط الخارجي بـ https:// أو يكون مساراً محلياً /images/..."
            : "External image URLs must use https:// or a local /images/... path."),
      };
    }
    return { valid: true, normalized: trimmed };
  } catch {
    return {
      valid: false,
      error:
        dict?.provider.serviceEditor.media.imageUrlError ??
        (locale === "ar"
          ? "يرجى إدخال رابط صورة صالح (/images/... أو https://) أو رفع صورة صالحة."
          : "Please enter a valid relative (/images/...) or https:// image URL, or upload an image."),
    };
  }
}

export async function readServiceImageFile(
  file: File,
  locale: Locale,
  dict?: AppDictionary,
): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
    return {
      ok: false,
      error:
        dict?.provider.serviceEditor.media.imageFormatError ??
        (locale === "ar"
          ? "صيغة الصورة غير مدعومة. يرجى اختيار PNG أو JPG أو WebP."
          : "Unsupported image format. Please choose PNG, JPG, or WebP."),
    };
  }

  if (file.size > MAX_SERVICE_IMAGE_BYTES) {
    return {
      ok: false,
      error:
        locale === "ar"
          ? "حجم الصورة يتجاوز الحد الأقصى المسموح به (200 كيلوبايت)."
          : "Image file is too large. Maximum allowed size is 200 KB.",
    };
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Unexpected file read result"));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error("File read failed"));
    reader.readAsDataURL(file);
  }).catch(() => "");

  const validation = validateServiceImageInput(dataUrl, locale, dict);
  if (!validation.valid || !validation.normalized) {
    return {
      ok: false,
      error:
        validation.error ??
        (locale === "ar"
          ? "تعذر قراءة ملف الصورة المختار."
          : "Could not read the selected image file."),
    };
  }

  return { ok: true, dataUrl: validation.normalized };
}
