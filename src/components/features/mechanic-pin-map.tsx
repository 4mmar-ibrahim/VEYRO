"use client";

import * as React from "react";
import {
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  Sparkles,
  Star,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { GoogleProvidersMap } from "@/components/features/google-providers-map";
import {
  buildGoogleDirectionsUrl,
  DEFAULT_USER_LOCATION,
  estimateDriveMinutes,
  formatDistanceLabel,
  type GeoCoordinates,
  type UserLocationSelection,
} from "@/lib/maps/google-maps";
import type { Locale, MechanicProfileRecord } from "@/types/veyro";

interface MechanicPinMapProps {
  locale: Locale;
  mechanics: MechanicProfileRecord[];
  selectedMechanicId: string | null;
  onSelectMechanic: (id: string) => void;
  onViewProfile: (mechanic: MechanicProfileRecord) => void;
  userLocation?: UserLocationSelection;
  nearestMechanicId?: string | null;
  googlePlacesActive?: boolean;
  locatingGps?: boolean;
  fetchingPlaces?: boolean;
  onMoveUserPin?: (coords: GeoCoordinates) => void;
  onLocateMe?: () => void;
}

export function MechanicPinMap({
  locale,
  mechanics,
  selectedMechanicId,
  onSelectMechanic,
  onViewProfile,
  userLocation = DEFAULT_USER_LOCATION,
  nearestMechanicId,
  googlePlacesActive = false,
  locatingGps = false,
  fetchingPlaces = false,
  onMoveUserPin,
  onLocateMe,
}: MechanicPinMapProps) {
  const isAr = locale === "ar";
  const resolvedNearestId = nearestMechanicId ?? mechanics[0]?.id ?? null;
  const selected =
    mechanics.find((m) => m.id === selectedMechanicId) ?? mechanics[0] ?? null;

  const isSelectedNearest =
    Boolean(selected) && selected?.id === resolvedNearestId;

  const etaMinutes =
    selected?.estimatedMinutes ??
    (selected ? estimateDriveMinutes(selected.distanceKm) : null);

  return (
    <div className="space-y-4">
      <GoogleProvidersMap
        locale={locale}
        userLocation={userLocation}
        mechanics={mechanics}
        selectedMechanicId={selected?.id ?? null}
        nearestMechanicId={resolvedNearestId}
        googlePlacesActive={googlePlacesActive}
        locatingGps={locatingGps}
        fetchingPlaces={fetchingPlaces}
        onSelectMechanic={onSelectMechanic}
        onMoveUserPin={onMoveUserPin ?? (() => undefined)}
        onLocateMe={onLocateMe ?? (() => undefined)}
      />

      {/* Selected / Nearest Provider Bottom Detail Card */}
      {selected ? (
        <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)]">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex min-w-0 items-start gap-3.5">
              <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                {selected.source === "google_places" ? (
                  <MapPin className="size-7" />
                ) : (
                  <User className="size-7" />
                )}
              </div>

              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-lg font-extrabold">
                    {selected.name[locale]}
                  </p>
                  {isSelectedNearest ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                      <Sparkles className="size-3" />
                      <span>
                        {isAr ? "الأقرب لموقعك تلقائياً" : "Auto-Matched Nearest"}
                      </span>
                    </span>
                  ) : null}
                  {selected.source === "google_places" ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                      <span>Google Maps</span>
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[var(--text-muted)]">
                  <span
                    dir="ltr"
                    className="inline-flex items-center gap-1 font-extrabold text-emerald-600 dark:text-emerald-400"
                  >
                    <Navigation className="size-3" />
                    {formatDistanceLabel(selected.distanceKm, locale)}
                  </span>
                  {etaMinutes ? (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3 text-[var(--brand-primary)]" />
                      <span>
                        {isAr
                          ? `حوالي ${etaMinutes} دقيقة`
                          : `~${etaMinutes} min away`}
                      </span>
                    </span>
                  ) : null}
                  {selected.rating != null && (
                  <span className="inline-flex items-center gap-1 text-[var(--text-primary)]">
                    <Star className="size-3.5 fill-amber-400 text-amber-400" />
                    <span dir="ltr">{selected.rating}</span>
                    <span className="font-normal text-[var(--text-muted)]">
                      ({selected.reviewsLabel[locale]})
                    </span>
                  </span>
                  )}
                </div>

                <p className="text-xs text-[var(--text-secondary)]">
                  {selected.address?.[locale] ?? selected.specialties[locale]}
                </p>

                {selected.phone ? (
                  <a
                    href={`tel:${selected.phone}`}
                    dir="ltr"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--brand-primary)] hover:underline"
                  >
                    <Phone className="size-3" />
                    <span>{selected.phone}</span>
                  </a>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 sm:shrink-0">
              <Button
                type="button"
                variant="outline"
                asChild
                className="h-11 rounded-2xl px-4 text-xs font-bold"
              >
                <a
                  href={buildGoogleDirectionsUrl(
                    selected.coordinates,
                    userLocation,
                    selected.placeId,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="size-3.5" />
                  <span>{isAr ? "اتجاهات جوجل" : "Directions"}</span>
                </a>
              </Button>
              <Button
                type="button"
                onClick={() => onViewProfile(selected)}
                className="h-11 rounded-2xl px-5 text-sm font-bold"
              >
                {isAr ? "عرض الملف الشخصي" : "View Profile"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
