import { createHmac, timingSafeEqual } from "node:crypto";
import type { GeoCoordinates } from "./google-maps";
import type { MapsAttribution, NearbyCategory, NearbyService } from "./nearby-services";

const placeTypes: Record<NearbyCategory, string[]> = {
  mechanics: ["car_repair"],
  rest_stops: ["rest_stop", "truck_stop"],
  gas_stations: ["gas_station"],
};

const baseFields = [
  "places.id", "places.displayName", "places.formattedAddress", "places.location",
  "places.photos", "places.attributions", "routingSummaries",
];
const photoNamePattern = /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/;

export function isCoordinates(value: unknown): value is GeoCoordinates {
  if (!value || typeof value !== "object") return false;
  const { lat, lng } = value as GeoCoordinates;
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

type GoogleAttribution = { displayName?: string; uri?: string; provider?: string; providerUri?: string };
type GooglePlace = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  internationalPhoneNumber?: string;
  nationalPhoneNumber?: string;
  rating?: number;
  userRatingCount?: number;
  currentOpeningHours?: { openNow?: boolean };
  attributions?: GoogleAttribution[];
  photos?: { name: string; authorAttributions?: GoogleAttribution[] }[];
};
type RouteLeg = { distanceMeters?: number; duration?: string };

function attributions(values: GoogleAttribution[] | undefined): MapsAttribution[] {
  return (values ?? []).flatMap((item) => {
    const name = item.displayName || item.provider;
    if (!name) return [];
    const uri = item.uri || item.providerUri;
    return [{ name, uri: uri && /^https:\/\//i.test(uri) ? uri : undefined }];
  });
}

function photoSignature(key: string, name: string, expiry: number) {
  return createHmac("sha256", key).update(`nearby-photo:${expiry}:${name}`).digest("hex");
}

function photoPath(key: string, name: string) {
  const expiry = Date.now() + 15 * 60_000;
  return "/api/maps/service-photo?" + new URLSearchParams({
    name, expiry: String(expiry), signature: photoSignature(key, name, expiry),
  });
}

export function verifyPhotoRequest(key: string, name: string, expiry: number, signature: string) {
  if (name.length > 1800 || !photoNamePattern.test(name) || !Number.isSafeInteger(expiry) ||
      expiry < Date.now() || !/^[a-f0-9]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(photoSignature(key, name, expiry), "hex"));
}

export async function searchNearbyGoogle(
  key: string, origin: GeoCoordinates, category: NearbyCategory, locale: "ar" | "en",
  signal: AbortSignal,
): Promise<NearbyService[]> {
  const center = { latitude: origin.lat, longitude: origin.lng };
  const fields = category === "mechanics"
    ? [...baseFields, "places.internationalPhoneNumber", "places.nationalPhoneNumber",
      "places.rating", "places.userRatingCount", "places.currentOpeningHours.openNow"] : baseFields;
  const upstream = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
    method: "POST", cache: "no-store", redirect: "error", signal,
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": fields.join(",") },
    body: JSON.stringify({
      includedTypes: placeTypes[category], rankPreference: "DISTANCE", maxResultCount: 20,
      languageCode: locale, locationRestriction: { circle: { center, radius: 50000 } },
      routingParameters: { origin: center, travelMode: "DRIVE" },
    }),
  });
  if (!upstream.ok) throw new Error("Nearby Places failed");
  const { places = [], routingSummaries = [] } = await upstream.json() as {
    places?: GooglePlace[]; routingSummaries?: { legs?: RouteLeg[] }[];
  };
  const results = places.flatMap((place, index): NearbyService[] => {
    const coordinates = { lat: place.location?.latitude, lng: place.location?.longitude };
    if (!place.id || !place.displayName?.text || !isCoordinates(coordinates)) return [];
    const leg = routingSummaries[index]?.legs?.[0];
    const seconds = /^(\d+(?:\.\d+)?)s$/.exec(leg?.duration ?? "")?.[1];
    const photo = place.photos?.find((item) => photoNamePattern.test(item.name));
    return [{
      id: place.id, name: place.displayName.text, address: place.formattedAddress, coordinates,
      distanceMeters: typeof leg?.distanceMeters === "number" && leg.distanceMeters >= 0 ? leg.distanceMeters : null,
      durationSeconds: seconds != null ? Number(seconds) : null,
      phone: category === "mechanics" ? place.internationalPhoneNumber || place.nationalPhoneNumber : undefined,
      rating: place.rating,
      ratingCount: place.userRatingCount,
      openNow: place.currentOpeningHours?.openNow,
      photo: photo ? { path: photoPath(key, photo.name), authors: attributions(photo.authorAttributions) } : undefined,
      attributions: attributions(place.attributions),
    }];
  });
  return results.sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity)).slice(0, 10);
}
