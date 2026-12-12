import type { GeoCoordinates } from "./google-maps";

export const nearbyCategories = ["mechanics", "rest_stops", "gas_stations"] as const;
export type NearbyCategory = (typeof nearbyCategories)[number];

export interface MapsAttribution {
  name: string;
  uri?: string;
}

export interface NearbyService {
  id: string;
  name: string;
  address?: string;
  coordinates: GeoCoordinates;
  distanceMeters: number | null;
  durationSeconds: number | null;
  phone?: string;
  rating?: number;
  ratingCount?: number;
  openNow?: boolean;
  photo?: { path: string; authors: MapsAttribution[] };
  attributions: MapsAttribution[];
}

export function directionsUrl(place: NearbyService, origin: GeoCoordinates) {
  const query = new URLSearchParams({
    api: "1", travelmode: "driving", dir_action: "navigate", origin: `${origin.lat},${origin.lng}`,
    destination: `${place.coordinates.lat},${place.coordinates.lng}`,
  });
  if (!place.id.startsWith("osm:")) query.set("destination_place_id", place.id);
  return "https://www.google.com/maps/dir/?" + query;
}
