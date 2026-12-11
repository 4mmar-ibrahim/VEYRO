"use client";

import type { GoogleGeolocateApiResponse } from "@/app/api/maps/geolocate/route";
import type { IpLocateResponse } from "@/app/api/maps/ip-locate/route";
import type { GeocodeApiResponse } from "@/lib/maps/google-maps";
import type { Locale } from "@/types/veyro";

export type LocationErrorCode =
  | "INSECURE_ORIGIN"
  | "PERMISSION_DENIED"
  | "GPS_UNAVAILABLE"
  | "TIMEOUT";

export interface DetectedLocationResult {
  ok: boolean;
  lat: number;
  lng: number;
  labelEn: string;
  labelAr: string;
  accuracyMeters: number | null;
  isExact: boolean;
  method:
    | "gps"
    | "gps_network"
    | "google_geolocation"
    | "ip_approximate"
    | "unavailable";
  errorCode?: LocationErrorCode;
}

/**
 * Waits for a fresh browser GPS/Wi-Fi reading (`maximumAge: 0` avoids stale cache).
 * Collects via watchPosition briefly so hardware/OS location settles to <= 200m if possible.
 */
function requestFreshBrowserPosition(
  enableHighAccuracy: boolean,
  timeoutMs: number,
): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (
      typeof navigator === "undefined" ||
      !("geolocation" in navigator)
    ) {
      reject({ code: 2, message: "GEOLOCATION_UNSUPPORTED" });
      return;
    }

    let settled = false;
    let bestPos: GeolocationPosition | null = null;
    let watchId: number | null = null;

    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      clearTimeout(hardTimer);
    };

    const finishWith = (pos: GeolocationPosition) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(pos);
    };

    const hardTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      if (bestPos) {
        resolve(bestPos);
      } else {
        reject({ code: 3, message: "Timeout" });
      }
    }, timeoutMs);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!bestPos || pos.coords.accuracy < bestPos.coords.accuracy) {
          bestPos = pos;
        }
        // Accept immediately once we have real street/building accuracy (<= 150m) or coarse fix settled
        if (!enableHighAccuracy || pos.coords.accuracy <= 150) {
          finishWith(pos);
        }
      },
      (err) => {
        if (bestPos) {
          finishWith(bestPos);
          return;
        }
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      },
      {
        enableHighAccuracy,
        timeout: timeoutMs,
        maximumAge: 0,
      },
    );
  });
}

async function resolveReadableAddress(
  lat: number,
  lng: number,
  locale: Locale,
): Promise<{ labelEn: string; labelAr: string }> {
  try {
    const res = await fetch(
      `/api/maps/geocode?lat=${lat}&lng=${lng}&lang=${locale}`,
      { cache: "no-store" },
    );
    if (res.ok) {
      const json = (await res.json()) as GeocodeApiResponse;
      if (json.location) {
        return {
          labelEn: json.location.labelEn,
          labelAr: json.location.labelAr,
        };
      }
    }
  } catch {
    // Fall back cleanly to coordinates
  }
  const coords = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  return { labelEn: coords, labelAr: coords };
}

/**
 * Live real-world location detector designed for production HTTPS deployments:
 * 1) Checks secure context (HTTPS/localhost required for browser geolocation).
 * 2) Requests fresh high-accuracy GPS/Wi-Fi coordinates (`maximumAge: 0`).
 * 3) Retries network Wi-Fi positioning (`enableHighAccuracy: false`) if GNSS times out.
 * 4) Queries official Google Geolocation API (`/api/maps/geolocate`); accepts automatically
 *    only if precise (`<= 500m`).
 * 5) NEVER silently enters inaccurate ISP-gateway city data as "detected location" unless
 *    `allowApproximateIp: true` is explicitly passed by the user.
 */
