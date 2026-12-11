"use client";

import * as React from "react";
import Link from "next/link";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Compass,
  MapPin,
  Navigation,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import type { PublicServiceListing } from "@/lib/data/services";
import { cn } from "@/lib/utils";
import type {
  Locale,
  ProviderCoordinates,
  ProviderProfile,
  WorkshopMapRegion,
} from "@/types/veyro";

interface WorkshopPinGroup {
  profile: ProviderProfile;
  services: PublicServiceListing[];
  region: WorkshopMapRegion;
  x: number;
  y: number;
}

interface RegionAnchor {
  id: WorkshopMapRegion;
  x: number;
  y: number;
  labelX: number;
  labelY: number;
}

const REGION_ANCHORS: RegionAnchor[] = [
  { id: "alexandria", x: 145, y: 92, labelX: 145, labelY: 56 },
  { id: "giza", x: 235, y: 242, labelX: 235, labelY: 294 },
  { id: "cairo_east", x: 435, y: 186, labelX: 435, labelY: 146 },
  { id: "cairo_south", x: 358, y: 282, labelX: 358, labelY: 334 },
];

const REGION_COORDS_BY_ID: Record<WorkshopMapRegion, { x: number; y: number }> = {
  alexandria: { x: 145, y: 92 },
  giza: { x: 235, y: 242 },
  cairo_east: { x: 435, y: 186 },
  cairo_south: { x: 358, y: 282 },
};

function inferRegionFromProfile(profile: ProviderProfile): WorkshopMapRegion {
  if (profile.mapRegion) return profile.mapRegion;
  const gov = profile.governorate.en.toLowerCase();
  if (gov.includes("alex")) return "alexandria";
  if (gov.includes("giza") || gov.includes("october")) return "giza";
  if (gov.includes("maadi")) return "cairo_south";
  return "cairo_east";
}

export interface EgyptWorkshopMapProps {
  locale: Locale;
  dict: AppDictionary;
  services: PublicServiceListing[];
  selectedLocationFilter: string;
  onSelectRegion: (region: WorkshopMapRegion | "all") => void;
  userCoords: ProviderCoordinates | null;
  nearestWorkshopId: string | null;
  distancesByProfileId: Record<string, number>;
}

