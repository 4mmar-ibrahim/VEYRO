import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export interface GoogleGeolocateApiResponse {
  ok: boolean;
  configured: boolean;
  source: "google_geolocation" | "unconfigured" | "error";
  isExact: boolean;
  accuracyMeters: number | null;
  location: {
    lat: number;
    lng: number;
    labelEn: string;
    labelAr: string;
  } | null;
  errorMessage?: string;
}

async function reverseWithGoogle(
  lat: number,
  lng: number,
  apiKey: string,
): Promise<{ labelEn: string; labelAr: string } | null> {
  try {
    const [arRes, enRes] = await Promise.all([
      fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=ar&key=${encodeURIComponent(apiKey)}`,
        { cache: "no-store" },
      ),
      fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=en&key=${encodeURIComponent(apiKey)}`,
        { cache: "no-store" },
      ),
    ]);
    const arJson = (await arRes.json()) as {
      status?: string;
      results?: Array<{ formatted_address?: string }>;
    };
    const enJson = (await enRes.json()) as {
      status?: string;
      results?: Array<{ formatted_address?: string }>;
    };
    const labelAr = arJson.results?.[0]?.formatted_address;
    const labelEn = enJson.results?.[0]?.formatted_address;
    if (labelAr || labelEn) {
      return {
        labelAr: labelAr ?? labelEn ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        labelEn: labelEn ?? labelAr ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function POST() {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim() ?? "";
  if (!apiKey) {
    return NextResponse.json<GoogleGeolocateApiResponse>({
      ok: false,
      configured: false,
      source: "unconfigured",
      isExact: false,
      accuracyMeters: null,
      location: null,
      errorMessage: "GOOGLE_MAPS_API_KEY is not configured",
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://www.googleapis.com/geolocation/v1/geolocate?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ considerIp: true }),
        cache: "no-store",
        signal: controller.signal,
      },
    );

    if (!res.ok) {
      return NextResponse.json<GoogleGeolocateApiResponse>({
        ok: false,
        configured: true,
        source: "error",
        isExact: false,
        accuracyMeters: null,
        location: null,
        errorMessage: `Google Geolocation HTTP ${res.status}`,
      });
    }

    const json = (await res.json()) as {
      location?: { lat?: number; lng?: number };
      accuracy?: number;
    };

    const lat = json.location?.lat;
    const lng = json.location?.lng;
    const accuracyMeters =
      typeof json.accuracy === "number" ? Math.round(json.accuracy) : null;

    if (typeof lat !== "number" || typeof lng !== "number") {
      return NextResponse.json<GoogleGeolocateApiResponse>({
        ok: false,
        configured: true,
        source: "error",
        isExact: false,
        accuracyMeters,
        location: null,
        errorMessage: "Missing coordinates from Google Geolocation API",
      });
    }

    // Precision check: Wi-Fi/GPS fixes have <= 500m accuracy; IP-only fixes can be 5km-100km
    const isExact = accuracyMeters !== null && accuracyMeters <= 500;
    const labels = (await reverseWithGoogle(lat, lng, apiKey)) ?? {
      labelEn: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      labelAr: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    };

    return NextResponse.json<GoogleGeolocateApiResponse>({
      ok: true,
      configured: true,
      source: "google_geolocation",
      isExact,
      accuracyMeters,
      location: {
        lat,
        lng,
        labelEn: labels.labelEn,
        labelAr: labels.labelAr,
      },
    });
  } catch (error) {
    return NextResponse.json<GoogleGeolocateApiResponse>({
      ok: false,
      configured: true,
      source: "error",
      isExact: false,
      accuracyMeters: null,
      location: null,
      errorMessage:
        error instanceof Error ? error.message : "Google Geolocation failed",
    });
  } finally {
    clearTimeout(timer);
  }
}
