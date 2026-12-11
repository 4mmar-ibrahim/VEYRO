import { NextResponse } from "next/server";
import {
  buildGoogleMapsUrl,
  computeDistanceKm,
  DEFAULT_USER_LOCATION,
  estimateDriveMinutes,
  type GooglePlaceProvider,
  type NearbyProvidersApiResponse,
} from "@/lib/maps/google-maps";

export const dynamic = "force-dynamic";

interface GooglePlacesApiPlaceResult {
  place_id?: string;
  name?: string;
  vicinity?: string;
  formatted_address?: string;
  rating?: number;
  user_ratings_total?: number;
  business_status?: string;
  types?: string[];
  opening_hours?: {
    open_now?: boolean;
  };
  geometry?: {
    location?: {
      lat?: number;
      lng?: number;
    };
  };
}

interface GooglePlaceDetailsResult {
  formatted_phone_number?: string;
  international_phone_number?: string;
  formatted_address?: string;
  website?: string;
  url?: string;
  opening_hours?: {
    open_now?: boolean;
  };
}

function parseCoordinate(
  raw: string | null,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPlaceDetails(
  placeId: string,
  lang: "ar" | "en",
  apiKey: string,
): Promise<GooglePlaceDetailsResult | null> {
  try {
    const params = new URLSearchParams({
      place_id: placeId,
      fields:
        "formatted_phone_number,international_phone_number,formatted_address,opening_hours,url,website",
      language: lang,
      key: apiKey,
    });
    const payload = await fetchJsonWithTimeout<{
      status?: string;
      result?: GooglePlaceDetailsResult;
    }>(`https://maps.googleapis.com/maps/api/place/details/json?${params.toString()}`, 4500);
    if (payload.status === "OK" && payload.result) {
      return payload.result;
    }
    return null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = parseCoordinate(
    searchParams.get("lat"),
    DEFAULT_USER_LOCATION.lat,
    -90,
    90,
  );
  const lng = parseCoordinate(
    searchParams.get("lng"),
    DEFAULT_USER_LOCATION.lng,
    -180,
    180,
  );
  const rawRadius = Number.parseInt(searchParams.get("radius") ?? "12000", 10);
  const radius = Number.isFinite(rawRadius)
    ? Math.min(50000, Math.max(1000, rawRadius))
    : 12000;
  const query = searchParams.get("q")?.trim() ?? "";
  const lang: "ar" | "en" = searchParams.get("lang") === "en" ? "en" : "ar";

  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim() ?? "";
  if (!apiKey) {
    const payload: NearbyProvidersApiResponse = {
      ok: true,
      configured: false,
      source: "demo_fallback",
      userLocation: { lat, lng },
      providers: [],
      nearestProvider: null,
      fetchedAt: new Date().toISOString(),
    };
    return NextResponse.json(payload);
  }

  try {
    const endpoint = query
      ? "https://maps.googleapis.com/maps/api/place/textsearch/json"
      : "https://maps.googleapis.com/maps/api/place/nearbysearch/json";

    const params = new URLSearchParams({
      location: `${lat},${lng}`,
      radius: String(radius),
      language: lang,
      key: apiKey,
    });

    if (query) {
      params.set("query", `${query} car repair mechanic`);
      params.set("type", "car_repair");
    } else {
      params.set("type", "car_repair");
      params.set("keyword", "car repair mechanic auto service");
    }

    const placesJson = await fetchJsonWithTimeout<{
      status?: string;
      error_message?: string;
      results?: GooglePlacesApiPlaceResult[];
    }>(`${endpoint}?${params.toString()}`, 6500);

    if (
      placesJson.status &&
      placesJson.status !== "OK" &&
      placesJson.status !== "ZERO_RESULTS"
    ) {
      const payload: NearbyProvidersApiResponse = {
        ok: false,
        configured: true,
        source: "error",
        userLocation: { lat, lng },
        providers: [],
        nearestProvider: null,
        fetchedAt: new Date().toISOString(),
        errorMessage: `Google Places status: ${placesJson.status}`,
      };
      return NextResponse.json(payload, { status: 200 });
    }

    const baseCandidates = (placesJson.results ?? [])
      .filter(
        (item): item is GooglePlacesApiPlaceResult & {
          place_id: string;
          name: string;
          geometry: { location: { lat: number; lng: number } };
        } =>
          Boolean(
            item.place_id &&
              item.name &&
              typeof item.geometry?.location?.lat === "number" &&
              typeof item.geometry?.location?.lng === "number",
          ),
      )
      .map((item) => {
        const pLat = item.geometry.location.lat;
        const pLng = item.geometry.location.lng;
        const distanceKm = computeDistanceKm({ lat, lng }, { lat: pLat, lng: pLng });
        return {
          raw: item,
          distanceKm,
          estimatedMinutes: estimateDriveMinutes(distanceKm),
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 12);

    // Enrich top 5 nearest centers via Place Details API to pull real phone/website/hours
    const detailResults = await Promise.all(
      baseCandidates
        .slice(0, 5)
        .map((entry) => fetchPlaceDetails(entry.raw.place_id, lang, apiKey)),
    );

    const providers: GooglePlaceProvider[] = baseCandidates.map((entry, idx) => {
      const details = idx < 5 ? detailResults[idx] : null;
      const item = entry.raw;
      const pLat = item.geometry.location.lat;
      const pLng = item.geometry.location.lng;

      return {
        id: `gmaps_${item.place_id}`,
        placeId: item.place_id,
        name: item.name,
        address:
          details?.formatted_address ??
          item.formatted_address ??
          item.vicinity ??
          (lang === "ar" ? "موقع مسجل على خرائط جوجل" : "Registered on Google Maps"),
        lat: pLat,
        lng: pLng,
        rating: typeof item.rating === "number" ? item.rating : 4.2,
        reviewsCount:
          typeof item.user_ratings_total === "number" ? item.user_ratings_total : 0,
        phone:
          details?.formatted_phone_number ??
          details?.international_phone_number ??
          null,
        website: details?.website ?? null,
        openNow:
          details?.opening_hours?.open_now ??
          item.opening_hours?.open_now ??
          null,
        businessStatus: item.business_status ?? null,
        types: item.types ?? ["car_repair"],
        distanceKm: entry.distanceKm,
        estimatedMinutes: entry.estimatedMinutes,
        googleMapsUrl:
          details?.url ?? buildGoogleMapsUrl(pLat, pLng, item.place_id),
        source: "google_places",
      };
    });

    const payload: NearbyProvidersApiResponse = {
      ok: true,
      configured: true,
      source: "google_places",
      userLocation: { lat, lng },
      providers,
      nearestProvider: providers[0] ?? null,
      fetchedAt: new Date().toISOString(),
    };

    return NextResponse.json(payload);
  } catch (error) {
    const payload: NearbyProvidersApiResponse = {
      ok: false,
      configured: true,
      source: "error",
      userLocation: { lat, lng },
      providers: [],
      nearestProvider: null,
      fetchedAt: new Date().toISOString(),
      errorMessage:
        error instanceof Error ? error.message : "Failed to reach Google Maps API",
    };
    return NextResponse.json(payload, { status: 200 });
  }
}