export function EgyptWorkshopMap({
  locale,
  dict,
  services,
  selectedLocationFilter,
  onSelectRegion,
  userCoords,
  nearestWorkshopId,
  distancesByProfileId,
}: EgyptWorkshopMapProps) {
  const DirectionIcon = locale === "ar" ? ChevronLeft : ChevronRight;
  const servicesDict = dict.driver.services;

  const pinGroups = React.useMemo<WorkshopPinGroup[]>(() => {
    const grouped = new Map<string, WorkshopPinGroup>();
    const regionCounts: Record<WorkshopMapRegion, number> = {
      alexandria: 0,
      giza: 0,
      cairo_east: 0,
      cairo_south: 0,
    };

    for (const listing of services) {
      const profile = listing.providerProfile;
      const existing = grouped.get(profile.id);
      if (existing) {
        existing.services.push(listing);
        continue;
      }

      const region = inferRegionFromProfile(profile);
      const base = REGION_COORDS_BY_ID[region];
      const offsetIndex = regionCounts[region];
      regionCounts[region] = offsetIndex + 1;
      const offsetX = offsetIndex === 0 ? 0 : (offsetIndex % 2 === 0 ? -18 : 18);
      const offsetY = offsetIndex === 0 ? 0 : -14 * Math.ceil(offsetIndex / 2);

      grouped.set(profile.id, {
        profile,
        services: [listing],
        region,
        x: base.x + offsetX,
        y: base.y + offsetY,
      });
    }

    return Array.from(grouped.values());
  }, [services]);

  const [selectedProfileId, setSelectedProfileId] = React.useState<string | null>(
    null,
  );

  React.useEffect(() => {
    if (pinGroups.length === 0) {
      setSelectedProfileId(null);
      return;
    }
    const stillVisible = pinGroups.some(
      (group) => group.profile.id === selectedProfileId,
    );
    if (!stillVisible) {
      const nearestVisible = nearestWorkshopId
        ? pinGroups.find((group) => group.profile.id === nearestWorkshopId)
        : undefined;
      setSelectedProfileId(nearestVisible?.profile.id ?? pinGroups[0]!.profile.id);
    }
  }, [nearestWorkshopId, pinGroups, selectedProfileId]);

  const selectedPin =
    pinGroups.find((group) => group.profile.id === selectedProfileId) ??
    pinGroups[0] ??
    null;

  const isRegionActive = (regionId: WorkshopMapRegion): boolean => {
    if (selectedLocationFilter === "all") return false;
    const normalized = selectedLocationFilter.toLowerCase();
    if (normalized === regionId) return true;
    const regionLabel = servicesDict.regions[regionId].toLowerCase();
    return (
      regionLabel.includes(normalized) ||
      (regionId === "cairo_east" && normalized.includes("nasr")) ||
      (regionId === "cairo_south" && normalized.includes("maadi")) ||
      (regionId === "giza" &&
        (normalized.includes("giza") || normalized.includes("october"))) ||
      (regionId === "alexandria" && normalized.includes("alex"))
    );
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2">
                <Compass className="size-4 text-[var(--brand-primary)]" />
                <span>{servicesDict.mapTitle}</span>
              </CardTitle>
              <StatusChip tone="info" withDot={false}>
                Interactive Demo Map (Egypt)
              </StatusChip>
            </div>
            <CardDescription>{servicesDict.mapSubtitle}</CardDescription>
          </div>
          {userCoords ? (
            <StatusChip tone="healthy">
              <Navigation className="size-3" />
              <span>{servicesDict.geolocation.statusGranted}</span>
            </StatusChip>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-4 p-4 sm:p-5">
        {/* Region filter pills synced with directory filter */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={selectedLocationFilter === "all" ? "primary" : "outline"}
            onClick={() => onSelectRegion("all")}
          >
            {servicesDict.allLocations}
          </Button>
          {REGION_ANCHORS.map((anchor) => {
            const active = isRegionActive(anchor.id);
            const regionPinCount = pinGroups.filter(
              (group) => group.region === anchor.id,
            ).length;
            return (
              <Button
                key={anchor.id}
                type="button"
                size="sm"
                variant={active ? "primary" : "outline"}
                onClick={() => onSelectRegion(active ? "all" : anchor.id)}
              >
                <span>{servicesDict.regions[anchor.id]}</span>
                <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums">
                  {regionPinCount}
                </span>
              </Button>
            );
          })}
        </div>

        {/* Schematic Egypt SVG Map (geometric coordinates fixed LTR) */}
        <div
          dir="ltr"
          className="relative overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]"
        >
          <svg
            viewBox="0 0 600 370"
            role="img"
            aria-label="Interactive Demo Map (Egypt)"
            className="block h-auto w-full select-none"
          >
            <defs>
              <pattern
                id="veyro-egypt-grid"
                width="30"
                height="30"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 30 0 L 0 0 0 30"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="0.8"
                />
              </pattern>
            </defs>

            {/* Landmass & grid */}
            <rect width="600" height="370" fill="#f8fafc" />
            <rect width="600" height="370" fill="url(#veyro-egypt-grid)" />

            {/* Mediterranean Sea coast */}
            <path
              d="M 0 0 L 600 0 L 600 44 Q 470 58 345 48 Q 230 38 115 62 Q 55 72 0 64 Z"
              fill="#dbeafe"
            />
            <text
              x="295"
              y="26"
              textAnchor="middle"
              fill="#1e40af"
              fontSize="11"
              fontWeight="600"
              letterSpacing="0.08em"
            >
              {locale === "ar" ? "البحر المتوسط" : "MEDITERRANEAN SEA"}
            </text>

            {/* Nile Delta & Nile River schematic */}
            <path
              d="M 310 370 L 318 295 Q 320 250 308 212 L 298 180 L 210 66 M 298 180 L 378 62"
              fill="none"
              stroke="#93c5fd"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M 155 96 Q 225 135 288 182 L 420 186"
              fill="none"
              stroke="#cbd5e1"
              strokeWidth="2"
              strokeDasharray="5 5"
            />
            <path
              d="M 245 242 L 354 280"
              fill="none"
              stroke="#cbd5e1"
              strokeWidth="2"
              strokeDasharray="5 5"
            />

            {/* Region Zones */}
            {REGION_ANCHORS.map((anchor) => {
              const active = isRegionActive(anchor.id);
              const hasPins = pinGroups.some((g) => g.region === anchor.id);
              return (
                <g
                  key={anchor.id}
                  role="button"
                  tabIndex={0}
                  aria-label={servicesDict.regions[anchor.id]}
                  onClick={() => onSelectRegion(active ? "all" : anchor.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectRegion(active ? "all" : anchor.id);
                    }
                  }}
                  className="cursor-pointer focus:outline-none"
                >
                  <circle
                    cx={anchor.x}
                    cy={anchor.y}
                    r={active ? 34 : 28}
                    fill={active ? "#dbeafe" : hasPins ? "#eff6ff" : "#f1f5f9"}
                    stroke={active ? "#144d94" : hasPins ? "#93c5fd" : "#cbd5e1"}
                    strokeWidth={active ? 2 : 1.25}
                    strokeDasharray={hasPins ? undefined : "4 3"}
                  />
                  <rect
                    x={anchor.labelX - 78}
                    y={anchor.labelY - 12}
                    width="156"
                    height="24"
                    rx="12"
                    fill={active ? "#144d94" : "#ffffff"}
                    stroke={active ? "#144d94" : "#cbd5e1"}
                    strokeWidth="1"
                  />
                  <text
                    x={anchor.labelX}
                    y={anchor.labelY + 4}
                    textAnchor="middle"
                    fill={active ? "#ffffff" : "#334155"}
                    fontSize="10.5"
                    fontWeight="600"
                  >
                    {servicesDict.regions[anchor.id]}
                  </text>
                </g>
              );
            })}

            {/* Clickable Approved Workshop Pins */}
            {pinGroups.map((group) => {
              const isSelected = selectedPin?.profile.id === group.profile.id;
              const isNearest = nearestWorkshopId === group.profile.id;
              return (
                <g
                  key={group.profile.id}
                  role="button"
                  tabIndex={0}
                  aria-label={group.profile.workshopName[locale]}
                  onClick={() => setSelectedProfileId(group.profile.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedProfileId(group.profile.id);
                    }
                  }}
                  className="cursor-pointer focus:outline-none"
                >
                  {isNearest ? (
                    <circle
                      cx={group.x}
                      cy={group.y}
                      r="19"
                      fill="none"
                      stroke="#16a34a"
                      strokeWidth="2.5"
                    />
                  ) : null}
                  {isSelected ? (
                    <circle
                      cx={group.x}
                      cy={group.y}
                      r="15"
                      fill="#144d94"
                      fillOpacity="0.16"
                    />
                  ) : null}
                  <circle
                    cx={group.x}
                    cy={group.y}
                    r="11"
                    fill={isSelected ? "#144d94" : isNearest ? "#16a34a" : "#1d63b8"}
                    stroke="#ffffff"
                    strokeWidth="2.5"
                  />
                  <text
                    x={group.x}
                    y={group.y + 4}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="10"
                    fontWeight="700"
                  >
                    {group.services.length}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          {servicesDict.mapDemoNotice} · {servicesDict.mapLegendLabel}
        </p>

        {/* Selected Workshop Pin Details + Direct Service Links */}
        {selectedPin ? (
          <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)]">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-primary)]">
                    {servicesDict.selectedWorkshopLabel}
                  </span>
                  <StatusChip tone="healthy">
                    <ShieldCheck className="size-3" />
                    <span>{servicesDict.verifiedContactBadge}</span>
                  </StatusChip>
                  {nearestWorkshopId === selectedPin.profile.id ? (
                    <StatusChip tone="info">
                      <Navigation className="size-3" />
                      <span>{servicesDict.geolocation.nearestWorkshopLabel}</span>
                    </StatusChip>
                  ) : null}
                </div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {selectedPin.profile.workshopName[locale]}
                </h3>
                <p className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" />
                    {selectedPin.profile.governorate[locale]}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="size-3.5" />
                    {selectedPin.profile.baysCount} {servicesDict.baysLabel}
                  </span>
                  {distancesByProfileId[selectedPin.profile.id] !== undefined ? (
                    <>
                      <span>·</span>
                      <span className="font-medium text-[var(--text-secondary)] tabular-nums">
                        {servicesDict.geolocation.distanceApproxLabel}:{" "}
                        {distancesByProfileId[selectedPin.profile.id]}{" "}
                        {dict.common.kmUnit}
                      </span>
                    </>
                  ) : null}
                </p>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              {selectedPin.services.map((listing) => (
                <Link
                  key={listing.id}
                  href={`/${locale}/driver/workshops/${listing.id}`}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2.5 text-start transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--brand-soft)]",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {listing.titleSnapshot[locale]}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {listing.category?.name[locale]} ·{" "}
                      {listing.service.estimatedMinutes}{" "}
                      {dict.common.minutesUnit}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-sm font-bold text-[var(--brand-primary)] tabular-nums">
                      {listing.priceEgpSnapshot} {dict.common.egpUnit}
                    </span>
                    <DirectionIcon className="size-4 text-[var(--text-muted)]" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] p-4 text-center text-sm text-[var(--text-muted)]">
            {servicesDict.emptyTitle}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