export async function detectCurrentLocationAndAddress(
  locale: Locale,
  options?: { allowApproximateIp?: boolean },
): Promise<DetectedLocationResult> {
  const allowApproximateIp = Boolean(options?.allowApproximateIp);

  // Explicit check: non-localhost HTTP blocks browser geolocation APIs completely
  if (typeof window !== "undefined" && !window.isSecureContext && !allowApproximateIp) {
    return {
      ok: false,
      lat: 30.0444,
      lng: 31.2357,
      labelEn: "Cairo · Downtown",
      labelAr: "القاهرة · وسط البلد",
      accuracyMeters: null,
      isExact: false,
      method: "unavailable",
      errorCode: "INSECURE_ORIGIN",
    };
  }

  let browserErrorCode: LocationErrorCode = "GPS_UNAVAILABLE";

  // Step 1 & 2: Try live browser GPS/Wi-Fi (when not explicitly requesting coarse IP fallback)
  if (!allowApproximateIp) {
    try {
      let pos: GeolocationPosition;
      let method: "gps" | "gps_network" = "gps";

      try {
        pos = await requestFreshBrowserPosition(true, 6500);
      } catch (err) {
        const code = (err as { code?: number } | undefined)?.code;
        if (code === 1) {
          throw err;
        }
        method = "gps_network";
        pos = await requestFreshBrowserPosition(false, 6000);
      }

      const lat = Math.round(pos.coords.latitude * 100000) / 100000;
      const lng = Math.round(pos.coords.longitude * 100000) / 100000;
      const accuracyMeters = Number.isFinite(pos.coords.accuracy)
        ? Math.round(pos.coords.accuracy)
        : null;
      const labels = await resolveReadableAddress(lat, lng, locale);

      return {
        ok: true,
        lat,
        lng,
        labelEn: labels.labelEn,
        labelAr: labels.labelAr,
        accuracyMeters,
        isExact: accuracyMeters === null || accuracyMeters <= 1000,
        method,
      };
    } catch (err) {
      const code = (err as { code?: number } | undefined)?.code;
      if (code === 1) {
        browserErrorCode = "PERMISSION_DENIED";
      } else if (code === 3) {
        browserErrorCode = "TIMEOUT";
      } else {
        browserErrorCode = "GPS_UNAVAILABLE";
      }
    }
  }

  // Step 3: Official Google Maps Geolocation API (/api/maps/geolocate)
  try {
    const gRes = await fetch("/api/maps/geolocate", {
      method: "POST",
      cache: "no-store",
    });
    if (gRes.ok) {
      const gJson = (await gRes.json()) as GoogleGeolocateApiResponse;
      if (gJson.ok && gJson.location && (gJson.isExact || allowApproximateIp)) {
        return {
          ok: true,
          lat: gJson.location.lat,
          lng: gJson.location.lng,
          labelEn: gJson.location.labelEn,
          labelAr: gJson.location.labelAr,
          accuracyMeters: gJson.accuracyMeters,
          isExact: gJson.isExact,
          method: gJson.isExact ? "google_geolocation" : "ip_approximate",
        };
      }
    }
  } catch {
    // Ignore and evaluate fallback rules below
  }

  // Step 4: Only perform approximate ISP IP geolocation if explicitly requested by the user
  if (allowApproximateIp) {
    try {
      const ipRes = await fetch(`/api/maps/ip-locate?lang=${locale}`, {
        cache: "no-store",
      });
      if (ipRes.ok) {
        const ipJson = (await ipRes.json()) as IpLocateResponse;
        if (ipJson.ok) {
          return {
            ok: true,
            lat: ipJson.location.lat,
            lng: ipJson.location.lng,
            labelEn: ipJson.location.labelEn,
            labelAr: ipJson.location.labelAr,
            accuracyMeters: null,
            isExact: false,
            method: "ip_approximate",
          };
        }
      }
    } catch {
      // Ignore
    }
  }

  return {
    ok: false,
    lat: 30.0444,
    lng: 31.2357,
    labelEn: "Cairo · Downtown",
    labelAr: "القاهرة · وسط البلد",
    accuracyMeters: null,
    isExact: false,
    method: "unavailable",
    errorCode: browserErrorCode,
  };
}
