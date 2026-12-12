import { NextResponse } from "next/server";
import { isCoordinates, searchNearbyGoogle } from "@/lib/maps/nearby-google.server";
import { nearbyCategories, type NearbyCategory } from "@/lib/maps/nearby-services";

export async function POST(request: Request) {
  const requestOrigin = request.headers.get("origin");
  const origin = new URL(request.url).origin;
  if (requestOrigin && requestOrigin !== origin) return new Response(null, { status: 403 });
  const raw = await request.text();
  if (raw.length > 512) return new Response(null, { status: 413 });
  let input: { origin?: unknown; category?: unknown; locale?: unknown } | null;
  try { input = JSON.parse(raw); } catch { return new Response(null, { status: 400 }); }
  if (!isCoordinates(input?.origin) || !nearbyCategories.includes(input.category as NearbyCategory)) {
    return new Response(null, { status: 400 });
  }
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!key) return NextResponse.json({ error: "MAPS_NOT_CONFIGURED" }, { status: 503 });
  try {
    const results = await searchNearbyGoogle(
      key, input.origin, input.category as NearbyCategory, input.locale === "ar" ? "ar" : "en",
      AbortSignal.any([request.signal, AbortSignal.timeout(12000)]),
    );
    return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "NEARBY_SEARCH_FAILED" }, { status: 502 });
  }
}
