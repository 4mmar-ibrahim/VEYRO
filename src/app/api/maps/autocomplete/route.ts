import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export interface PlaceSuggestion {
  id: string;
  placeId?: string;
  title: string;
  subtitle: string;
  lat?: number;
  lng?: number;
  source: "google_places" | "nominatim";
}

export interface AutocompleteApiResponse {
  ok: boolean;
  configured: boolean;
  suggestions: PlaceSuggestion[];
  resolved?: {
    lat: number;
    lng: number;
    labelEn: string;
    labelAr: string;
  } | null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const input = searchParams.get("input")?.trim() ?? "";
  const placeId = searchParams.get("placeId")?.trim() ?? "";
  const lang: "ar" | "en" = searchParams.get("lang") === "en" ? "en" : "ar";

  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim() ?? "";

  // Resolve coordinates & formatted address for a selected Google Place ID
  if (placeId && apiKey) {
    try {
      const [arRes, enRes] = await Promise.all([
        fetch(
          `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(placeId)}&fields=geometry,formatted_address,name&language=ar&key=${encodeURIComponent(apiKey)}`,
          { cache: "no-store" },
        ),
        fetch(
          `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(placeId)}&fields=geometry,formatted_address,name&language=en&key=${encodeURIComponent(apiKey)}`,
          { cache: "no-store" },
        ),
      ]);
      const arJson = (await arRes.json()) as {
        status?: string;
        result?: {
          name?: string;
          formatted_address?: string;
          geometry?: { location?: { lat?: number; lng?: number } };
        };
      };
      const enJson = (await enRes.json()) as {
        status?: string;
        result?: {
          name?: string;
          formatted_address?: string;
        };
      };

      const lat = arJson.result?.geometry?.location?.lat;
      const lng = arJson.result?.geometry?.location?.lng;
      if (
        arJson.status === "OK" &&
        typeof lat === "number" &&
        typeof lng === "number"
      ) {
        return NextResponse.json<AutocompleteApiResponse>({
          ok: true,
          configured: true,
          suggestions: [],
          resolved: {
            lat,
            lng,
            labelAr:
              arJson.result?.formatted_address ??
              arJson.result?.name ??
              `${lat}, ${lng}`,
            labelEn:
              enJson.result?.formatted_address ??
              enJson.result?.name ??
              arJson.result?.formatted_address ??
              `${lat}, ${lng}`,
          },
        });
      }
    } catch {
      // Fall through cleanly
    }
  }

  if (input.length < 2) {
    return NextResponse.json<AutocompleteApiResponse>({
      ok: true,
      configured: Boolean(apiKey),
      suggestions: [],
    });
  }

  if (apiKey) {
    try {
      const params = new URLSearchParams({
        input,
        components: "country:eg",
        language: lang,
        key: apiKey,
      });
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/place/autocomplete/json?${params.toString()}`,
        { cache: "no-store" },
      );
      const json = (await res.json()) as {
        status?: string;
        predictions?: Array<{
          place_id?: string;
          description?: string;
          structured_formatting?: {
            main_text?: string;
            secondary_text?: string;
          };
        }>;
      };

      if (json.status === "OK" && json.predictions) {
        const suggestions: PlaceSuggestion[] = json.predictions
          .filter((p) => Boolean(p.place_id && p.description))
          .slice(0, 6)
          .map((p) => ({
            id: p.place_id!,
            placeId: p.place_id!,
            title: p.structured_formatting?.main_text ?? p.description!,
            subtitle:
              p.structured_formatting?.secondary_text ?? p.description!,
            source: "google_places",
          }));

        return NextResponse.json<AutocompleteApiResponse>({
          ok: true,
          configured: true,
          suggestions,
        });
      }
    } catch {
      // Fall through cleanly to Nominatim
    }
  }

  // Zero-key OpenStreetMap Nominatim Egyptian street & place suggestions
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const params = new URLSearchParams({
      format: "jsonv2",
      q: input,
      countrycodes: "eg",
      addressdetails: "1",
      limit: "5",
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
    if (!res.ok) {
      return NextResponse.json<AutocompleteApiResponse>({
        ok: true,
        configured: Boolean(apiKey),
        suggestions: [],
      });
    }
    const rows = (await res.json()) as Array<{
      place_id?: number;
      lat?: string;
      lon?: string;
      display_name?: string;
      address?: Record<string, string>;
    }>;

    const suggestions: PlaceSuggestion[] = rows
      .filter((r) => Boolean(r.lat && r.lon && r.display_name))
      .map((r, idx) => {
        const parts = r.display_name!.split(",").map((s) => s.trim());
        const road =
          r.address?.road || r.address?.neighbourhood || parts[0] || input;
        const district =
          r.address?.suburb ||
          r.address?.city_district ||
          r.address?.town ||
          r.address?.city ||
          parts.slice(1, 3).join(", ");
        return {
          id: `nom_${r.place_id ?? idx}`,
          title: road,
          subtitle: district || r.display_name!,
          lat: Number.parseFloat(r.lat!),
          lng: Number.parseFloat(r.lon!),
          source: "nominatim",
        };
      });

    return NextResponse.json<AutocompleteApiResponse>({
      ok: true,
      configured: Boolean(apiKey),
      suggestions,
    });
  } catch {
    return NextResponse.json<AutocompleteApiResponse>({
      ok: true,
      configured: Boolean(apiKey),
      suggestions: [],
    });
  } finally {
    clearTimeout(timer);
  }
}
