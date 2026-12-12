import { getApiBaseUrl } from "./repository-mode";
import { DataLayerError, type DataErrorCode } from "./rules";
import type {
  DemoUser,
  DistanceUnit,
  ObdProtocolPreference,
  OnboardingStatus,
  Permission,
  VeyroRole,
} from "@/types/veyro";

export interface BackendHealthPayload {
  status: "ok" | "degraded";
  service: string;
  version: string;
  database: {
    status: "up" | "down";
    latencyMs: number;
  };
  timestamp: string;
}

export interface ApiAuthUserPayload {
  id: string;
  role: VeyroRole;
  handle: string;
  email: string | null;
  phone: string | null;
  displayName: { en: string; ar: string };
  avatarInitials: string;
  governorate: { en: string; ar: string };
  summaryHint: { en: string; ar: string };
  providerProfileId?: string;
  onboardingStatus?: OnboardingStatus;
  active: boolean;
  sessionId: string;
  sessionExpiresAt: string;
  permissions: readonly Permission[];
}

export interface ApiAuthSessionResponse {
  user: ApiAuthUserPayload;
  session: {
    id: string;
    expiresAt: string;
  };
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresInSeconds: number;
}

export interface ApiAuthMeResponse {
  user: ApiAuthUserPayload;
  permissions: readonly Permission[];
  session: {
    id: string;
    expiresAt: string;
  };
  driverPreference?: {
    preferredLocale: "en" | "ar";
    distanceUnit: DistanceUnit;
    scanRemindersEnabled: boolean;
    maintenanceAlertsEnabled: boolean;
    preferredObdProtocol: ObdProtocolPreference;
  } | null;
  providerProfile?: {
    id: string;
    workshopNameEn: string;
    workshopNameAr: string;
    onboardingStatus: OnboardingStatus;
    suspended: boolean;
  } | null;
}

export interface ApiAuthCapabilities {
  googleAvailable?: boolean;
  registrationRoles: ("driver" | "provider")[];
  disallowedRegistrationRoles: ("admin" | "owner")[];
  passwordRecovery: {
    available: boolean;
    channel: "none" | "smtp" | "sms";
    reason: {
      en: string;
      ar: string;
    };
  };
  sessionPolicy: {
    accessTokenTtlSeconds: number;
    refreshSessionTtlDays: number;
    cookieNames: {
      access: string;
      refresh: string;
    };
  };
}

interface ApiErrorPayload {
  statusCode?: number;
  error?: string;
  message?: string;
  localizedMessage?: {
    en?: string;
    ar?: string;
  };
}

const SKIP_REFRESH_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/provider-onboarding",
  "/auth/refresh",
  "/auth/logout",
  "/auth/forgot-password",
  "/auth/reset-password",
]);

let inFlightRefresh: Promise<boolean> | null = null;

function mapStatusToErrorCode(status: number): DataErrorCode {
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  return "VALIDATION";
}

async function performRawFetch(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-VEYRO-Client": "web",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new DataLayerError("VALIDATION", {
      en: "Could not connect to VEYRO. Check your connection and try again.",
      ar: "تعذّر الاتصال بـ VEYRO. تحقق من اتصالك وحاول مرة أخرى.",
    });
  }
}

