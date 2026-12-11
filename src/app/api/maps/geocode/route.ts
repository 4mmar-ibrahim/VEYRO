import { NextResponse } from "next/server";
import {
  computeDistanceKm,
  EGYPT_AREA_PRESETS,
  type GeocodeApiResponse,
} from "@/lib/maps/google-maps";

export const dynamic = "force-dynamic";

const EXTRA_EGYPT_ALIASES: Array<{
  keywords: string[];
  lat: number;
  lng: number;
  labelEn: string;
  labelAr: string;
}> = [
  {
    keywords: ["zamalek", "الزمالك"],
    lat: 30.0609,
    lng: 31.2197,
    labelEn: "Zamalek · Cairo",
    labelAr: "الزمالك · القاهرة",
  },
  {
    keywords: ["mohandessin", "mohandiseen", "المهندسين"],
    lat: 30.0605,
    lng: 31.2022,
    labelEn: "Mohandessin · Giza",
    labelAr: "المهندسين · الجيزة",
  },
  {
    keywords: ["sheikh zayed", "zayed", "الشيخ زايد", "زايد"],
    lat: 30.0448,
    lng: 30.9854,
    labelEn: "Sheikh Zayed · Giza",
    labelAr: "الشيخ زايد · الجيزة",
  },
  {
    keywords: ["shoubra", "shubra", "شبرا"],
    lat: 30.0881,
    lng: 31.2454,
    labelEn: "Shoubra · Cairo",
    labelAr: "شبرا · القاهرة",
  },
  {
    keywords: ["cairo", "القاهرة"],
    lat: 30.0444,
    lng: 31.2357,
    labelEn: "Cairo",
    labelAr: "القاهرة",
  },
  {
    keywords: ["giza", "الجيزة"],
    lat: 30.0131,
    lng: 31.2089,
    labelEn: "Giza",
    labelAr: "الجيزة",
  },
  {
    keywords: ["نصر", "nasr", "مدينة نصر"],
    lat: 30.0561,
    lng: 31.3301,
    labelEn: "Nasr City · Cairo",
    labelAr: "مدينة نصر · القاهرة",
  },
  {
    keywords: ["تجمع", "fifth settlement", "tagamoa", "القاهرة الجديدة", "new cairo"],
    lat: 30.0074,
    lng: 31.4913,
    labelEn: "New Cairo",
    labelAr: "القاهرة الجديدة · التجمع",
  },
  {
    keywords: ["معادي", "maadi"],
    lat: 29.9602,
    lng: 31.2569,
    labelEn: "Maadi · Cairo",
    labelAr: "المعادي · القاهرة",
  },
  {
    keywords: ["دقي", "dokki"],
    lat: 30.0385,
    lng: 31.2121,
    labelEn: "Dokki · Giza",
    labelAr: "الدقي · الجيزة",
  },
  {
    keywords: ["اسكندرية", "الإسكندرية", "alex", "alexandria"],
    lat: 31.2001,
    lng: 29.9187,
    labelEn: "Alexandria",
    labelAr: "الإسكندرية",
  },
];

function matchLocalArea(address: string) {
  const q = address.trim().toLowerCase();
  if (!q) return null;

  for (const preset of EGYPT_AREA_PRESETS) {
    if (
      preset.labelEn.toLowerCase().includes(q) ||
      preset.labelAr.toLowerCase().includes(q) ||
      q.includes(preset.labelEn.toLowerCase()) ||
      q.includes(preset.labelAr.toLowerCase())
    ) {
      return {
        lat: preset.lat,
        lng: preset.lng,
        labelEn: preset.labelEn,
        labelAr: preset.labelAr,
      };
    }
  }

  for (const entry of EXTRA_EGYPT_ALIASES) {
    if (entry.keywords.some((kw) => q.includes(kw.toLowerCase()))) {
      return {
        lat: entry.lat,
        lng: entry.lng,
        labelEn: entry.labelEn,
        labelAr: entry.labelAr,
      };
    }
  }

  return null;
}

