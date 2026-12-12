"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crosshair,
  ExternalLink,
  List,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Search,
  Sparkles,
  Star,
  User,
} from "lucide-react";
import { MechanicPinMap } from "@/components/features/mechanic-pin-map";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import {
  consumerChatService,
  mechanicDirectoryService,
} from "@/lib/data/consumer-services";
import { isApiMode } from "@/lib/data/repository-mode";
import { DataLayerError } from "@/lib/data/rules";
import {
  publicServicesService,
  type PublicServiceListing,
  type PublicServicesDirectoryData,
} from "@/lib/data/services";
import type {
  AutocompleteApiResponse,
  PlaceSuggestion,
} from "@/app/api/maps/autocomplete/route";
import { detectCurrentLocationAndAddress } from "@/lib/maps/client-locate";
import {
  buildGoogleDirectionsUrl,
  DEFAULT_USER_LOCATION,
  EGYPT_AREA_PRESETS,
  formatDistanceLabel,
  mapGoogleProviderToMechanicRecord,
  sortMechanicsByDistance,
  type GeocodeApiResponse,
  type GeoCoordinates,
  type NearbyProvidersApiResponse,
  type UserLocationSelection,
} from "@/lib/maps/google-maps";
import type { Locale, MechanicProfileRecord } from "@/types/veyro";

interface DriverServicesDirectoryProps {
  locale: Locale;
  dict: AppDictionary;
}

