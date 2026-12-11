import type { Locale } from "@/types/veyro";

export type FieldErrors<T extends string> = Partial<Record<T, string>>;

export function isBlank(value: string): boolean {
  return value.trim().length === 0;
}

export function validateMinLength(
  value: string,
  min: number,
  locale: Locale,
  fieldLabel: string,
): string | undefined {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return locale === "ar"
      ? `حقل "${fieldLabel}" مطلوب.`
      : `"${fieldLabel}" is required.`;
  }
  if (trimmed.length < min) {
    return locale === "ar"
      ? `يجب أن يحتوي "${fieldLabel}" على ${min} أحرف على الأقل.`
      : `"${fieldLabel}" must be at least ${min} characters.`;
  }
  return undefined;
}

export function validateOptionalMinLength(
  value: string,
  min: number,
  max: number,
  locale: Locale,
  fieldLabel: string,
): string | undefined {
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.length < min) {
    return locale === "ar"
      ? `إذا أدخلت "${fieldLabel}" فيجب ألا يقل عن ${min} أحرف.`
      : `If provided, "${fieldLabel}" must be at least ${min} characters.`;
  }
  if (trimmed.length > max) {
    return locale === "ar"
      ? `يجب ألا يتجاوز "${fieldLabel}" ${max} حرفاً.`
      : `"${fieldLabel}" must be at most ${max} characters.`;
  }
  return undefined;
}

export function validateOptionalVin(
  value: string,
  locale: Locale,
): string | undefined {
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.length < 6 || trimmed.length > 24) {
    return locale === "ar"
      ? "المرجع التجريبي لرقم الشاسيه يجب أن يكون بين 6 و 24 حرفاً."
      : "Synthetic VIN reference must be between 6 and 24 characters.";
  }
  if (!/^[A-Za-z0-9-]+$/.test(trimmed)) {
    return locale === "ar"
      ? "استخدم أحرفاً إنجليزية وأرقاماً وشرطة (-) فقط لرقم الشاسيه."
      : "Use letters, numbers, and hyphens (-) only for VIN.";
  }
  return undefined;
}

export function validateIntegerRange(
  value: number,
  min: number,
  max: number,
  locale: Locale,
  fieldLabel: string,
): string | undefined {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    return locale === "ar"
      ? `أدخل رقماً صحيحاً لحقل "${fieldLabel}".`
      : `Enter a valid whole number for "${fieldLabel}".`;
  }
  if (value < min || value > max) {
    return locale === "ar"
      ? `يجب أن تكون قيمة "${fieldLabel}" بين ${min} و ${max}.`
      : `"${fieldLabel}" must be between ${min} and ${max}.`;
  }
  return undefined;
}

export function validateCommercialRegRef(
  value: string,
  locale: Locale,
): string | undefined {
  const trimmed = value.trim();
  if (trimmed.length < 5) {
    return locale === "ar"
      ? "رقم السجل التجاري المرجعي يجب ألا يقل عن 5 أحرف."
      : "Commercial registration reference must be at least 5 characters.";
  }
  if (!/^[A-Za-z0-9-]+$/.test(trimmed)) {
    return locale === "ar"
      ? "استخدم أحرفاً إنجليزية وأرقاماً وشرطة (-) فقط."
      : "Use letters, numbers, and hyphens (-) only.";
  }
  return undefined;
}
