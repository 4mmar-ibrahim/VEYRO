import egyptPlaces from "./data/egypt-nearby.json";
import type { GeoCoordinates } from "./google-maps";
import type { NearbyCategory, NearbyService } from "./nearby-services";

const filters = {
  mechanics: ['["shop"="car_repair"]', '["craft"="mechanic"]'],
  rest_stops: ['["highway"~"^(rest_area|services)$"]', '["tourism"="picnic_site"]["motor_vehicle"!="no"]'],
  gas_stations: ['["amenity"="fuel"]'],
};
const headers = { "User-Agent": "VEYRO/1.0 (+https://app.veyroai.online)" };
const osmCredits = [{ name: "OpenStreetMap contributors", uri: "https://www.openstreetmap.org/copyright" }];

type Element = {
  type: "node" | "way" | "relation"; id: number; lat?: number; lon?: number;
  center?: { lat: number; lon: number }; tags?: Record<string, string>;
};

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isEgyptRegion({ lat, lng }: GeoCoordinates) {
  return lat >= 21.7 && lat <= 31.8 && lng >= 24.6 && lng <= 37.1;
}

async function readPlaces(origin: GeoCoordinates, category: NearbyCategory, radius: number, signal: AbortSignal) {
  const endpoint = process.env.OSM_OVERPASS_URL;
  if (!endpoint && isEgyptRegion(origin)) return egyptPlaces[category] as Element[];

  // Round only the Overpass query origin, so nearby requests can reuse its response.
  const area = `(around:${radius},${origin.lat.toFixed(2)},${origin.lng.toFixed(2)})`;
  const query = `[out:json][timeout:8];(${filters[category].map((filter) => `nwr${filter}${area};`).join("")});out center;`;
  const overpass = new URL(endpoint || "https://overpass.private.coffee/api/interpreter");
  overpass.searchParams.set("data", query);
  const options = { headers, signal, next: { revalidate: 600 } };
  const response = await fetch(overpass, options);
  if (!response.ok) throw new Error("Nearby places unavailable");
  const data = await response.json() as { elements?: Element[]; remark?: string };
  if (!Array.isArray(data.elements) || data.remark) throw new Error("Incomplete nearby search");
  return data.elements;
}

export async function searchNearbyOsm(origin: GeoCoordinates, category: NearbyCategory, locale: string, signal: AbortSignal) {
  const radius = category === "rest_stops" ? 25000 : 12000;
  const elements = await readPlaces(origin, category, radius, signal);
  const genericNames = {
    gas_stations: locale === "ar" ? "محطة وقود بدون اسم" : "Unnamed gas station",
    mechanics: locale === "ar" ? "ورشة بدون اسم" : "Unnamed repair shop",
    rest_stops: locale === "ar" ? "استراحة بدون اسم" : "Unnamed rest stop",
  };
  const candidates = elements.flatMap((element): NearbyService[] => {
    const coords = element.center ?? element;
    const tags = element.tags;
    if (!tags || !finite(coords.lat) || !finite(coords.lon)) return [];
    const name = tags[`name:${locale}`] || tags.name || tags.brand || tags.operator || genericNames[category];
    return [{
      id: `osm:${element.type}:${element.id}`, name,
      coordinates: { lat: coords.lat, lng: coords.lon },
      address: tags["addr:full"] || [tags["addr:housenumber"], tags["addr:street"], tags["addr:city"]].filter(Boolean).join(" ") || undefined,
      phone: tags["contact:phone"] || tags.phone,
      distanceMeters: null, durationSeconds: null, attributions: osmCredits,
    }];
  });
  // Use proximity only to shortlist candidates. Display driving metrics returned by the router.
  const proximity = ({ coordinates }: NearbyService) => Math.hypot(
    coordinates.lat - origin.lat,
    (coordinates.lng - origin.lng) * Math.cos(origin.lat * Math.PI / 180),
  );
  const places = candidates.filter((place) => proximity(place) * 111195 <= radius)
    .sort((a, b) => proximity(a) - proximity(b)).slice(0, 25);
  if (!places.length) return places;
  try {
    const positions = [origin, ...places.map((place) => place.coordinates)];
    const path = positions.map(({ lat, lng }) => `${lng},${lat}`).join(";");
    const router = (process.env.OSM_ROUTER_URL || "https://routing.openstreetmap.de/routed-car").replace(/\/$/, "");
    const route = await fetch(`${router}/table/v1/driving/${path}?sources=0&annotations=distance,duration`, {
      headers, signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]), cache: "no-store",
    });
    if (!route.ok) return places.slice(0, 10);
    const table = await route.json() as { distances?: (number | null)[][]; durations?: (number | null)[][] };
    for (const [index, place] of places.entries()) {
      const distance = table.distances?.[0]?.[index + 1];
      const duration = table.durations?.[0]?.[index + 1];
      if (finite(distance) && finite(duration)) {
        place.distanceMeters = distance;
        place.durationSeconds = duration;
      }
    }
    return places.sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity)).slice(0, 10);
  } catch {
    return places.slice(0, 10);
  }
}

export async function findOsmAddress(address: string, locale: string, signal: AbortSignal) {
  const query = new URL(process.env.OSM_GEOCODER_URL || "https://nominatim.openstreetmap.org/search");
  query.search = new URLSearchParams({ q: address, format: "jsonv2", limit: "1", "accept-language": locale }).toString();
  const options = { headers, signal, next: { revalidate: 3600 } };
  const response = await fetch(query, options);
  if (!response.ok) throw new Error("Address lookup unavailable");
  const [result] = await response.json() as { lat: string; lon: string; display_name: string }[];
  if (!result) return null;
  const lat = Number(result.lat);
  const lng = Number(result.lon);
  return finite(lat) && finite(lng) ? { lat, lng, label: result.display_name } : null;
}