export function DriverServicesDirectory({
  locale,
  dict,
}: DriverServicesDirectoryProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const apiMode = isApiMode();
  const isAr = locale === "ar";
  const Chevron = isAr ? ChevronLeft : ChevronRight;
  const mechanicQueryParam = searchParams.get("mechanicId");

  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [mechanics, setMechanics] = React.useState<MechanicProfileRecord[]>([]);
  const [catalog, setCatalog] =
    React.useState<PublicServicesDirectoryData | null>(null);
  const [searchTerm, setSearchTerm] = React.useState("");
  const [selectedCategoryId, setSelectedCategoryId] = React.useState("all");
  const [selectedGovernorate, setSelectedGovernorate] = React.useState("all");
  const [viewMode, setViewMode] = React.useState<"list" | "map" | "workshops">(
    apiMode ? "workshops" : "list",
  );
  const [selectedMapMechanicId, setSelectedMapMechanicId] = React.useState<
    string | null
  >(null);
  const [profileMechanic, setProfileMechanic] =
    React.useState<MechanicProfileRecord | null>(null);

  // Google Maps + Auto-Nearest State
  const [userLocation, setUserLocation] =
    React.useState<UserLocationSelection>(DEFAULT_USER_LOCATION);
  const [areaSearch, setAreaSearch] = React.useState("");
  const [areaError, setAreaError] = React.useState<string | null>(null);
  const [areaNotice, setAreaNotice] = React.useState<string | null>(null);
  const [showApproxOffer, setShowApproxOffer] = React.useState(false);
  const [areaSuggestions, setAreaSuggestions] = React.useState<PlaceSuggestion[]>(
    [],
  );
  const [showSuggestions, setShowSuggestions] = React.useState(false);
  const [locatingGps, setLocatingGps] = React.useState(false);
  const [fetchingPlaces, setFetchingPlaces] = React.useState(false);
  const [googlePlacesConfigured, setGooglePlacesConfigured] =
    React.useState(false);
  const [googlePlacesProviders, setGooglePlacesProviders] = React.useState<
    MechanicProfileRecord[]
  >([]);
  const [providerSourceFilter, setProviderSourceFilter] = React.useState<
    "all" | "google_places" | "veyro"
  >("all");

  const fetchNearbyGoogleProviders = React.useCallback(
    async (coords: GeoCoordinates, keyword?: string) => {
      setFetchingPlaces(true);
      try {
        const params = new URLSearchParams({
          lat: String(coords.lat),
          lng: String(coords.lng),
          lang: locale,
        });
        if (keyword?.trim()) {
          params.set("q", keyword.trim());
        }
        const res = await fetch(
          `/api/maps/nearby-providers?${params.toString()}`,
          { cache: "no-store" },
        );
        if (!res.ok) return;
        const json = (await res.json()) as NearbyProvidersApiResponse;
        setGooglePlacesConfigured(Boolean(json.configured));
        if (json.ok && json.source === "google_places") {
          setGooglePlacesProviders(
            json.providers.map(mapGoogleProviderToMechanicRecord),
          );
        } else if (!json.configured) {
          setGooglePlacesProviders([]);
        }
      } catch {
        // Silently retain local/VEYRO distance sorting if network call fails
      } finally {
        setFetchingPlaces(false);
      }
    },
    [locale],
  );

  const loadDirectory = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      if (apiMode) {
        const dir = await publicServicesService.listPublishedServices({});
        setCatalog(dir);
        setMechanics([]);
        const firstListing = dir.services[0];
        if (firstListing) {
          setSelectedMapMechanicId(firstListing.id);
        }
        return;
      }

      const [mechs, dir] = await Promise.all([
        mechanicDirectoryService.listMechanics(),
        publicServicesService.listPublishedServices({}),
      ]);
      setMechanics(mechs);
      setCatalog(dir);
      const firstMech = mechs[0];
      if (firstMech) {
        setSelectedMapMechanicId(firstMech.id);
      }
      if (mechanicQueryParam) {
        const matched = mechs.find((m) => m.id === mechanicQueryParam);
        if (matched) {
          setProfileMechanic(matched);
          setSelectedMapMechanicId(matched.id);
        }
      }
    } catch (err) {
      setLoadError(
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.driver.services.errorDesc,
      );
    } finally {
      setLoading(false);
    }
  }, [apiMode, dict.driver.services.errorDesc, locale, mechanicQueryParam]);

  React.useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  // Initial Google Maps Places query + whenever user coordinates change
  React.useEffect(() => {
    if (loading) return;
    void fetchNearbyGoogleProviders(
      { lat: userLocation.lat, lng: userLocation.lng },
      searchTerm,
    );
  }, [
    loading,
    userLocation.lat,
    userLocation.lng,
    fetchNearbyGoogleProviders,
    searchTerm,
  ]);

  // Live street/place autocomplete via Google Places Autocomplete (or Nominatim)
  React.useEffect(() => {
    const q = areaSearch.trim();
    if (!showSuggestions || q.length < 2) {
      setAreaSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/maps/autocomplete?input=${encodeURIComponent(q)}&lang=${locale}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!res.ok) return;
        const json = (await res.json()) as AutocompleteApiResponse;
        setAreaSuggestions(json.suggestions ?? []);
      } catch {
        // Ignore aborted typing requests
      }
    }, 260);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [areaSearch, locale, showSuggestions]);

  const handleSelectSuggestion = React.useCallback(
    async (item: PlaceSuggestion) => {
      setShowSuggestions(false);
      setAreaSuggestions([]);
      setAreaError(null);
      setShowApproxOffer(false);

      if (item.placeId) {
        setLocatingGps(true);
        try {
          const res = await fetch(
            `/api/maps/autocomplete?placeId=${encodeURIComponent(item.placeId)}&lang=${locale}`,
            { cache: "no-store" },
          );
          const json = (await res.json()) as AutocompleteApiResponse;
          if (json.resolved) {
            const label = isAr ? json.resolved.labelAr : json.resolved.labelEn;
            setAreaSearch(label);
            setUserLocation({
              lat: json.resolved.lat,
              lng: json.resolved.lng,
              labelEn: json.resolved.labelEn,
              labelAr: json.resolved.labelAr,
              source: "search",
            });
            setAreaNotice(
              isAr
                ? `تم تحديد عنوانك: ${label}`
                : `Address locked: ${label}`,
            );
            void fetchNearbyGoogleProviders(
              { lat: json.resolved.lat, lng: json.resolved.lng },
              searchTerm,
            );
          }
        } finally {
          setLocatingGps(false);
        }
        return;
      }

      if (typeof item.lat === "number" && typeof item.lng === "number") {
        const fullLabel = `${item.title}، ${item.subtitle}`;
        setAreaSearch(fullLabel);
        setUserLocation({
          lat: item.lat,
          lng: item.lng,
          labelEn: `${item.title}, ${item.subtitle}`,
          labelAr: fullLabel,
          source: "search",
        });
        setAreaNotice(
          isAr
            ? `تم تحديد عنوانك: ${fullLabel}`
            : `Address locked: ${item.title}, ${item.subtitle}`,
        );
        void fetchNearbyGoogleProviders(
          { lat: item.lat, lng: item.lng },
          searchTerm,
        );
      }
    },
    [fetchNearbyGoogleProviders, isAr, locale, searchTerm],
  );

  const handleLocateMe = React.useCallback(
    async (allowApproximateIp = false) => {
      setAreaError(null);
      setAreaNotice(null);
      setShowApproxOffer(false);
      setShowSuggestions(false);
      setLocatingGps(true);
      try {
        const detected = await detectCurrentLocationAndAddress(locale, {
          allowApproximateIp,
        });

        if (!detected.ok) {
          setShowApproxOffer(true);
          if (detected.errorCode === "INSECURE_ORIGIN") {
            setAreaError(
              isAr
                ? "تحديد موقع الـ GPS الحقيقي يتطلب فتح التطبيق عبر HTTPS (عند الرفع لايف) أو localhost — حالياً اكتب اسم شارعك أو حرّك الدبوس على الخريطة."
                : "Live GPS requires HTTPS (in production) or localhost — type your street below or pin the map.",
            );
          } else if (detected.errorCode === "PERMISSION_DENIED") {
            setAreaError(
              isAr
                ? "تم رفض إذن الموقع في المتصفح — فعّل إذن الموقع (Allow) من أيقونة القفل بجانب الرابط ثم اضغط مرة أخرى."
                : "Browser location permission is blocked — click Allow in the site permissions bar and retry.",
            );
          } else {
            setAreaError(
              isAr
                ? "لم يتمكن المتصفح من التقاط إشارة GPS/Wi-Fi دقيقة على هذا الجهاز. اكتب اسم شارعك لاختيار العنوان الفعلي أو حرّك الدبوس على الخريطة."
                : "Could not get an accurate GPS/Wi-Fi lock on this device. Search your street or click anywhere on the map.",
            );
          }
          return;
        }

        setUserLocation({
          lat: detected.lat,
          lng: detected.lng,
          labelEn: detected.labelEn,
          labelAr: detected.labelAr,
          source: detected.isExact ? "gps" : "search",
        });
        setAreaSearch(isAr ? detected.labelAr : detected.labelEn);
        void fetchNearbyGoogleProviders(
          { lat: detected.lat, lng: detected.lng },
          searchTerm,
        );

        const accLabel = detected.accuracyMeters
          ? isAr
            ? ` (دقة ~${detected.accuracyMeters} م)`
            : ` (~${detected.accuracyMeters}m accuracy)`
          : "";

        setAreaNotice(
          detected.isExact
            ? isAr
              ? `تم تحديد موقعك الفعلي تلقائياً${accLabel}: ${detected.labelAr}`
              : `Live location detected${accLabel}: ${detected.labelEn}`
            : isAr
              ? `تم استخدام الموقع التقريبي عبر الشبكة: ${detected.labelAr} (حرّك الدبوس أو ابحث بشارعك للدقة التامة)`
              : `Approximate network area: ${detected.labelEn} (refine by street or map pin)`,
        );
      } finally {
        setLocatingGps(false);
      }
    },
    [fetchNearbyGoogleProviders, isAr, locale, searchTerm],
  );

  const handleMoveUserPin = React.useCallback(
    async (coords: GeoCoordinates) => {
      setAreaError(null);
      setUserLocation({
        lat: coords.lat,
        lng: coords.lng,
        labelEn: `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`,
        labelAr: `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`,
        source: "pin",
      });
      try {
        const geoRes = await fetch(
          `/api/maps/geocode?lat=${coords.lat}&lng=${coords.lng}&lang=${locale}`,
          { cache: "no-store" },
        );
        if (geoRes.ok) {
          const geoJson = (await geoRes.json()) as GeocodeApiResponse;
          if (geoJson.location) {
            setUserLocation((prev) =>
              prev.lat === coords.lat && prev.lng === coords.lng
                ? {
                    ...prev,
                    labelEn: geoJson.location!.labelEn,
                    labelAr: geoJson.location!.labelAr,
                  }
                : prev,
            );
          }
        }
      } catch {
        // Keep numeric coordinates cleanly
      }
    },
    [locale],
  );

  const handleAreaSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = areaSearch.trim();
    if (!q) return;
    setAreaError(null);
    setLocatingGps(true);
    try {
      const res = await fetch(
        `/api/maps/geocode?address=${encodeURIComponent(q)}&lang=${locale}`,
        { cache: "no-store" },
      );
      const json = (await res.json()) as GeocodeApiResponse;
      if (json.ok && json.location) {
        const nextCoords = {
          lat: json.location.lat,
          lng: json.location.lng,
        };
        setUserLocation({
          ...nextCoords,
          labelEn: json.location.labelEn,
          labelAr: json.location.labelAr,
          source: "search",
        });
        void fetchNearbyGoogleProviders(nextCoords, searchTerm);
      } else {
        setAreaError(
          json.errorMessage ??
            (isAr
              ? "لم يتم العثور على هذه المنطقة."
              : "Could not find this location."),
        );
      }
    } catch {
      setAreaError(
        isAr
          ? "حدث خطأ أثناء البحث عن الموقع."
          : "Error resolving location query.",
      );
    } finally {
      setLocatingGps(false);
    }
  };

  const filteredCatalog = React.useMemo(() => {
    if (!catalog) return [];
    const q = searchTerm.trim().toLowerCase();
    const govFilter = selectedGovernorate.trim().toLowerCase();

    return catalog.services.filter((item) => {
      if (
        selectedCategoryId !== "all" &&
        item.categoryIdSnapshot !== selectedCategoryId
      ) {
        return false;
      }
      if (govFilter !== "all") {
        const govEn = item.governorateSnapshot.en.toLowerCase();
        const govAr = item.governorateSnapshot.ar.toLowerCase();
        if (govEn !== govFilter && govAr !== govFilter) {
          return false;
        }
      }
      if (q) {
        const haystack = [
          item.titleSnapshot.en,
          item.titleSnapshot.ar,
          item.descriptionSnapshot.en,
          item.descriptionSnapshot.ar,
          item.providerProfile.workshopName.en,
          item.providerProfile.workshopName.ar,
          item.governorateSnapshot.en,
          item.governorateSnapshot.ar,
          item.category?.name.en ?? "",
          item.category?.name.ar ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, searchTerm, selectedCategoryId, selectedGovernorate]);

  const apiMapWorkshops = React.useMemo<MechanicProfileRecord[]>(() => {
    if (!apiMode) return [];
    return filteredCatalog.flatMap((item: PublicServiceListing) => {
      const profile = item.providerProfile;
      if (!profile.coordinates || profile.coordinatesApproximate) return [];
      return [{

      id: item.id,
      source: "veyro",
      name: item.providerProfile.workshopName,
      title: item.titleSnapshot,
      specialties: item.category?.name ?? item.governorateSnapshot,
      about: item.descriptionSnapshot,
      distanceKm: 0,
      reviewsLabel: {
        en: `${item.priceEgpSnapshot} EGP · ${item.estimatedMinutesSnapshot} min`,
        ar: `${item.priceEgpSnapshot} ج.م · ${item.estimatedMinutesSnapshot} دقيقة`,
      },
      certified: false,
      available: false,
      governorate: item.governorateSnapshot,
      coordinates: profile.coordinates,
      address: item.addressSnapshot,
      startingPriceEgp: item.priceEgpSnapshot,
      providerProfileId: item.providerProfile.id,
      ownerUserId: item.providerProfile.ownerUserId,
      }];
    });
  }, [apiMode, filteredCatalog]);

  // Combine VEYRO mechanics/workshops + live Google Maps Places providers, sorted nearest-first automatically
  const sortedCombinedProviders = React.useMemo(() => {
    const baseVeyro = (apiMode ? apiMapWorkshops : mechanics).map((m) => ({
      ...m,
      source: m.source ?? ("veyro" as const),
    }));

    const q = searchTerm.trim().toLowerCase();
    const filteredVeyro = apiMode || !q
      ? baseVeyro
      : baseVeyro.filter(
          (m) =>
            m.name.en.toLowerCase().includes(q) ||
            m.name.ar.toLowerCase().includes(q) ||
            m.specialties.en.toLowerCase().includes(q) ||
            m.specialties.ar.toLowerCase().includes(q) ||
            m.governorate.en.toLowerCase().includes(q) ||
            m.governorate.ar.toLowerCase().includes(q),
        );

    const filteredGoogle = !q
      ? googlePlacesProviders
      : googlePlacesProviders.filter(
          (m) =>
            m.name.en.toLowerCase().includes(q) ||
            m.address?.en.toLowerCase().includes(q) ||
            m.specialties.en.toLowerCase().includes(q),
        );

    const combined =
      providerSourceFilter === "google_places"
        ? filteredGoogle
        : providerSourceFilter === "veyro"
          ? filteredVeyro
          : [...filteredVeyro, ...filteredGoogle];

    return sortMechanicsByDistance(combined, {
      lat: userLocation.lat,
      lng: userLocation.lng,
    });
  }, [
    apiMode,
    apiMapWorkshops,
    mechanics,
    googlePlacesProviders,
    searchTerm,
    providerSourceFilter,
    userLocation.lat,
    userLocation.lng,
  ]);

  const nearestProvider = sortedCombinedProviders[0] ?? null;
  const locationKey = `${userLocation.lat},${userLocation.lng},${googlePlacesProviders.length}`;
  const lastLocationKeyRef = React.useRef<string>("");

  // Keep map pin automatically centered/selected on the closest provider whenever location or Google Places changes
  React.useEffect(() => {
    if (!nearestProvider) return;
    if (lastLocationKeyRef.current !== locationKey) {
      lastLocationKeyRef.current = locationKey;
      setSelectedMapMechanicId(nearestProvider.id);
      return;
    }
    setSelectedMapMechanicId((prev) => {
      if (prev && sortedCombinedProviders.some((item) => item.id === prev)) {
        return prev;
      }
      return nearestProvider.id;
    });
  }, [locationKey, nearestProvider, sortedCombinedProviders]);

  const handleOpenChatWithMechanic = async (mech: MechanicProfileRecord) => {
    if (mech.source === "google_places" && mech.phone) {
      window.location.href = `tel:${mech.phone}`;
      return;
    }
    if (apiMode) {
      setProfileMechanic(null);
      router.push(`/${locale}/driver/workshops/${mech.id}`);
      return;
    }
    const thread = await consumerChatService.openOrCreatePeerThread({
      peerId: mech.id,
      peerName: mech.name,
      peerRoleLabel: mech.title,
      peerType: "mechanic",
    });
    setProfileMechanic(null);
    router.push(`/${locale}/driver/assistant?threadId=${thread.id}`);
  };

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (loadError) {
    return (
      <ErrorState
        title={dict.driver.services.errorTitle}
        description={loadError}
        retryLabel={dict.common.retry}
        onRetry={() => void loadDirectory()}
      />
    );
  }

  return (
    <div className="min-w-0 space-y-5">
      <Button asChild variant="outline">
        <Link href={`/${locale}/driver/nearby`}>
          <MapPin aria-hidden className="size-4" />
          {isAr ? "خريطة الميكانيكيين والمحطات والاستراحات" : "Map of mechanics, gas stations and rest stops"}
        </Link>
      </Button>
      {/* SMART GOOGLE MAPS LOCATION & AUTO-NEAREST PANEL */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)] sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--brand-soft-text)]">
                <Navigation className="size-3.5" />
                <span>
                  {isAr
                    ? "تحديد الموقع وأقرب خدمة تلقائياً"
                    : "Google Maps Auto-Nearest Locator"}
                </span>
              </span>
              {googlePlacesProviders.length > 0 ? (
                <StatusChip tone="healthy">
                  <span>
                    {isAr
                      ? `${googlePlacesProviders.length} مركز من Google Maps`
                      : `${googlePlacesProviders.length} from Google Maps`}
                  </span>
                </StatusChip>
              ) : googlePlacesConfigured ? (
                <StatusChip tone="info" withDot={false}>
                  <span>Google Places Ready</span>
                </StatusChip>
              ) : null}
            </div>
            <p className="truncate text-sm font-extrabold text-[var(--text-primary)]">
              {isAr ? "موقعك الحالي:" : "Your Location:"}{" "}
              <span className="text-[var(--brand-primary)]">
                {isAr ? userLocation.labelAr : userLocation.labelEn}
              </span>
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:w-72">
              <form
                onSubmit={handleAreaSearchSubmit}
                className="flex w-full min-w-0 items-center gap-1.5"
              >
                <Input
                  value={areaSearch}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                  onChange={(e) => {
                    setAreaSearch(e.target.value);
                    setShowSuggestions(true);
                  }}
                  placeholder={
                    isAr
                      ? "اكتب اسم شارعك أو منطقتك بدقة..."
                      : "Type your exact street or district..."
                  }
                  className="h-10 min-w-0 flex-1 rounded-full"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="outline"
                  disabled={locatingGps}
                  className="h-10 shrink-0 rounded-full px-4 text-xs font-bold"
                >
                  {isAr ? "تحديد" : "Set"}
                </Button>
              </form>

              {showSuggestions && areaSuggestions.length > 0 ? (
                <div className="absolute inset-x-0 top-12 z-50 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl">
                  {areaSuggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void handleSelectSuggestion(item);
                      }}
                      className="flex w-full cursor-pointer items-start gap-2.5 border-b border-[var(--border-subtle)] px-3.5 py-2.5 text-start last:border-b-0 hover:bg-[var(--bg-surface-subtle)]"
                    >
                      <MapPin className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-extrabold text-[var(--text-primary)]">
                          {item.title}
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-muted)]">
                          {item.subtitle}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <Button
              type="button"
              size="sm"
              onClick={() => void handleLocateMe(false)}
              disabled={locatingGps}
              className="h-10 w-full shrink-0 rounded-full px-4 text-xs font-extrabold sm:w-auto"
            >
              {locatingGps ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Crosshair className="size-3.5" />
              )}
              <span>{isAr ? "تحديد موقعي التلقائي" : "Locate Me"}</span>
            </Button>
          </div>
        </div>

        {/* Quick Egypt Neighborhood Presets */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {EGYPT_AREA_PRESETS.map((preset) => {
            const active =
              Math.abs(userLocation.lat - preset.lat) < 0.002 &&
              Math.abs(userLocation.lng - preset.lng) < 0.002;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setAreaError(null);
                  setUserLocation({
                    lat: preset.lat,
                    lng: preset.lng,
                    labelEn: preset.labelEn,
                    labelAr: preset.labelAr,
                    source: "preset",
                  });
                }}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  active
                    ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] hover:border-[var(--brand-primary)]"
                }`}
              >
                {isAr ? preset.labelAr : preset.labelEn}
              </button>
            );
          })}
        </div>

        {areaNotice ? (
          <p className="mt-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {areaNotice}
          </p>
        ) : null}

        {areaError ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
            <span>{areaError}</span>
            {showApproxOffer ? (
              <button
                type="button"
                onClick={() => void handleLocateMe(true)}
                className="cursor-pointer rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
              >
                {isAr
                  ? "تجربة الموقع التقريبي عبر الشبكة"
                  : "Try approximate network location"}
              </button>
            ) : null}
          </div>
        ) : null}

        {/* AUTO-DETECTED NEAREST PROVIDER CARD */}
        {nearestProvider ? (
          <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-4 dark:bg-emerald-500/[0.09]">
            <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                    <Sparkles className="size-3" />
                    <span>
                      {isAr
                        ? "أقرب مقدم خدمة لموقعك الآن"
                        : "Nearest Service Provider to You"}
                    </span>
                  </span>
                  {nearestProvider.source === "google_places" ? (
                    <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                      Google Maps API
                    </span>
                  ) : null}
                  {nearestProvider.openNow === true ? (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      {isAr ? "مفتوح الآن" : "Open now"}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="text-base font-extrabold sm:text-lg">
                    {nearestProvider.name[locale]}
                  </h2>
                  <span
                    dir="ltr"
                    className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300"
                  >
                    <Navigation className="size-3.5" />
                    {formatDistanceLabel(nearestProvider.distanceKm, locale)}
                  </span>
                  {nearestProvider.estimatedMinutes ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)]">
                      <Clock className="size-3.5 text-emerald-600" />
                      {isAr
                        ? `الوصول خلال ~${nearestProvider.estimatedMinutes} دقيقة`
                        : `~${nearestProvider.estimatedMinutes} min drive`}
                    </span>
                  ) : null}
                  {nearestProvider.rating != null && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold">
                      <Star className="size-3.5 fill-amber-400 text-amber-400" />
                      <span dir="ltr">{nearestProvider.rating}</span>
                      <span className="font-normal text-[var(--text-muted)]">
                        ({nearestProvider.reviewsLabel[locale]})
                      </span>
                    </span>
                  )}
                </div>

                <p className="text-xs text-[var(--text-secondary)]">
                  {nearestProvider.address?.[locale] ??
                    nearestProvider.governorate[locale]}{" "}
                  · {nearestProvider.specialties[locale]}
                </p>

                {nearestProvider.phone ? (
                  <a
                    href={`tel:${nearestProvider.phone}`}
                    dir="ltr"
                    className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--brand-primary)] hover:underline"
                  >
                    <Phone className="size-3.5" />
                    <span>{nearestProvider.phone}</span>
                  </a>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2 md:shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  asChild
                  className="h-10 rounded-xl text-xs font-bold"
                >
                  <a
                    href={buildGoogleDirectionsUrl(
                      nearestProvider.coordinates,
                      userLocation,
                      nearestProvider.placeId,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink className="size-3.5" />
                    <span>{isAr ? "خرائط جوجل" : "Google Maps"}</span>
                  </a>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setSelectedMapMechanicId(nearestProvider.id);
                    setProfileMechanic(nearestProvider);
                  }}
                  className="h-10 rounded-xl text-xs font-bold"
                >
                  {isAr ? "بيانات الأقرب" : "Nearest Details"}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Search Pill + View Mode Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              apiMode
                ? dict.driver.services.searchPlaceholder
                : isAr
                  ? "ابحث عن ميكانيكي أو خدمة أو ورشة..."
                  : "Search for mechanics or workshops"
            }
            className="h-12 rounded-full ps-11"
          />
        </div>

        <div className="inline-flex rounded-2xl bg-[var(--bg-surface-muted)] p-1">
          {!apiMode ? (
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                viewMode === "list"
                  ? "bg-[var(--brand-primary)] text-white shadow-sm"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              <List className="size-3.5" />
              <span>{isAr ? "الأقرب لك" : "Mechanics"}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setViewMode("workshops")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
              viewMode === "workshops"
                ? "bg-[var(--brand-primary)] text-white shadow-sm"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <Building2 className="size-3.5" />
            <span>
              {apiMode
                ? isAr
                  ? "القائمة"
                  : "Workshops"
                : isAr
                  ? "باقات المراكز"
                  : "Packages"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("map")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
              viewMode === "map"
                ? "bg-[var(--brand-primary)] text-white shadow-sm"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <MapPin className="size-3.5" />
            <span>{isAr ? "الخريطة" : "Map"}</span>
          </button>
        </div>
      </div>

      {/* Data Source Filter Chips when Google Places results are present */}
      {googlePlacesProviders.length > 0 && viewMode !== "workshops" ? (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "all" as const, labelEn: "All Providers", labelAr: "الكل" },
            {
              id: "google_places" as const,
              labelEn: "Google Maps Centers",
              labelAr: "بيانات Google Maps",
            },
            {
              id: "veyro" as const,
              labelEn: "VEYRO Certified",
              labelAr: "معتمد من VEYRO",
            },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setProviderSourceFilter(chip.id)}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
                providerSourceFilter === chip.id
                  ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
              }`}
            >
              {isAr ? chip.labelAr : chip.labelEn}
            </button>
          ))}
        </div>
      ) : null}

      {/* Category & Governorate Filters for Approved Services */}
      {catalog && (viewMode === "workshops" || apiMode) ? (
        <div className="flex flex-wrap items-center gap-3">
          <Select
            value={selectedCategoryId}
            onValueChange={setSelectedCategoryId}
          >
            <SelectTrigger className="w-full sm:w-56">
              <SelectValue placeholder={dict.driver.services.categoryLabel} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {dict.driver.services.allCategories}
              </SelectItem>
              {catalog.categories.map((cat) => (
                <SelectItem key={cat.id} value={cat.id}>
                  {cat.name[locale]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={selectedGovernorate}
            onValueChange={setSelectedGovernorate}
          >
            <SelectTrigger className="w-full sm:w-52">
              <SelectValue
                placeholder={dict.driver.services.governorateLabel}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {isAr ? "جميع المحافظات" : "All governorates"}
              </SelectItem>
              {catalog.governorates.map((gov) => (
                <SelectItem key={gov.en} value={gov.en.toLowerCase()}>
                  {gov[locale]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {/* LIST VIEW (Sorted Nearest-First + Live Google Places) */}
      {!apiMode && viewMode === "list" ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-extrabold">
              {isAr
                ? "مقدمو الخدمة والمراكز القريبة (مرتبة من الأقرب)"
                : "Nearby mechanics & centers (sorted by distance)"}
            </h1>
            <span className="text-xs font-semibold text-[var(--text-muted)]">
              {sortedCombinedProviders.length} {isAr ? "متاح" : "available"}
            </span>
          </div>

          {sortedCombinedProviders.length === 0 ? (
            <EmptyState
              title={isAr ? "لا توجد نتائج مطابقة" : "No matching mechanics"}
              description={
                isAr
                  ? "جرب كلمة بحث مختلفة أو امسح البحث."
                  : "Try another name or specialty keyword."
              }
              action={
                <Button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setProviderSourceFilter("all");
                  }}
                >
                  {isAr ? "عرض الكل" : "Clear search"}
                </Button>
              }
            />
          ) : (
            <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
              {sortedCombinedProviders.map((mech, idx) => (
                <button
                  key={mech.id}
                  type="button"
                  onClick={() => setProfileMechanic(mech)}
                  className={`flex w-full min-w-0 items-center justify-between gap-3 rounded-3xl border p-4 text-start shadow-[var(--shadow-xs)] transition-all hover:border-[var(--brand-primary)] hover:shadow-[var(--shadow-sm)] ${
                    idx === 0
                      ? "border-emerald-500/45 bg-[var(--bg-surface)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)]">
                      {mech.source === "google_places" ? (
                        <MapPin className="size-7 text-[var(--brand-primary)]" />
                      ) : (
                        <User className="size-7" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-base font-extrabold">
                          {mech.name[locale]}
                        </p>
                        {idx === 0 ? (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                            {isAr ? "الأقرب" : "Nearest"}
                          </span>
                        ) : null}
                        {mech.source === "google_places" ? (
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            Google Maps
                          </span>
                        ) : null}
                      </div>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {mech.address?.[locale] ?? mech.specialties[locale]}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[var(--text-muted)]">
                        <span
                          dir="ltr"
                          className="font-bold text-emerald-600 dark:text-emerald-400"
                        >
                          {formatDistanceLabel(mech.distanceKm, locale)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[var(--text-primary)]">
                          <Star className="size-3.5 fill-amber-400 text-amber-400" />
                          <span dir="ltr">{mech.rating}</span>
                          <span className="font-normal text-[var(--text-muted)]">
                            ({mech.reviewsLabel[locale]})
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>
                  <Chevron className="size-5 shrink-0 text-[var(--brand-primary)]" />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* MAP VIEW */}
      {viewMode === "map" ? (
        <div className="space-y-3">
          <MechanicPinMap
            locale={locale}
            mechanics={sortedCombinedProviders}
            selectedMechanicId={selectedMapMechanicId}
            nearestMechanicId={nearestProvider?.id ?? null}
            userLocation={userLocation}
            googlePlacesActive={googlePlacesProviders.length > 0}
            locatingGps={locatingGps}
            fetchingPlaces={fetchingPlaces}
            onMoveUserPin={handleMoveUserPin}
            onLocateMe={() => void handleLocateMe(false)}
            onSelectMechanic={setSelectedMapMechanicId}
            onViewProfile={(entry) => {
              if (apiMode && entry.source !== "google_places") {
                router.push(`/${locale}/driver/workshops/${entry.id}`);
              } else {
                setProfileMechanic(entry);
              }
            }}
          />
          {apiMode && providerSourceFilter !== "google_places" && filteredCatalog.some((item) => !item.providerProfile.coordinates || item.providerProfile.coordinatesApproximate) && (
            <section className="space-y-2 rounded-2xl border border-[var(--border-subtle)] p-4">
              <h2 className="font-bold">{isAr ? "ورش بدون موقع دقيق" : "Workshops without a verified map pin"}</h2>
              <ul className="space-y-2">
                {filteredCatalog.filter((item) => !item.providerProfile.coordinates || item.providerProfile.coordinatesApproximate).map((item) => (
                  <li key={item.id}>
                    <Link className="font-semibold text-[var(--brand-primary)] underline" href={"/" + locale + "/driver/workshops/" + item.id}>
                      {item.providerProfile.workshopName[locale]}
                    </Link>
                    <p className="text-sm">{item.titleSnapshot[locale]} · {item.addressSnapshot[locale]}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      ) : null}

      {/* APPROVED WORKSHOP PACKAGES DIRECTORY */}
      {viewMode === "workshops" ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-xl font-extrabold">
              {isAr
                ? "الخدمات المعتمدة من مراكز الصيانة"
                : "Approved workshop services"}
            </h1>
            <span className="text-xs font-semibold text-[var(--text-muted)]">
              {filteredCatalog.length} {isAr ? "متاح" : "available"}
            </span>
          </div>
          {filteredCatalog.length === 0 ? (
            <EmptyState
              title={isAr ? "لا توجد خدمات منشورة" : "No published services"}
              description={
                isAr
                  ? "ستظهر هنا خدمات المراكز المعتمدة فور نشرها من الإدارة أو بعد تعديل الفلاتر."
                  : "Admin-approved workshop services appear here automatically or adjust filters to see all."
              }
              action={
                searchTerm ||
                selectedCategoryId !== "all" ||
                selectedGovernorate !== "all" ? (
                  <Button
                    type="button"
                    onClick={() => {
                      setSearchTerm("");
                      setSelectedCategoryId("all");
                      setSelectedGovernorate("all");
                    }}
                  >
                    {isAr ? "مسح الفلاتر" : "Clear filters"}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
              {filteredCatalog.map((item) => (
                <div
                  key={item.id}
                  className="flex min-w-0 flex-col justify-between gap-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-xs)]"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-extrabold">
                          {item.titleSnapshot[locale]}
                        </h3>
                        <p className="text-xs font-semibold text-[var(--brand-primary)]">
                          {item.providerProfile.workshopName[locale]} ·{" "}
                          {item.governorateSnapshot[locale]}
                        </p>
                        {item.category ? (
                          <p className="text-xs text-[var(--text-muted)]">
                            {item.category.name[locale]}
                          </p>
                        ) : null}
                      </div>
                      <StatusChip tone="info" withDot={false}>
                        {item.priceEgpSnapshot} EGP
                      </StatusChip>
                    </div>
                    <p className="text-sm text-[var(--text-secondary)]">
                      {item.descriptionSnapshot[locale]}
                    </p>
                    {item.directoryShowContactButtons !== false &&
                    item.contactPhoneSnapshot ? (
                      <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                        <Phone className="size-3.5 text-[var(--brand-primary)]" />
                        <span dir="ltr">{item.contactPhoneSnapshot}</span>
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                      <Button asChild size="sm" className="rounded-xl">
                        <Link
                          href={`/${locale}/driver/bookings/new?serviceId=${item.id}`}
                        >
                          {isAr ? "احجز الآن" : "Book service"}
                        </Link>
                      </Button>
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                    >
                      <Link href={`/${locale}/driver/workshops/${item.id}`}>
                        {isAr ? "التفاصيل" : "View details"}
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* MECHANIC / GOOGLE PLACE PROFILE DIALOG */}
      <Dialog
        open={Boolean(profileMechanic)}
        onOpenChange={(open) => !open && setProfileMechanic(null)}
      >
        <DialogContent className="max-w-md rounded-3xl">
          {profileMechanic ? (
            <div className="space-y-5 pt-2">
              <DialogHeader className="items-center text-center">
                <div className="mx-auto flex size-20 items-center justify-center rounded-full bg-[var(--bg-surface-muted)]">
                  {profileMechanic.source === "google_places" ? (
                    <MapPin className="size-10 text-[var(--brand-primary)]" />
                  ) : (
                    <User className="size-10" />
                  )}
                </div>
                <DialogTitle className="pt-2 text-2xl font-extrabold">
                  {profileMechanic.name[locale]}
                </DialogTitle>
                <DialogDescription className="text-sm font-semibold text-[var(--text-primary)]">
                  {profileMechanic.title[locale]}
                </DialogDescription>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {profileMechanic.certified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 text-xs font-bold text-[var(--text-primary)]">
                      <CheckCircle2 className="size-3.5 text-[var(--brand-primary)]" />
                      {isAr ? "معتمد" : "Certified"}
                    </span>
                  ) : null}
                  <span
                    dir="ltr"
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300"
                  >
                    <Navigation className="size-3" />
                    {formatDistanceLabel(profileMechanic.distanceKm, locale)}
                  </span>
                  {profileMechanic.available ? (
                    <span className="rounded-full bg-[var(--status-healthy-bg)] px-3 py-1 text-xs font-bold text-[var(--status-healthy-text)]">
                      {isAr ? "متاح" : "Available"}
                    </span>
                  ) : null}
                </div>
              </DialogHeader>

              <div className="space-y-4 text-start">
                <div>
                  <h4 className="text-sm font-extrabold">
                    {isAr ? "نبذة والمكان" : "About & Location"}
                  </h4>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {profileMechanic.about[locale]}
                  </p>
                  {profileMechanic.address?.[locale] ? (
                    <p className="mt-1.5 text-xs font-semibold text-[var(--text-primary)]">
                      <MapPin className="me-1 inline size-3.5 text-[var(--brand-primary)]" />
                      {profileMechanic.address[locale]}
                    </p>
                  ) : null}
                </div>

                <div>
                  <h4 className="text-sm font-extrabold">
                    {isAr ? "الخدمات والتفاصيل" : "Services & Details"}
                  </h4>
                  <p className="mt-1 text-sm font-medium text-[var(--text-secondary)]">
                    {profileMechanic.specialties[locale]}
                  </p>
                  {profileMechanic.phone ? (
                    <a
                      href={`tel:${profileMechanic.phone}`}
                      dir="ltr"
                      className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-[var(--brand-primary)] hover:underline"
                    >
                      <Phone className="size-4" />
                      <span>{profileMechanic.phone}</span>
                    </a>
                  ) : null}
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                {profileMechanic.source !== "google_places" ? (
                  <Button
                    asChild
                    className="h-12 w-full rounded-2xl text-base font-bold"
                  >
                    <Link
                      href={`/${locale}/driver/bookings/new?mechanicId=${profileMechanic.id}`}
                      onClick={() => setProfileMechanic(null)}
                    >
                      {isAr ? "احجز خدمة" : "Book a service"}
                    </Link>
                  </Button>
                ) : (
                  <Button
                    asChild
                    className="h-12 w-full rounded-2xl text-base font-bold"
                  >
                    <a
                      href={buildGoogleDirectionsUrl(
                        profileMechanic.coordinates,
                        userLocation,
                        profileMechanic.placeId,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="size-4" />
                      <span>
                        {isAr
                          ? "فتح المسار في Google Maps"
                          : "Open route in Google Maps"}
                      </span>
                    </a>
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    void handleOpenChatWithMechanic(profileMechanic)
                  }
                  className="h-11 w-full rounded-2xl text-sm font-bold"
                >
                  {profileMechanic.source === "google_places" ? (
                    <>
                      <Phone className="size-4 text-[var(--brand-primary)]" />
                      <span>
                        {profileMechanic.phone
                          ? isAr
                            ? "اتصال مباشر بالمركز"
                            : "Call service center"
                          : isAr
                            ? "عرض على خرائط جوجل"
                            : "View on Google Maps"}
                      </span>
                    </>
                  ) : (
                    <>
                      <MessageCircle className="size-4 text-[var(--brand-primary)]" />
                      <span>
                        {isAr ? "تواصل مع الميكانيكي" : "Message mechanic"}
                      </span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
