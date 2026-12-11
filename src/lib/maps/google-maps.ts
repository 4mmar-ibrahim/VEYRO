import type { Locale, MechanicProfileRecord } from "@/types/veyro";

export interface GeoCoordinates {
  lat: number;
  lng: number;
}

export interface UserLocationSelection extends GeoCoordinates {
  labelEn: string;
  labelAr: string;
  source: "default" | "gps" | "pin" | "search" | "preset";
}

export interface EgyptAreaPreset {
  id: string;
  lat: number;
  lng: number;
  labelEn: string;
  labelAr: string;
}

export interface GooglePlaceProvider {
  id: string;
  placeId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating: number;
  reviewsCount: number;
  phone: string | null;
  website: string | null;
  openNow: boolean | null;
  businessStatus: string | null;
  types: string[];
  distanceKm: number;
  estimatedMinutes: number;
  googleMapsUrl: string;
  source: "google_places";
}

export interface NearbyProvidersApiResponse {
  ok: boolean;
  configured: boolean;
  source: "google_places" | "demo_fallback" | "error";
  userLocation: GeoCoordinates;
  providers: GooglePlaceProvider[];
  nearestProvider: GooglePlaceProvider | null;
  fetchedAt: string;
  errorMessage?: string;
}

export interface GeocodeApiResponse {
  ok: boolean;
  configured: boolean;
  source: "google_geocoding" | "preset_fallback" | "not_found" | "error";
  location: {
    lat: number;
    lng: number;
    labelEn: string;
    labelAr: string;
  } | null;
  errorMessage?: string;
}

export const DEFAULT_USER_LOCATION: UserLocationSelection = {
  lat: 30.0444,
  lng: 31.2357,
  labelEn: "Cairo · Downtown",
  labelAr: "القاهرة · وسط البلد",
  source: "default",
};

export const EGYPT_AREA_PRESETS: EgyptAreaPreset[] = [
  {
    id: "downtown",
    lat: 30.0444,
    lng: 31.2357,
    labelEn: "Downtown Cairo",
    labelAr: "وسط البلد",
  },
  {
    id: "nasr_city",
    lat: 30.0561,
    lng: 31.3301,
    labelEn: "Nasr City",
    labelAr: "مدينة نصر",
  },
  {
    id: "dokki",
    lat: 30.0385,
    lng: 31.2121,
    labelEn: "Dokki · Giza",
    labelAr: "الدقي · الجيزة",
  },
  {
    id: "maadi",
    lat: 29.9602,
    lng: 31.2569,
    labelEn: "Maadi",
    labelAr: "المعادي",
  },
  {
    id: "heliopolis",
    lat: 30.0892,
    lng: 31.3292,
    labelEn: "Heliopolis",
    labelAr: "مصر الجديدة",
  },
  {
    id: "new_cairo",
    lat: 30.0074,
    lng: 31.4913,
    labelEn: "New Cairo",
    labelAr: "التجمع الخامس",
  },
  {
    id: "october",
    lat: 29.9737,
    lng: 30.9412,
    labelEn: "6th of October",
    labelAr: "٦ أكتوبر",
  },
  {
    id: "alexandria",
    lat: 31.2001,
    lng: 29.9187,
    labelEn: "Alexandria",
    labelAr: "الإسكندرية",
  },
];

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes spherical Haversine distance in kilometers rounded to 1 decimal place.
 */
export function computeDistanceKm(
  from: GeoCoordinates,
  to: GeoCoordinates,
): number {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 10) / 10;
}

export function estimateDriveMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 5;
  return Math.max(4, Math.min(180, Math.round(distanceKm * 2.3 + 4)));
}

