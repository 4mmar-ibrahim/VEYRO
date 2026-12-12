import { NextResponse } from "next/server";
import { findOsmAddress } from "@/lib/maps/nearby-osm.server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const address = searchParams.get("address")?.trim();
  if (!address || address.length > 180) return new Response(null, { status: 400 });
  try {
    const location = await findOsmAddress(address, searchParams.get("lang") === "ar" ? "ar" : "en",
      AbortSignal.any([request.signal, AbortSignal.timeout(7000)]));
    return location ? NextResponse.json({ location }) : new Response(null, { status: 404 });
  } catch {
    return new Response(null, { status: 502 });
  }
}