export async function tryRefreshApiSession(): Promise<boolean> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }
  inFlightRefresh = (async () => {
    try {
      const baseUrl = getApiBaseUrl();
      const response = await performRawFetch(`${baseUrl}/auth/refresh`, {
        method: "POST",
        body: JSON.stringify({}),
        cache: "no-store",
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function veyroHttpRequest<T>(
  path: string,
  init?: RequestInit & { skipAutoRefresh?: boolean },
): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const fullUrl = `${baseUrl}${normalizedPath}`;

  let response = await performRawFetch(fullUrl, init);

  if (
    response.status === 401 &&
    !init?.skipAutoRefresh &&
    !SKIP_REFRESH_PATHS.has(normalizedPath)
  ) {
    const refreshed = await tryRefreshApiSession();
    if (refreshed) {
      response = await performRawFetch(fullUrl, init);
    }
  }

  if (!response.ok) {
    let parsed: ApiErrorPayload | null = null;
    try {
      parsed = (await response.json()) as ApiErrorPayload;
    } catch {
      parsed = null;
    }

    const fallbackEn =
      parsed?.message || `HTTP ${response.status} from ${normalizedPath}`;
    const fallbackAr =
      parsed?.localizedMessage?.ar ||
      `فشل الطلب من الخادم (${response.status}).`;

    throw new DataLayerError(
      mapStatusToErrorCode(response.status),
      {
        en: parsed?.localizedMessage?.en || fallbackEn,
        ar: fallbackAr,
      },
      {
        statusCode: parsed?.statusCode ?? response.status,
        apiError: parsed?.error,
      },
    );
  }

  return (await response.json()) as T;
}

export function mapApiUserToDemoUser(user: ApiAuthUserPayload): DemoUser {
  return {
    id: user.id,
    email: user.email ?? undefined,
    role: user.role,
    displayName: user.displayName,
    handle: user.handle,
    avatarInitials: user.avatarInitials,
    governorate: user.governorate,
    providerProfileId: user.providerProfileId,
    summaryHint: user.summaryHint,
    active: user.active,
  };
}

export async function fetchApiHealth(): Promise<BackendHealthPayload> {
  return veyroHttpRequest<BackendHealthPayload>("/health", {
    method: "GET",
    cache: "no-store",
    skipAutoRefresh: true,
  });
}

export async function fetchAuthCapabilities(): Promise<ApiAuthCapabilities> {
  return veyroHttpRequest<ApiAuthCapabilities>("/auth/capabilities", {
    method: "GET",
    cache: "no-store",
    skipAutoRefresh: true,
  });
}

export async function fetchCurrentAuthMe(): Promise<ApiAuthMeResponse> {
  return veyroHttpRequest<ApiAuthMeResponse>("/auth/me", {
    method: "GET",
    cache: "no-store",
  });
}

export async function loginWithPasswordApi(input: {
  identifier: string;
  password: string;
  portal?: "consumer" | "admin";
}): Promise<ApiAuthSessionResponse> {
  return veyroHttpRequest<ApiAuthSessionResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
    cache: "no-store",
    skipAutoRefresh: true,
  });
}

export async function registerPublicAccountApi(input: {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
  role?: "driver" | "provider";
  acceptedTerms?: boolean;
}): Promise<ApiAuthSessionResponse> {
  return veyroHttpRequest<ApiAuthSessionResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
    cache: "no-store",
    skipAutoRefresh: true,
  });
}

export async function registerProviderOnboardingApi(
  input: Record<string, unknown>,
): Promise<ApiAuthSessionResponse> {
  return veyroHttpRequest<ApiAuthSessionResponse>("/auth/provider-onboarding", {
    method: "POST",
    body: JSON.stringify(input),
    cache: "no-store",
    skipAutoRefresh: true,
  });
}

export async function updateCurrentProfileApi(input: {
  displayNameEn?: string;
  displayNameAr?: string;
  governorateEn?: string;
  governorateAr?: string;
  phone?: string;
  preferredLocale?: "en" | "ar";
  distanceUnit?: DistanceUnit;
  preferredObdProtocol?: ObdProtocolPreference;
}): Promise<ApiAuthMeResponse> {
  return veyroHttpRequest<ApiAuthMeResponse>("/auth/me", {
    method: "PATCH",
    body: JSON.stringify(input),
    cache: "no-store",
  });
}

export async function logoutApiSession(): Promise<void> {
  try {
    await veyroHttpRequest<{ ok: boolean }>("/auth/logout", {
      method: "POST",
      body: JSON.stringify({}),
      cache: "no-store",
      skipAutoRefresh: true,
    });
  } catch {
    // Always allow local client state clearing on explicit sign out.
  }
}
