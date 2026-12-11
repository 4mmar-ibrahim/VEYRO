import { DataLayerError } from "./rules";

export type VeyroDataSourceMode = "demo" | "api";

export function getDataSourceMode(): VeyroDataSourceMode {
  const raw = process.env.NEXT_PUBLIC_VEYRO_DATA_SOURCE?.trim().toLowerCase();
  if (raw === "api") {
    return "api";
  }
  return "demo";
}

export function isApiMode(): boolean {
  return getDataSourceMode() === "api";
}

export function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_VEYRO_API_URL?.trim();
  if (!raw) {
    throw new DataLayerError("VALIDATION", {
      en: "NEXT_PUBLIC_VEYRO_API_URL is required when NEXT_PUBLIC_VEYRO_DATA_SOURCE=api.",
      ar: "متغير NEXT_PUBLIC_VEYRO_API_URL مطلوب عند تفعيل وضع الـ HTTP API.",
    });
  }
  return raw.replace(/\/+$/, "");
}

/**
 * Ensures demo localStorage repositories never silently run when HTTP API mode is active.
 */
export function assertDemoModeForFeature(operationName: string): void {
  if (isApiMode()) {
    throw new DataLayerError("CONFLICT", {
      en: `HTTP API mode is active; "${operationName}" requires its Stage 2+ NestJS endpoint (${getApiBaseUrl()}) and will not silently fall back to local demo storage.`,
      ar: `وضع الـ HTTP API مفعل؛ العملية "${operationName}" تتطلب نقطة اتصال الخادم في المرحلة ٢ ولن تعود صامتةً إلى التخزين التجريبي المحلي.`,
    });
  }
}
