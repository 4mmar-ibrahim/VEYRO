import { verifyPhotoRequest } from "@/lib/maps/nearby-google.server";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") ?? "";
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!key) return new Response(null, { status: 503 });
  if (!verifyPhotoRequest(key, name, Number(params.get("expiry")), params.get("signature") ?? "")) {
    return new Response(null, { status: 404 });
  }
  try {
    const query = new URLSearchParams({ maxWidthPx: "480", skipHttpRedirect: "true" });
    const response = await fetch(`https://places.googleapis.com/v1/${name}/media?${query}`, {
      headers: { "X-Goog-Api-Key": key }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return new Response(null, { status: 404 });
    const photo = new URL((await response.json()).photoUri);
    if (photo.protocol !== "https:" || !photo.hostname.endsWith(".googleusercontent.com")) {
      return new Response(null, { status: 502 });
    }
    return new Response(null, { status: 302, headers: { Location: photo.href, "Cache-Control": "private, no-store" } });
  } catch {
    return new Response(null, { status: 502 });
  }
}
