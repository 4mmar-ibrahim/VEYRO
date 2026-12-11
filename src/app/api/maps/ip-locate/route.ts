import { NextResponse } from "next/server";
import {
  computeDistanceKm,
  DEFAULT_USER_LOCATION,
  EGYPT_AREA_PRESETS,
} from "@/lib/maps/google-maps";

export const dynamic = "force-dynamic";

export interface IpLocateResponse {
  ok: boolean;
  source: "network_ip" | "preset_fallback";
  location: {
    lat: number;
    lng: number;
    labelEn: string;
    labelAr: string;
  };
}

function extractClientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const candidate = (forwarded?.split(",")[0] ?? realIp ?? "").trim();
  if (
    !candidate ||
    candidate === "::1" ||
    candidate === "127.0.0.1" ||
    candidate.startsWith("192.168.") ||
    candidate.startsWith("10.") ||
    candidate.startsWith("172.")
  ) {
    return null;
  }
  return candidate;
}

async function fetchJsonTimeout<T>(url: string, timeoutMs = 3500): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
      headers: {
        "User-Agent": "VEYRO-VehicleApp/1.0",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function reverseResolveLabel(
  lat: number,
  lng: number,
  lang: "ar" | "en",
  fallbackCity?: string,
  fallbackCountry?: string,
): Promise<{ labelEn: string; labelAr: string }> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim() ?? "";
  if (apiKey) {
    try {
      const params = new URLSearchParams({
        latlng: `${lat},${lng}`,
        language: lang,
        key: apiKey,
      });
      const json = await fetchJsonTimeout<{
        status?: string;
        results?: Array<{ formatted_address?: string }>;
      }>(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`, 3500);
      const formatted = json.results?.[0]?.formatted_address;
      if (json.status === "OK" && formatted) {
        return { labelEn: formatted, labelAr: formatted };
      }
    } catch {
      // Fall through cleanly
    }
  }

  try {
    const [arRes, enRes] = await Promise.allSettled([
      fetchJsonTimeout<{ display_name?: string; address?: Record<string, string> }>(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=ar`,
        3500,
      ),
      fetchJsonTimeout<{ display_name?: string; address?: Record<string, string> }>(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=en`,
        3500,
      ),
    ]);

    const formatAddr = (
      res: PromiseSettledResult<{ display_name?: string; address?: Record<string, string> }>,
      separator: string,
    ) => {
      if (res.status !== "fulfilled") return null;
      const a = res.value.address;
      if (a) {
        const parts = [
          a.road || a.pedestrian || a.neighbourhood,
          a.suburb || a.city_district || a.town || a.city || a.state,
        ].filter(Boolean);
        if (parts.length > 0) return parts.join(separator);
      }
      return res.value.display_name?.split(",").slice(0, 3).join(separator) ?? null;
    };

    const labelAr = formatAddr(arRes, "، ");
    const labelEn = formatAddr(enRes, ", ");
    if (labelAr || labelEn) {
      return {
        labelAr: labelAr ?? labelEn ?? `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        labelEn: labelEn ?? labelAr ?? `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      };
    }
  } catch {
    // Fall through cleanly
  }

  const cityLabel = [fallbackCity, fallbackCountry].filter(Boolean).join(", ");
  if (cityLabel) {
    return { labelEn: cityLabel, labelAr: cityLabel };
  }

  const nearestPreset = [...EGYPT_AREA_PRESETS].sort(
    (a, b) => computeDistanceKm({ lat, lng }, a) - computeDistanceKm({ lat, lng }, b),
  )[0];
  return {
    labelEn: nearestPreset ? nearestPreset.labelEn : `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    labelAr: nearestPreset ? nearestPreset.labelAr : `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lang: "ar" | "en" = searchParams.get("lang") === "en" ? "en" : "ar";
  const clientIp = extractClientIp(request);

  // Provider 1: ipwho.is (HTTPS, no key, works for both client IP or server's current outbound IP)
  try {
    const targetUrl = clientIp
      ? `https://ipwho.is/${encodeURIComponent(clientIp)}`
      : "https://ipwho.is/";
    const data = await fetchJsonTimeout<{
      success?: boolean;
      latitude?: number;
      longitude?: number;
      city?: string;
      country?: string;
    }>(targetUrl, 3500);

    if (
      data.success !== false &&
      typeof data.latitude === "number" &&
      typeof data.longitude === "number"
    ) {
      const lat = Math.round(data.latitude * 100000) / 100000;
      const lng = Math.round(data.longitude * 100000) / 100000;
      const labels = await reverseResolveLabel(lat, lng, lang, data.city, data.country);
      return NextResponse.json<IpLocateResponse>({
        ok: true,
        source: "network_ip",
        location: { lat, lng, ...labels },
      });
    }
  } catch {
    // Try secondary provider
  }

  // Provider 2: ipapi.co
  try {
    const targetUrl = clientIp
      ? `https://ipapi.co/${encodeURIComponent(clientIp)}/json/`
      : "https://ipapi.co/json/";
    const data = await fetchJsonTimeout<{
      latitude?: number;
      longitude?: number;
      city?: string;
      country_name?: string;
      error?: boolean;
    }>(targetUrl, 3500);

    if (
      !data.error &&
      typeof data.latitude === "number" &&
      typeof data.longitude === "number"
    ) {
      const lat = Math.round(data.latitude * 100000) / 100000;
      const lng = Math.round(data.longitude * 100000) / 100000;
      const labels = await reverseResolveLabel(
        lat,
        lng,
        lang,
        data.city,
        data.country_name,
      );
      return NextResponse.json<IpLocateResponse>({
        ok: true,
        source: "network_ip",
        location: { lat, lng, ...labels },
      });
    }
  } catch {
    // Fall through cleanly
  }

  return NextResponse.json<IpLocateResponse>({
    ok: true,
    source: "preset_fallback",
    location: {
      lat: DEFAULT_USER_LOCATION.lat,
      lng: DEFAULT_USER_LOCATION.lng,
      labelEn: DEFAULT_USER_LOCATION.labelEn,
      labelAr: DEFAULT_USER_LOCATION.labelAr,
    },
  });
}
