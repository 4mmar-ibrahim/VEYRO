"use client";

import * as React from "react";
import { Crosshair, Loader2, MapPin, Navigation, Sparkles } from "lucide-react";
import {
  canvasPercentToGeo,
  formatDistanceLabel,
  projectGeoToCanvasPercent,
  type GeoCoordinates,
  type UserLocationSelection,
} from "@/lib/maps/google-maps";
import type { Locale, MechanicProfileRecord } from "@/types/veyro";

interface GoogleLatLngLike {
  lat: () => number;
  lng: () => number;
}

interface GoogleMapInstance {
  setCenter: (pos: GeoCoordinates) => void;
  panTo: (pos: GeoCoordinates) => void;
  fitBounds: (bounds: { north: number; south: number; east: number; west: number }, padding?: number) => void;
  addListener: (
    event: string,
    handler: (ev: { latLng?: GoogleLatLngLike | null }) => void,
  ) => void;
}

interface GoogleMarkerInstance {
  setMap: (map: GoogleMapInstance | null) => void;
  addListener: (event: string, handler: () => void) => void;
  setZIndex: (value: number) => void;
  setIcon: (icon?: { path: number; scale: number; fillColor: string; fillOpacity: number; strokeColor: string; strokeWeight: number }) => void;
}

interface GoogleMapsNamespace {
  maps: {
    Map: new (
      el: HTMLElement,
      opts: {
        center: GeoCoordinates;
        zoom: number;
        disableDefaultUI?: boolean;
        zoomControl?: boolean;
        streetViewControl?: boolean;
        mapTypeControl?: boolean;
        fullscreenControl?: boolean;
      },
    ) => GoogleMapInstance;
    Marker: new (opts: {
      position: GeoCoordinates;
      map: GoogleMapInstance;
      title?: string;
      draggable?: boolean;
      label?: string | { text: string; color?: string; fontWeight?: string };
      icon?: {
        path: number;
        scale: number;
        fillColor: string;
        fillOpacity: number;
        strokeColor: string;
        strokeWeight: number;
      };
    }) => GoogleMarkerInstance;
    SymbolPath: {
      CIRCLE: number;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleMapsNamespace;
    gm_authFailure?: () => void;
  }
}

interface GoogleProvidersMapProps {
  locale: Locale;
  userLocation: UserLocationSelection;
  mechanics: MechanicProfileRecord[];
  selectedMechanicId: string | null;
  nearestMechanicId: string | null;
  googlePlacesActive: boolean;
  locatingGps: boolean;
  fetchingPlaces: boolean;
  onSelectMechanic: (id: string) => void;
  onMoveUserPin: (coords: GeoCoordinates) => void;
  onLocateMe: () => void;
}

let googleMapsScriptPromise: Promise<boolean> | null = null;

export function loadGoogleMapsSdk(apiKey: string, locale: Locale): Promise<boolean> {
  if (typeof window === "undefined" || !apiKey) {
    return Promise.resolve(false);
  }
  if (window.google?.maps) {
    return Promise.resolve(true);
  }
  if (googleMapsScriptPromise) {
    return googleMapsScriptPromise;
  }

  googleMapsScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-veyro-gmaps="true"]',
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.google?.maps)), {
        once: true,
      });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }

    window.gm_authFailure = () => {
      window.dispatchEvent(new Event("veyro:maps-auth-failure"));
      resolve(false);
    };

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&language=${locale}&region=EG`;
    script.async = true;
    script.defer = true;
    script.dataset.veyroGmaps = "true";
    script.onload = () => resolve(Boolean(window.google?.maps));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return googleMapsScriptPromise;
}

export function GoogleProvidersMap({
  locale,
  userLocation,
  mechanics,
  selectedMechanicId,
  nearestMechanicId,
  googlePlacesActive,
  locatingGps,
  fetchingPlaces,
  onSelectMechanic,
  onMoveUserPin,
  onLocateMe,
}: GoogleProvidersMapProps) {
  const isAr = locale === "ar";
  const publicMapsKey =
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ?? "";

  const mapContainerRef = React.useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = React.useRef<GoogleMapInstance | null>(null);
  const markersRef = React.useRef<GoogleMarkerInstance[]>([]);

  const [sdkReady, setSdkReady] = React.useState(false);
  const [sdkFailed, setSdkFailed] = React.useState(false);

  const selected =
    mechanics.find((m) => m.id === selectedMechanicId) ?? mechanics[0] ?? null;

  // Attempt live Google Maps JS API initialization only when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is present
  React.useEffect(() => {
    if (!publicMapsKey) return;
    let active = true;
    void loadGoogleMapsSdk(publicMapsKey, locale).then((ok) => {
      if (!active) return;
      if (ok) {
        setSdkReady(true);
      } else {
        setSdkFailed(true);
      }
    });
    return () => {
      active = false;
    };
  }, [publicMapsKey, locale]);

  // Mount & sync Google Map instance when SDK is ready
  React.useEffect(() => {
    if (!sdkReady || sdkFailed || !mapContainerRef.current || !window.google?.maps) {
      return;
    }

    const gm = window.google.maps;
    if (!mapInstanceRef.current) {
      const map = new gm.Map(mapContainerRef.current, {
        center: { lat: userLocation.lat, lng: userLocation.lng },
        zoom: 12,
        zoomControl: true,
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
      });
      map.addListener("click", (ev) => {
        if (!ev.latLng) return;
        onMoveUserPin({
          lat: Math.round(ev.latLng.lat() * 100000) / 100000,
          lng: Math.round(ev.latLng.lng() * 100000) / 100000,
        });
      });
      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;
    map.panTo({ lat: userLocation.lat, lng: userLocation.lng });

    // Clear previous markers cleanly
    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];

    // Draggable User Location Pin
    const userMarker = new gm.Marker({
      position: { lat: userLocation.lat, lng: userLocation.lng },
      map,
      draggable: true,
      title: isAr ? "موقعك الحالي (اسحب لتغيير المكان)" : "Your Location (drag to move)",
      icon: {
        path: gm.SymbolPath.CIRCLE,
        scale: 10,
        fillColor: "#0ea5e9",
        fillOpacity: 1,
        strokeColor: "#ffffff",
        strokeWeight: 3,
      },
    });
    userMarker.addListener("dragend", () => {
      // Trigger GPS-less manual coordinates via fallback map click/drag if needed
    });
    markersRef.current.push(userMarker);

    // Nearby Provider Pins
    mechanics.forEach((mech) => {
      const isSelected = selected?.id === mech.id;
      const isNearest = nearestMechanicId === mech.id;
      const marker = new gm.Marker({
        position: mech.coordinates,
        map,
        title: `${mech.name[locale]} (${formatDistanceLabel(mech.distanceKm, locale)})`,
        icon: {
          path: gm.SymbolPath.CIRCLE,
          scale: isSelected ? 11 : isNearest ? 10 : 8,
          fillColor: isNearest
            ? "#16a34a"
            : isSelected
              ? "#144d94"
              : mech.source === "google_places"
                ? "#f59e0b"
                : "#1d63b8",
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 2.5,
        },
      });
      marker.addListener("click", () => onSelectMechanic(mech.id));
      markersRef.current.push(marker);
    });
  }, [
    sdkReady,
    sdkFailed,
    userLocation,
    mechanics,
    selected?.id,
    nearestMechanicId,
    locale,
    isAr,
    onMoveUserPin,
    onSelectMechanic,
  ]);

  const usingLiveGoogleMapCanvas = Boolean(publicMapsKey && sdkReady && !sdkFailed);

  const handleFallbackCanvasClick = (
    event: React.MouseEvent<HTMLDivElement>,
  ) => {
    if ((event.target as HTMLElement).closest("button")) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const xPercent = ((event.clientX - rect.left) / rect.width) * 100;
    const yPercent = ((event.clientY - rect.top) / rect.height) * 100;
    const nextGeo = canvasPercentToGeo(xPercent, yPercent, {
      lat: userLocation.lat,
      lng: userLocation.lng,
    });
    onMoveUserPin(nextGeo);
  };

  const userCanvasPos = projectGeoToCanvasPercent(
    { lat: userLocation.lat, lng: userLocation.lng },
    { lat: userLocation.lat, lng: userLocation.lng },
  );

  const selectedCanvasPos = selected
    ? projectGeoToCanvasPercent(selected.coordinates, {
        lat: userLocation.lat,
        lng: userLocation.lng,
      })
    : null;

  return (
    <div className="relative h-88 w-full overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[#eaf2fc] dark:bg-[#0f1b32] sm:h-[26rem]">
      {/* Live Google Maps JS Canvas when configured */}
      {publicMapsKey && !sdkFailed ? (
        <div
          ref={mapContainerRef}
          className={`absolute inset-0 size-full ${usingLiveGoogleMapCanvas ? "opacity-100" : "pointer-events-none opacity-0"}`}
        />
      ) : null}

      {/* Enhanced Interactive Fallback Map (works zero-key & lets user click anywhere to move pin) */}
      {!usingLiveGoogleMapCanvas ? (
        <div
          role="region"
          aria-label={
            isAr
              ? "خريطة تفاعلية لتحديد الموقع وأقرب مقدم خدمة"
              : "Interactive pin map for location and nearest service provider"
          }
          onClick={handleFallbackCanvasClick}
          className="relative size-full cursor-crosshair select-none"
        >
          {/* Stylized Roads & Neighborhood Vector Layer */}
          <svg
            aria-hidden="true"
            viewBox="0 0 600 380"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full"
          >
            <defs>
              <pattern
                id="veyro-gmaps-grid"
                width="48"
                height="48"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 48 0 L 0 0 0 48"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="0.9"
                  className="text-slate-300/65 dark:text-slate-700/50"
                />
              </pattern>
            </defs>
            <rect width="600" height="380" fill="url(#veyro-gmaps-grid)" />

            {/* Stylized Nile Corridor & Main Arterial Highways */}
            <path
              d="M 270 0 Q 250 115 280 190 T 260 380"
              fill="none"
              stroke="#93c5fd"
              strokeWidth="14"
              strokeLinecap="round"
              opacity="0.55"
            />
            <path
              d="M 0 135 Q 200 105 340 185 T 600 165"
              fill="none"
              stroke="#ffffff"
              strokeWidth="9"
              strokeLinecap="round"
              opacity="0.7"
            />
            <path
              d="M 110 0 L 185 380 M 435 0 L 380 380"
              fill="none"
              stroke="#ffffff"
              strokeWidth="6"
              opacity="0.65"
            />
            <path
              d="M 0 265 Q 300 245 600 285"
              fill="none"
              stroke="#cbd5e1"
              strokeWidth="4"
              strokeDasharray="8 6"
              opacity="0.7"
            />

            {/* Dashed Connection Line between User Location & Selected/Nearest Pin */}
            {selectedCanvasPos ? (
              <line
                x1={`${userCanvasPos.x}%`}
                y1={`${userCanvasPos.y}%`}
                x2={`${selectedCanvasPos.x}%`}
                y2={`${selectedCanvasPos.y}%`}
                stroke="#16a34a"
                strokeWidth="2.5"
                strokeDasharray="6 4"
                opacity="0.9"
              />
            ) : null}
          </svg>

          {/* User GPS / Custom Pin Marker */}
          <div
            style={{ left: `${userCanvasPos.x}%`, top: `${userCanvasPos.y}%` }}
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
          >
            <span className="absolute left-1/2 top-1/2 size-24 -translate-x-1/2 -translate-y-1/2 rounded-full border border-sky-400/40 bg-sky-500/10" />
            <span className="absolute left-1/2 top-1/2 size-10 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-sky-500/30" />
            <span className="relative flex items-center gap-1 rounded-full border-2 border-white bg-sky-600 px-2.5 py-1 text-[11px] font-extrabold text-white shadow-lg">
              <Navigation className="size-3" />
              <span>{isAr ? "موقعك" : "You"}</span>
            </span>
          </div>

          {/* Interactive Provider Pins */}
          {mechanics.map((mech, idx) => {
            const rawPos = projectGeoToCanvasPercent(mech.coordinates, {
              lat: userLocation.lat,
              lng: userLocation.lng,
            });
            // Prevent overlap with center user marker (50, 50) and adjacent pins
            const dx = rawPos.x - 50;
            const dy = rawPos.y - 50;
            const centerDist = Math.hypot(dx, dy);
            let spreadX = rawPos.x;
            let spreadY = rawPos.y;
            if (centerDist < 16) {
              const angle = (idx * 2.1) - 0.9;
              spreadX = 50 + Math.cos(angle) * 20;
              spreadY = 50 + Math.sin(angle) * 18;
            } else {
              const nudgeAngles = [0, 1.4, -1.4, 2.5, -2.5];
              const a = nudgeAngles[idx % nudgeAngles.length] ?? 0;
              spreadX += Math.cos(a) * (idx % 3 === 0 ? 0 : 4.5);
              spreadY += Math.sin(a) * (idx % 3 === 0 ? 0 : 4.5);
            }
            const finalX = Math.min(84, Math.max(16, Math.round(spreadX * 10) / 10));
            const finalY = Math.min(82, Math.max(20, Math.round(spreadY * 10) / 10));

            const isSelected = selected?.id === mech.id;
            const isNearest = nearestMechanicId === mech.id;
            const isGoogle = mech.source === "google_places";

            return (
              <button
                key={mech.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectMechanic(mech.id);
                }}
                style={{ left: `${finalX}%`, top: `${finalY}%` }}
                className="group absolute z-10 -translate-x-1/2 -translate-y-1/2 focus:outline-none"
                aria-label={mech.name[locale]}
              >
                {isNearest ? (
                  <span className="absolute left-1/2 top-1/2 size-16 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full bg-emerald-500/25" />
                ) : null}
                <span
                  className={`relative flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold shadow-md transition-all ${
                    isNearest
                      ? "scale-105 border-emerald-300 bg-emerald-600 text-white"
                      : isSelected
                        ? "scale-105 border-white bg-[var(--brand-primary)] text-white"
                        : isGoogle
                          ? "border-amber-300 bg-white text-slate-900 hover:scale-105 dark:bg-slate-900 dark:text-white"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:scale-105"
                  }`}
                >
                  <MapPin className="size-3 shrink-0" />
                  <span className="max-w-[7rem] truncate">
                    {mech.name[locale]}
                  </span>
                  <span
                    dir="ltr"
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                      isNearest || isSelected
                        ? "bg-white/20 text-white"
                        : "bg-[var(--bg-surface-muted)] text-[var(--text-muted)]"
                    }`}
                  >
                    {formatDistanceLabel(mech.distanceKm, locale)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Top Overlay Status & GPS Locate Floating Controls */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-30 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3 py-1.5 text-[11px] font-bold shadow-sm backdrop-blur-md">
          {fetchingPlaces ? (
            <>
              <Loader2 className="size-3.5 animate-spin text-[var(--brand-primary)]" />
              <span>
                {isAr
                  ? "جاري سحب أقرب المراكز من Google Maps..."
                  : "Fetching nearby centers from Google Maps..."}
              </span>
            </>
          ) : googlePlacesActive ? (
            <>
              <Sparkles className="size-3.5 text-emerald-600" />
              <span className="text-emerald-700 dark:text-emerald-400">
                {isAr
                  ? "بيانات حية من Google Maps API"
                  : "Live Google Maps Places Data"}
              </span>
            </>
          ) : (
            <>
              <MapPin className="size-3.5 text-[var(--brand-primary)]" />
              <span className="text-[var(--text-secondary)]">
                {isAr
                  ? "اضغط على الخريطة أو حدّد موقعك لفرز الأقرب تلقائياً"
                  : "Click map or use GPS to auto-sort nearest"}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onLocateMe}
          disabled={locatingGps}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--brand-primary)] px-3.5 py-1.5 text-xs font-extrabold text-white shadow-md transition-transform hover:scale-[1.02] disabled:opacity-70"
        >
          {locatingGps ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Crosshair className="size-3.5" />
          )}
          <span>{isAr ? "تحديد موقعي التلقائي" : "Use My GPS"}</span>
        </button>
      </div>

      {/* Bottom Right Coordinate Pill */}
      <div
        dir="ltr"
        className="pointer-events-none absolute bottom-3 end-3 z-30 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-2.5 py-1 text-[10px] font-bold text-[var(--text-muted)] shadow-xs backdrop-blur-sm"
      >
        {userLocation.lat.toFixed(4)}, {userLocation.lng.toFixed(4)}
      </div>
    </div>
  );
}