export function buildGoogleMapsUrl(
  lat: number,
  lng: number,
  placeId?: string,
): string {
  const base = `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
  return placeId ? `${base}&query_place_id=${encodeURIComponent(placeId)}` : base;
}

export function buildGoogleDirectionsUrl(
  destination: GeoCoordinates,
  origin?: GeoCoordinates | null,
  placeId?: string,
): string {
  const params = new URLSearchParams({
    api: "1",
    destination: `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}`,
  });
  if (origin) {
    params.set(
      "origin",
      `${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`,
    );
  }
  if (placeId) {
    params.set("destination_place_id", placeId);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function mapGoogleProviderToMechanicRecord(
  provider: GooglePlaceProvider,
): MechanicProfileRecord {
  const reviewCount = provider.reviewsCount;
  const openTextEn =
    provider.openNow === true
      ? "Open now"
      : provider.openNow === false
        ? "Currently closed"
        : "Hours listed on Google Maps";
  const openTextAr =
    provider.openNow === true
      ? "مفتوح الآن"
      : provider.openNow === false
        ? "مغلق حالياً"
        : "المواعيد على خرائط جوجل";

  return {
    id: provider.id,
    placeId: provider.placeId,
    source: "google_places",
    name: {
      en: provider.name,
      ar: provider.name,
    },
    title: {
      en: "Google Maps Service Center",
      ar: "مركز صيانة من خرائط جوجل",
    },
    rating: provider.rating ?? undefined,
    reviewsCount: reviewCount,
    reviewsLabel: {
      en: `${reviewCount} Google reviews`,
      ar: `${reviewCount} تقييم على جوجل`,
    },
    distanceKm: provider.distanceKm,
    estimatedMinutes: provider.estimatedMinutes,
    certified: false,
    available: provider.openNow === true,
    openNow: provider.openNow,
    phone: provider.phone ?? undefined,
    website: provider.website ?? undefined,
    googleMapsUrl: provider.googleMapsUrl,
    address: {
      en: provider.address,
      ar: provider.address,
    },
    about: {
      en: `${provider.address}. ${openTextEn}. Live listing pulled from Google Maps Places API.`,
      ar: `${provider.address}. ${openTextAr}. بيانات المركز مسحوبة مباشرة من Google Maps API.`,
    },
    specialties: {
      en:
        provider.phone
          ? `Car repair & diagnostics · ${provider.phone}`
          : "Car repair, OBD diagnostics & maintenance",
      ar:
        provider.phone
          ? `صيانة وإصلاح السيارات · ${provider.phone}`
          : "صيانة وإصلاح السيارات وفحص الأعطال",
    },
    governorate: {
      en: provider.address,
      ar: provider.address,
    },
    coordinates: {
      lat: provider.lat,
      lng: provider.lng,
    },
    startingPriceEgp: 500,
  };
}

export function sortMechanicsByDistance(
  items: MechanicProfileRecord[],
  userCoords: GeoCoordinates,
): MechanicProfileRecord[] {
  return [...items]
    .map((item) => {
      const distanceKm = computeDistanceKm(userCoords, item.coordinates);
      return {
        ...item,
        distanceKm,
        estimatedMinutes: estimateDriveMinutes(distanceKm),
      };
    })
    .sort((a, b) => {
      const diff = a.distanceKm - b.distanceKm;
      if (Math.abs(diff) > 0.05) {
        return diff;
      }
      return (b.rating ?? 0) - (a.rating ?? 0);
    });
}

/**
 * Projects Greater Cairo / Alexandria coordinates into a 0..100 SVG bounding box
 * centered smoothly around the active viewport so interactive pin clicks map consistently.
 */
export function projectGeoToCanvasPercent(
  point: GeoCoordinates,
  center: GeoCoordinates,
): { x: number; y: number } {
  const spanLng = 0.28;
  const spanLat = 0.22;
  const rawX = 50 + ((point.lng - center.lng) / spanLng) * 72;
  const rawY = 50 - ((point.lat - center.lat) / spanLat) * 72;
  return {
    x: Math.min(92, Math.max(8, Math.round(rawX * 10) / 10)),
    y: Math.min(88, Math.max(12, Math.round(rawY * 10) / 10)),
  };
}

export function canvasPercentToGeo(
  xPercent: number,
  yPercent: number,
  center: GeoCoordinates,
): GeoCoordinates {
  const spanLng = 0.28;
  const spanLat = 0.22;
  const lng = center.lng + ((xPercent - 50) / 72) * spanLng;
  const lat = center.lat - ((yPercent - 50) / 72) * spanLat;
  return {
    lat: Math.round(lat * 100000) / 100000,
    lng: Math.round(lng * 100000) / 100000,
  };
}

export function formatDistanceLabel(
  distanceKm: number,
  locale: Locale,
): string {
  if (distanceKm < 1) {
    const meters = Math.max(50, Math.round(distanceKm * 1000));
    return locale === "ar" ? `${meters} م` : `${meters} m`;
  }
  return locale === "ar" ? `${distanceKm} كم` : `${distanceKm} km`;
}