async function fetchNominatimReverse(
  lat: number,
  lng: number,
  lang: "ar" | "en",
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=${lang}`,
      {
        cache: "no-store",
        signal: controller.signal,
        headers: { "User-Agent": "VEYRO-VehicleApp/1.0" },
      },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string>;
    };
    const a = json.address;
    if (a) {
      const streetPart = [a.house_number, a.road || a.pedestrian || a.neighbourhood]
        .filter(Boolean)
        .join(" ");
      const areaPart = a.suburb || a.city_district || a.town || a.city;
      const govPart = a.state;
      const parts = [streetPart, areaPart, govPart].filter(
        (v, i, arr) => Boolean(v) && arr.indexOf(v) === i,
      );
      if (parts.length > 0) return parts.join(lang === "ar" ? "، " : ", ");
    }
    return json.display_name?.split(",").slice(0, 3).join(",") ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNominatimForward(
  address: string,
  lang: "ar" | "en",
): Promise<{ lat: number; lng: number; label: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const params = new URLSearchParams({
      format: "jsonv2",
      q: address,
      countrycodes: "eg",
      limit: "1",
      "accept-language": lang,
    });
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      {
        cache: "no-store",
        signal: controller.signal,
        headers: { "User-Agent": "VEYRO-VehicleApp/1.0" },
      },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      lat?: string;
      lon?: string;
      display_name?: string;
    }>;
    const first = rows[0];
    if (!first?.lat || !first?.lon) return null;
    const lat = Number.parseFloat(first.lat);
    const lng = Number.parseFloat(first.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return {
      lat: Math.round(lat * 100000) / 100000,
      lng: Math.round(lng * 100000) / 100000,
      label:
        first.display_name?.split(",").slice(0, 3).join(", ").trim() || address,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const address = searchParams.get("address")?.trim() ?? "";
  const latParam = searchParams.get("lat");
  const lngParam = searchParams.get("lng");
  const lang: "ar" | "en" = searchParams.get("lang") === "en" ? "en" : "ar";

  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim() ?? "";

  // Reverse geocode when lat/lng supplied without address
  if (!address && latParam && lngParam) {
    const lat = Number.parseFloat(latParam);
    const lng = Number.parseFloat(lngParam);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json<GeocodeApiResponse>({
        ok: false,
        configured: Boolean(apiKey),
        source: "error",
        location: null,
        errorMessage: "Invalid coordinates",
      });
    }

    if (apiKey) {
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
        const formattedAr = arJson.results?.[0]?.formatted_address;
        const formattedEn = enJson.results?.[0]?.formatted_address;
        if (formattedAr || formattedEn) {
          return NextResponse.json<GeocodeApiResponse>({
            ok: true,
            configured: true,
            source: "google_geocoding",
            location: {
              lat,
              lng,
              labelEn: formattedEn ?? formattedAr ?? `${lat}, ${lng}`,
              labelAr: formattedAr ?? formattedEn ?? `${lat}, ${lng}`,
            },
          });
        }
      } catch {
        // Fall through cleanly to OpenStreetMap Nominatim / nearest area label
      }
    }

    const [nominatimAr, nominatimEn] = await Promise.all([
      fetchNominatimReverse(lat, lng, "ar"),
      fetchNominatimReverse(lat, lng, "en"),
    ]);
    if (nominatimAr || nominatimEn) {
      return NextResponse.json<GeocodeApiResponse>({
        ok: true,
        configured: Boolean(apiKey),
        source: "preset_fallback",
        location: {
          lat,
          lng,
          labelEn: nominatimEn ?? nominatimAr ?? `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          labelAr: nominatimAr ?? nominatimEn ?? `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        },
      });
    }

    const nearestPreset = [...EGYPT_AREA_PRESETS].sort(
      (a, b) =>
        computeDistanceKm({ lat, lng }, a) - computeDistanceKm({ lat, lng }, b),
    )[0];

    return NextResponse.json<GeocodeApiResponse>({
      ok: true,
      configured: Boolean(apiKey),
      source: "preset_fallback",
      location: {
        lat,
        lng,
        labelEn: nearestPreset
          ? `Near ${nearestPreset.labelEn} (${lat.toFixed(4)}, ${lng.toFixed(4)})`
          : `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        labelAr: nearestPreset
          ? `بالقرب من ${nearestPreset.labelAr} (${lat.toFixed(4)}, ${lng.toFixed(4)})`
          : `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      },
    });
  }

  if (!address) {
    return NextResponse.json<GeocodeApiResponse>({
      ok: false,
      configured: Boolean(apiKey),
      source: "not_found",
      location: null,
      errorMessage: "Address query is required",
    });
  }

  if (apiKey) {
    try {
      const params = new URLSearchParams({
        address,
        region: "eg",
        language: lang,
        key: apiKey,
      });
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`,
        { cache: "no-store" },
      );
      const json = (await res.json()) as {
        status?: string;
        results?: Array<{
          formatted_address?: string;
          geometry?: { location?: { lat?: number; lng?: number } };
        }>;
      };
      const first = json.results?.[0];
      if (
        json.status === "OK" &&
        first?.geometry?.location &&
        typeof first.geometry.location.lat === "number" &&
        typeof first.geometry.location.lng === "number"
      ) {
        const formatted = first.formatted_address ?? address;
        return NextResponse.json<GeocodeApiResponse>({
          ok: true,
          configured: true,
          source: "google_geocoding",
          location: {
            lat: first.geometry.location.lat,
            lng: first.geometry.location.lng,
            labelEn: formatted,
            labelAr: formatted,
          },
        });
      }
    } catch {
      // Fall through cleanly to local presets
    }
  }

  const matched = matchLocalArea(address);
  if (matched) {
    return NextResponse.json<GeocodeApiResponse>({
      ok: true,
      configured: Boolean(apiKey),
      source: "preset_fallback",
      location: matched,
    });
  }

  const nominatimResult = await fetchNominatimForward(address, lang);
  if (nominatimResult) {
    return NextResponse.json<GeocodeApiResponse>({
      ok: true,
      configured: Boolean(apiKey),
      source: "preset_fallback",
      location: {
        lat: nominatimResult.lat,
        lng: nominatimResult.lng,
        labelEn: nominatimResult.label,
        labelAr: nominatimResult.label,
      },
    });
  }

  return NextResponse.json<GeocodeApiResponse>({
    ok: false,
    configured: Boolean(apiKey),
    source: "not_found",
    location: null,
    errorMessage:
      lang === "ar"
        ? "لم يتم العثور على هذه المنطقة — يمكنك الضغط مباشرة على الخريطة لتحديد مكانك."
        : "Location not matched — click anywhere on the map to set your pin.",
  });
}
